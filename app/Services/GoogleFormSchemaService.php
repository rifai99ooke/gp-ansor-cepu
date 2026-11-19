<?php

declare(strict_types=1);

namespace App\Services;

use App\Enums\RegistrationSubmissionResult;
use App\Models\RegistrationForm;
use DOMDocument;
use DOMXPath;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;

class GoogleFormSchemaService
{
    private const SCHEMA_CACHE_PREFIX = 'google_form_schema_v7_';

    private const TEMPORARY_FAILURE = 'temporary_failure';

    private const UNSUPPORTED_FORM = 'unsupported';

    private const EMAIL_COLLECTION_DISABLED = 1;

    /**
     * Extract form schema (title, description, fields) from a RegistrationForm's Google Form URL.
     *
     * @return array{
     *     title: ?string,
     *     description: ?string,
     *     action_url: string,
     *     fields: array<int, array{
     *         id: string,
     *         input_name: string,
     *         entry_key: string,
     *         label: string,
     *         description: ?string,
     *         type: string,
     *         required: bool,
     *         options: array<int, string>,
     *         placeholder: string
     *     }>
     * }|null
     */
    public function getSchema(RegistrationForm $form, bool $refresh = false): ?array
    {
        $url = $this->sourceUrl($form);
        if (! GoogleFormUrlNormalizer::isAllowedFormUrl($url)) {
            return null;
        }

        $cacheKey = $this->cacheKey($url);

        if ($refresh) {
            $fresh = $this->refreshSchema($cacheKey, $url);

            return is_array($fresh) ? $fresh : null;
        }

        $cached = Cache::get($cacheKey);
        if ($cached === null) {
            $cached = Cache::lock($cacheKey.':fetch', 8)->get(function () use ($cacheKey, $url): array|string {
                $result = Cache::get($cacheKey);
                if ($result !== null) {
                    return $result;
                }

                return $this->refreshSchema($cacheKey, $url);
            });
        }

        return is_array($cached) ? $cached : null;
    }

    /** @return array<string, mixed>|null */
    public function cachedSchema(RegistrationForm $form): ?array
    {
        $cached = Cache::get($this->cacheKey($this->sourceUrl($form)));

        return is_array($cached) ? $cached : null;
    }

    private function sourceUrl(RegistrationForm $form): string
    {
        return trim((string) ($form->form_url ?: $form->embed_url));
    }

    private function cacheKey(string $url): string
    {
        return self::SCHEMA_CACHE_PREFIX.md5($url);
    }

    /** @return array<string, mixed>|string */
    private function refreshSchema(string $cacheKey, string $url): array|string
    {
        $result = $this->loadSchema($url);
        Cache::put($cacheKey, $result, match ($result) {
            self::TEMPORARY_FAILURE => 30,
            self::UNSUPPORTED_FORM => 300,
            default => 3600,
        });

        return $result;
    }

    /** @return array<string, mixed>|string */
    private function loadSchema(string $url): array|string
    {
        try {
            $result = app(GoogleFormUrlNormalizer::class)->requestForm($url);
        } catch (ConnectionException) {
            return self::TEMPORARY_FAILURE;
        }

        $response = $result['response'] ?? null;
        if ($response === null) {
            return self::UNSUPPORTED_FORM;
        }

        if ($response->serverError() || in_array($response->status(), [408, 429], true)) {
            return self::TEMPORARY_FAILURE;
        }

        if ($response->successful() && GoogleFormUrlNormalizer::isAllowedEmbedUrl($result['url'])) {
            $schema = $this->parseHtml($response->body(), $result['url']);
            if (($schema['action_url'] ?? null) !== null) {
                return $schema;
            }
        }

        return self::UNSUPPORTED_FORM;
    }

    /**
     * Clear cached schema for a given Google Form URL.
     */
    public function forgetCache(?string $url): void
    {
        if (filled($url)) {
            Cache::forget($this->cacheKey(trim((string) $url)));
        }
    }

