<?php

declare(strict_types=1);

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\TestCase;

class ApplicationInstallTest extends TestCase
{
    use RefreshDatabase;

    public function test_install_links_the_core_branding_and_news_placeholder(): void
    {
        $disk = Storage::fake('public');
        $public = sys_get_temp_dir().'/ansor-install-'.Str::uuid();
        File::ensureDirectoryExists($public);
        $this->app->usePublicPath($public);
        config(['filesystems.links' => [$public.'/storage' => $disk->path('')]]);

        try {
            $this->artisan('app:install')->assertSuccessful();
            $this->assertFileExists($public.'/storage/branding/logo-ansor.svg');
            $this->assertSame(IMAGETYPE_WEBP, getimagesize($public.'/storage/placeholders/news-default.webp')[2]);
            $disk->assertMissing('posts/posko-ramadhan.webp');
        } finally {
            File::deleteDirectory($public);
        }
    }
}
