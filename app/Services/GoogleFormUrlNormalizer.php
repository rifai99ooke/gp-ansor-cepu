<?php

declare(strict_types=1);

namespace App\Services;

use GuzzleHttp\Psr7\Uri;
use GuzzleHttp\Psr7\UriResolver;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;
use Illuminate\Validation\ValidationException;
use InvalidArgumentException;

class GoogleFormUrlNormalizer
{
    /**
     * Allowed hosts for Google Form input.
     *
     * @var array<int, string>
     */
    public const ALLOWED_HOSTS = [
        'docs.google.com',
        'forms.gle',
    ];

    private const FORM_PATH = '/forms/(?:u/[0-9]+/)?d/(?:e/)?[a-zA-Z0-9_-]+';

    /**
     * Normalize user input (docs.google.com URL, forms.gle short URL, or pasted <iframe> HTML)
     * into ['form_url' => string, 'embed_url' => ?string].
     *
     * @return array{form_url: string, embed_url: ?string}
     *
     * @throws ValidationException
     */
    public function normalize(string $rawInput): array
    {
        $input = trim($rawInput);

        if ($input === '') {
            throw ValidationException::withMessages([
                'form_url' => 'URL Google Form wajib diisi.',
            ]);
        }

        // 1. Extract src attribute if input is an <iframe> embed code
        if (stripos($input, '<iframe') !== false) {
            if (preg_match('/\bsrc\s*=\s*(["\'])(.*?)\1/i', $input, $matches)) {
                $input = html_entity_decode(trim($matches[2]), ENT_QUOTES | ENT_HTML5, 'UTF-8');
            } else {
                throw ValidationException::withMessages([
                    'form_url' => 'Kode sematan iframe tidak memiliki atribut src yang valid.',
                ]);
            }
        }

        // Upgrade http:// to https:// if needed
        if (str_starts_with(strtolower($input), 'http://')) {
            $input = 'https://'.substr($input, 7);
        }

        $parsed = parse_url($input);
        $scheme = strtolower($parsed['scheme'] ?? '');
        $host = strtolower($parsed['host'] ?? '');

        if ($scheme !== 'https' || ! in_array($host, self::ALLOWED_HOSTS, true)) {
            throw ValidationException::withMessages([
                'form_url' => 'Host URL tidak diizinkan. Gunakan tautan resmi dari docs.google.com atau forms.gle.',
            ]);
        }

        if ($host === 'forms.gle') {
            if (! self::isAllowedFormUrl($input)) {
                throw ValidationException::withMessages(['form_url' => 'Tautan pendek Google Form tidak valid.']);
            }

            try {
                $resolvedUrl = $this->requestForm($input, resolveOnly: true)['url'] ?? null;
            } catch (ConnectionException) {
                $resolvedUrl = null;
            }

            if (self::isAllowedEmbedUrl($resolvedUrl)) {
                return [
                    'form_url' => $this->stripEmbeddedParam($resolvedUrl),
                    'embed_url' => $this->ensureEmbeddedParam($resolvedUrl),
                ];
            }

            // Fallback to button-only if resolution fails
            return [
                'form_url' => $input,
                'embed_url' => null,
            ];
        }

        if (! self::isAllowedEmbedUrl($input)) {
            throw ValidationException::withMessages([
                'form_url' => 'URL docs.google.com harus merupakan tautan Google Forms (/forms/...).',
            ]);
        }

        return [
            'form_url' => $this->stripEmbeddedParam($input),
            'embed_url' => $this->ensureEmbeddedParam($input),
        ];
    }

    /**
     * Check whether an embed URL is strictly safe to render inside an <iframe>.
     */
    public static function isAllowedEmbedUrl(?string $url): bool
    {
        return self::isAllowedFormUrl($url)
            && strtolower((string) parse_url(trim($url), PHP_URL_HOST)) === 'docs.google.com';
    }

    /**
     * Check whether a form URL is from an allowed Google Form host.
     */
    public static function isAllowedFormUrl(?string $url): bool
    {
        if ($url === null || trim($url) === '' || str_contains($url, '\\') || preg_match('/[[:cntrl:]]/', $url)) {
            return false;
        }

        $parsed = parse_url(trim($url));
        if (! is_array($parsed)) {
            return false;
        }

        $scheme = strtolower($parsed['scheme'] ?? '');
        $host = strtolower($parsed['host'] ?? '');
        $path = $parsed['path'] ?? '';

        if ($scheme !== 'https' || ! in_array($host, self::ALLOWED_HOSTS, true)
            || isset($parsed['user']) || isset($parsed['pass']) || ($parsed['port'] ?? 443) !== 443) {
            return false;
        }

        if ($host === 'docs.google.com') {
            return preg_match('#^'.self::FORM_PATH.'(?:/(?:viewform|edit|formResponse))?/?$#D', $path) === 1;
        }

        return preg_match('#^/[a-zA-Z0-9_-]+/?$#D', $path) === 1;
    }

    /**
     * @return array{url: string, response: ?Response}|null
     *
     * @throws ConnectionException
     */
    public function requestForm(string $url, bool $resolveOnly = false): ?array
    {
        $deadline = hrtime(true) + 6_000_000_000;

        for ($requests = 0; $requests < 5 && self::isAllowedFormUrl($url); $requests++) {
            if ($resolveOnly && self::isAllowedEmbedUrl($url)) {
                return ['url' => $url, 'response' => null];
            }

            $remaining = ($deadline - hrtime(true)) / 1_000_000_000;
            if ($remaining < 0.001) {
                throw new ConnectionException('Google Forms request timed out.');
            }

            $response = Http::timeout($remaining)
                ->connectTimeout(min(4, $remaining))
                ->withoutRedirecting()
                ->withHeaders([
                    'User-Agent' => 'GPAnsorPortal/1.0',
                    'Accept-Language' => 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
                ])
                ->get($url);

            if (! $response->redirect()) {
                return ['url' => $url, 'response' => $response];
            }

            $location = trim($response->header('Location'));
            if ($location === '') {
                return null;
            }

            try {
                $url = (string) UriResolver::resolve(new Uri($url), new Uri($location));
            } catch (InvalidArgumentException) {
                return null;
            }
        }

        return null;
    }

    private function ensureEmbeddedParam(string $url): string
    {
        return $this->buildNormalizedDocsUrl($url, true);
    }

    private function stripEmbeddedParam(string $url): string
    {
        return $this->buildNormalizedDocsUrl($url, false);
    }

    private function buildNormalizedDocsUrl(string $url, bool $embedded): string
    {
        $parsed = parse_url($url);
        $path = $parsed['path'] ?? '';

        if (preg_match('#^('.self::FORM_PATH.')(?:/(edit|formResponse))?/?$#D', $path, $matches)) {
            $path = $matches[1].'/viewform';
        } elseif (! str_ends_with($path, '/viewform') && ! str_contains($path, '/viewform')) {
            $path = rtrim($path, '/').'/viewform';
        }

        $queryParams = [];
        if (isset($parsed['query'])) {
            parse_str($parsed['query'], $queryParams);
        }

        if (($queryParams['usp'] ?? null) === 'publish-editor') {
            unset($queryParams['usp']);
        }

        if ($embedded) {
            $queryParams['embedded'] = 'true';
        } else {
            unset($queryParams['embedded']);
        }

        $queryString = http_build_query($queryParams);

        return 'https://docs.google.com'.$path.($queryString !== '' ? '?'.$queryString : '');
    }
}