    /**
     * Parse raw Google Form HTML containing FB_PUBLIC_LOAD_DATA_ into our normalized schema array.
     * Date and time questions require Google's component fields and subtype metadata, so forms
     * containing them use the original Google Form rather than a partial native schema.
     *
     * @return array{
     *     title: ?string,
     *     description: ?string,
     *     action_url: ?string,
     *     fields: array<int, array{
     *         id: string,
     *         input_name: string,
     *         entry_key: string,
     *         label: string,
     *         description: ?string,
     *         type: string,
     *         required: bool,
     *         options: array<int, string>,
     *         placeholder: string
     *     }>
     * }|null
     */
    public function parseHtml(string $html, ?string $sourceUrl = null): ?array
    {
        if (! preg_match('/var\s+FB_PUBLIC_LOAD_DATA_\s*=\s*(\[.*?\]);\s*<\/script>/s', $html, $matches)) {
            return null;
        }

        $data = json_decode($matches[1], true);
        if (! is_array($data) || ! isset($data[1]) || ! is_array($data[1])) {
            return null;
        }

        $formMeta = $data[1];
        if ($this->usesUnsupportedEmailCollection($formMeta)) {
            return null;
        }

        $title = isset($formMeta[8]) && is_string($formMeta[8]) ? trim($formMeta[8]) : null;
        $description = isset($formMeta[0]) && is_string($formMeta[0]) ? trim($formMeta[0]) : null;
        $rawItems = is_array($formMeta[1] ?? null) ? $formMeta[1] : [];

        $fields = [];

        foreach ($rawItems as $item) {
            if (! is_array($item)) {
                return null;
            }

            $label = isset($item[1]) && is_string($item[1]) ? trim($item[1]) : '';
            $helpText = isset($item[2]) && is_string($item[2]) && trim($item[2]) !== '' ? trim($item[2]) : null;
            $typeCode = isset($item[3]) && is_int($item[3]) ? $item[3] : null;
            $inputs = $item[4] ?? null;

            if (in_array($typeCode, [6, 11, 12], true)) {
                continue;
            }

            if (
                ! in_array($typeCode, [0, 1, 2, 3, 4], true)
                || $label === ''
                || ! is_array($inputs)
                || count($inputs) !== 1
                || ! isset($inputs[0])
                || ! is_array($inputs[0])
            ) {
                return null;
            }

            $firstInput = $inputs[0];
            $entryId = $firstInput[0] ?? null;
            if ((! is_int($entryId) && ! is_string($entryId)) || ! ctype_digit((string) $entryId)) {
                return null;
            }

            $entryIdStr = (string) $entryId;
            if (isset($fields[$entryIdStr])) {
                return null;
            }

            $validations = $firstInput[4] ?? [];
            $hasEmailValidation = $typeCode === 0 && is_array($validations) && count($validations) === 1
                && is_array($validations[0] ?? null) && ($validations[0][0] ?? null) === 2
                && ($validations[0][1] ?? null) === 102;
            if ($validations !== [] && ! $hasEmailValidation) {
                return null;
            }

            $required = ((int) ($firstInput[2] ?? 0)) === 1;

            $options = [];
            if (isset($firstInput[1]) && is_array($firstInput[1])) {
                foreach ($firstInput[1] as $opt) {
                    if (! is_array($opt) || ! is_string($opt[0] ?? null)
                        || trim($opt[0]) === '' || trim($opt[0]) !== $opt[0]
                        || (in_array($typeCode, [2, 3, 4], true) && (
                            ! in_array($opt[4] ?? null, [null, false, 0], true)
                            || ! in_array($opt[2] ?? null, [null, 0], true)
                        ))) {
                        return null;
                    }

                    $options[] = $opt[0];
                }
            }

            if (in_array($typeCode, [2, 3, 4], true) && ($options === [] || count($options) !== count(array_unique($options)))) {
                return null;
            }

            $fieldType = $this->resolveFieldType($typeCode, $label, $hasEmailValidation);

            $fields[$entryIdStr] = [
                'id' => $entryIdStr,
                'input_name' => 'entry_'.$entryIdStr,
                'entry_key' => 'entry.'.$entryIdStr,
                'label' => $label,
                'description' => $helpText,
                'type' => $fieldType,
                'required' => $required,
                'options' => $options,
                'placeholder' => $this->resolvePlaceholder($label, $fieldType),
            ];
        }

        if ($fields === []) {
            return null;
        }

        return [
            'title' => $title,
            'description' => $description,
            'action_url' => $sourceUrl ? $this->buildFormResponseUrl($sourceUrl) : null,
            'fields' => array_values($fields),
        ];
    }

    /**
     * Google stores email collection outside the question list, in settings block 10.
     * Mode 6 uses 1 for disabled, 2 for verified accounts, and 3 for responder input;
     * older forms use the boolean flag at 4. Unknown settings require the original form.
     *
     * @param  array<int, mixed>  $formMeta
     */
    private function usesUnsupportedEmailCollection(array $formMeta): bool
    {
        $settings = $formMeta[10] ?? null;
        if ($settings === null) {
            return false;
        }

        if (! is_array($settings)) {
            return true;
        }

        return ! in_array($settings[4] ?? null, [null, false, 0], true)
            || ! in_array($settings[6] ?? null, [null, self::EMAIL_COLLECTION_DISABLED], true);
    }

