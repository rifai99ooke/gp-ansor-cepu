<?php

use App\Services\GoogleFormPublishingService;
use App\Services\PlaceholderAssetGenerator;
use App\Services\RegistrationSubmissionAttempts;
use Illuminate\Console\Events\CommandStarting;
use Illuminate\Foundation\Console\ServeCommand;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Schedule;

Event::listen(function (CommandStarting $event): void {
    if ($event->command !== 'serve') {
        return;
    }

    $scanDirectories = explode(PATH_SEPARATOR, (string) ($_ENV['PHP_INI_SCAN_DIR'] ?? getenv('PHP_INI_SCAN_DIR')));
    $_ENV['PHP_INI_SCAN_DIR'] = implode(PATH_SEPARATOR, array_unique([...$scanDirectories, config_path()]));
    ServeCommand::$passthroughVariables = array_unique([...ServeCommand::$passthroughVariables, 'PHP_INI_SCAN_DIR']);
});

Schedule::call(fn () => app(RegistrationSubmissionAttempts::class)->prune())
    ->name('registration-submission-prune')
    ->daily();

Artisan::command('registration:sync-google {--force : Periksa Google meski status baru disinkronkan}', function (GoogleFormPublishingService $publishing): int {
    return $publishing->sync((bool) $this->option('force')) ? 0 : 1;
})->purpose('Menyelaraskan penerimaan jawaban Google Forms dengan jadwal pendaftaran');

Schedule::command('registration:sync-google')->everyMinute()->withoutOverlapping(2);

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Artisan::command('app:install', function (PlaceholderAssetGenerator $assets): int {
    if (blank(config('app.key')) && $this->call('key:generate', ['--force' => true]) !== 0) {
        return 1;
    }

    if ($this->call('migrate', ['--seed' => true, '--force' => true]) !== 0) {
        return 1;
    }

    $missing = $assets->missingCoreAssets();
    if ($missing !== []) {
        $this->error('Aset publik belum tersedia. Periksa izin penyimpanan: '.implode(', ', $missing));

        return 1;
    }

    $link = public_path('storage');
    if (! is_link($link) && ! file_exists($link)) {
        $this->call('storage:link');
    }

    if (! is_link($link) || ! is_dir($link) || realpath($link) !== realpath(config('filesystems.links')[$link])) {
        $this->error('Tautan penyimpanan publik belum terhubung ke direktori yang dikonfigurasi.');

        return 1;
    }

    return 0;
})->purpose('Menyiapkan akun awal, halaman inti, dan penyimpanan publik');
