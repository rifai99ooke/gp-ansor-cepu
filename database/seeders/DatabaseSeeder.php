<?php

declare(strict_types=1);

namespace Database\Seeders;

use App\Models\Page;
use App\Models\Setting;
use App\Models\User;
use App\Services\PlaceholderAssetGenerator;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rules\Password;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        // Create the initial administrator before initializing site content.
        if (! User::query()->exists()) {
            User::query()->firstOrCreate(
                ['email' => (string) config('app.admin_email', 'admin@ansor.id')],
                function (): array {
                    $validated = Validator::make(
                        ['ADMIN_PASSWORD' => config('app.admin_password')],
                        ['ADMIN_PASSWORD' => ['required', 'string', Password::min(12)->mixedCase()->numbers()->symbols()]],
                        [],
                        ['ADMIN_PASSWORD' => 'ADMIN_PASSWORD'],
                    )->validate();

                    return [
                        'name' => (string) config('app.admin_name', 'Admin GP Ansor'),
                        'username' => (string) config('app.admin_username', 'admin'),
                        'password' => Hash::make($validated['ADMIN_PASSWORD']),
                        'email_verified_at' => now(),
                    ];
                }
            );
        }

        app(PlaceholderAssetGenerator::class)->generateCore();

        // Seed settings
        foreach (Setting::defaults() as $key => $value) {
            Setting::query()->firstOrCreate(
                ['key' => $key],
                ['value' => $value]
            );
        }
        Setting::clearCache();

        $pageTitles = [
            Page::VISION_MISSION_SLUG => Page::VISION_MISSION_TITLE,
            'program' => 'Program Strategis',
            'dokumen' => 'Dokumen & Pedoman Organisasi',
        ];

        foreach ($pageTitles as $slug => $title) {
            Page::query()->firstOrCreate(['slug' => $slug], ['title' => $title, 'content' => '']);
        }
    }
}