    /**
     * Submit validated form data to Google Forms /formResponse endpoint.
     *
     * @param  array<string, mixed>|null  $schema
     * @param  array<string, mixed>  $validatedInput
     */
    public function submit(RegistrationForm $form, ?array $schema, array $validatedInput): RegistrationSubmissionResult
    {
        $actionUrl = $schema['action_url'] ?? null;
        if ($actionUrl === null || $this->buildFormResponseUrl($actionUrl) !== $actionUrl) {
            return RegistrationSubmissionResult::Rejected;
        }

        $queryParts = [];
        foreach ($schema['fields'] as $field) {
            $inputName = $field['input_name'];
            $entryKey = $field['entry_key'];

            if (! array_key_exists($inputName, $validatedInput) || $validatedInput[$inputName] === null) {
                continue;
            }

            $value = $validatedInput[$inputName];
            if (is_array($value)) {
                foreach ($value as $item) {
                    if ($item !== null && $item !== '') {
                        $queryParts[] = rawurlencode($entryKey).'='.rawurlencode((string) $item);
                    }
                }
            } else {
                $queryParts[] = rawurlencode($entryKey).'='.rawurlencode((string) $value);
            }
        }

        try {
            $response = Http::connectTimeout(4)
                ->timeout(8)
                ->withoutRedirecting()
                ->withHeaders([
                    'User-Agent' => 'GPAnsorPortal/1.0',
                    'Referer' => (string) $form->form_url,
                ])
                ->withBody(implode('&', $queryParts), 'application/x-www-form-urlencoded')
                ->post($actionUrl);

            if ($response->ok() && $this->hasSubmissionConfirmation($response->body())) {
                return RegistrationSubmissionResult::Confirmed;
            }

            if (($response->clientError() && $response->status() !== 408)
                || ($response->redirect() && parse_url($response->header('Location'), PHP_URL_HOST) === 'accounts.google.com')) {
                return RegistrationSubmissionResult::Rejected;
            }
        } catch (ConnectionException) {
            return RegistrationSubmissionResult::Unconfirmed;
        }

        return RegistrationSubmissionResult::Unconfirmed;
    }

    /**
     * Google's viewer HTML is not a documented response API. Recognize its confirmation elements
     * independently of localized or custom message text, treating unknown markup as unconfirmed.
     */
    private function hasSubmissionConfirmation(string $html): bool
    {
        if (trim($html) === '') {
            return false;
        }

        $document = new DOMDocument;
        if (! $document->loadHTML($html, LIBXML_NONET | LIBXML_NOERROR | LIBXML_NOWARNING)) {
            return false;
        }

        return (bool) (new DOMXPath($document))->evaluate(
            "boolean(//div[contains(concat(' ', normalize-space(@class), ' '), ' vHW8K ')"
            ." or contains(concat(' ', normalize-space(@class), ' '), ' freebirdFormviewerViewResponseConfirmationMessage ')])"
        );
    }

    /**
     * Convert a Google Form /viewform URL into its /formResponse POST endpoint.
     */
    public function buildFormResponseUrl(string $url): ?string
    {
        $trimmed = trim($url);
        if ($trimmed === '') {
            return null;
        }

        $parsed = parse_url($trimmed);
        if (! GoogleFormUrlNormalizer::isAllowedEmbedUrl($trimmed) || ! is_array($parsed)) {
            return null;
        }

        $path = $parsed['path'] ?? '';
        if (preg_match('#^(/forms/(?:u/[0-9]+/)?d/(?:e/)?[a-zA-Z0-9_-]+)(?:/|$)#D', $path, $matches)) {
            return 'https://docs.google.com'.$matches[1].'/formResponse';
        }

        return null;
    }

    private function resolveFieldType(int $typeCode, string $label, bool $hasEmailValidation): string
    {
        return match ($typeCode) {
            1 => 'textarea',
            2 => 'radio',
            3 => 'select',
            4 => 'checkbox',
            default => $hasEmailValidation ? 'email' : $this->resolveTextSubtype($label),
        };
    }

    private function resolveTextSubtype(string $label): string
    {
        $lowerLabel = mb_strtolower($label);

        if (
            str_contains($lowerLabel, 'telepon')
            || str_contains($lowerLabel, 'whatsapp')
            || str_contains($lowerLabel, 'no. hp')
            || str_contains($lowerLabel, 'nomor hp')
            || str_contains($lowerLabel, 'handphone')
        ) {
            return 'tel';
        }

        return 'text';
    }

    private function resolvePlaceholder(string $label, string $fieldType): string
    {
        return match ($fieldType) {
            'email' => 'nama@email.com',
            'tel' => 'Contoh: 081234567890',
            'textarea' => 'Tuliskan '.mb_strtolower($label).' lengkap Anda...',
            default => 'Masukkan '.mb_strtolower($label).' Anda',
        };
    }
}
