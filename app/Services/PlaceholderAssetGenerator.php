<?php

declare(strict_types=1);

namespace App\Services;

use Illuminate\Support\Facades\Storage;

class PlaceholderAssetGenerator
{
    private const LOGO = 'branding/logo-ansor.svg';

    private const NEWS_PLACEHOLDER = 'placeholders/news-default.webp';

    public function generateCore(): void
    {
        $disk = Storage::disk('public');

        if (! $disk->exists(self::LOGO)) {
            $this->generateLogo();
        }

        $file = resource_path('images/news-default.webp');
        if (! is_readable($file)) {
            return;
        }

        $contents = file_get_contents($file);
        if ($contents === false || ! $disk->put(self::NEWS_PLACEHOLDER, $contents)) {
            return;
        }

        foreach (ImageService::VARIANT_WIDTHS as $width) {
            $disk->delete("placeholders/news-default-{$width}w.webp");
        }

        ImageService::flushCache();
    }

    /** @return list<string> */
    public function missingCoreAssets(): array
    {
        $disk = Storage::disk('public');

        return array_values(array_filter([self::LOGO, self::NEWS_PLACEHOLDER], fn (string $path): bool => ! $disk->exists($path) || $disk->size($path) === 0));
    }

    private function generateLogo(): void
    {
        $disk = Storage::disk('public');

        // 1. Main GP Ansor Emblem (Green triangle with crescent, 9 stars, and ANSOR ribbon)
        $ansorLogo = <<<'SVG'
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none">
  <defs>
    <linearGradient id="ansorGreen" x1="0" y1="0" x2="120" y2="120" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#16a34a"/>
      <stop offset="100%" stop-color="#065f46"/>
    </linearGradient>
  </defs>
  <polygon points="60,8 112,96 8,96" fill="url(#ansorGreen)" stroke="#fde047" stroke-width="3" stroke-linejoin="round"/>
  <polygon points="60,17 103,91 17,91" fill="none" stroke="#ffffff" stroke-width="1.2" stroke-opacity="0.7"/>
  <!-- Crescent & Stars -->
  <path d="M64 46A13 13 0 1 0 64 70A10.5 10.5 0 1 1 64 46Z" fill="#ffffff"/>
  <polygon points="60,26 61.5,30 65.5,30 62.2,32.4 63.5,36.5 60,34 56.5,36.5 57.8,32.4 54.5,30 58.5,30" fill="#fde047"/>
  <circle cx="46" cy="40" r="2" fill="#fde047"/>
  <circle cx="74" cy="40" r="2" fill="#fde047"/>
  <circle cx="38" cy="54" r="2" fill="#fde047"/>
  <circle cx="82" cy="54" r="2" fill="#fde047"/>
  <circle cx="32" cy="70" r="2" fill="#fde047"/>
  <circle cx="88" cy="70" r="2" fill="#fde047"/>
  <circle cx="48" cy="78" r="2" fill="#fde047"/>
  <circle cx="72" cy="78" r="2" fill="#fde047"/>
  <!-- Bottom Banner -->
  <rect x="12" y="98" width="96" height="15" rx="4" fill="#15803d" stroke="#fde047" stroke-width="1.5"/>
  <text x="60" y="109" text-anchor="middle" fill="#ffffff" font-family="Inter, Arial, sans-serif" font-weight="800" font-size="10" letter-spacing="2">ANSOR</text>
</svg>
SVG;
        $disk->put(self::LOGO, $ansorLogo);
    }
}
