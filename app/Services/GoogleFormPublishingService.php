<?php

declare(strict_types=1);

namespace App\Services;

use App\Enums\RegistrationStatus;
use App\Models\RegistrationForm;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class GoogleFormPublishingService
{
    public const LOCK = 'registration:google-publishing';

    public function __construct(private GoogleFormSchemaService $schemaService) {}

    public function sync(bool $force = false): bool
    {
        $lock = Cache::lock(self::LOCK, 60);
        if (! $lock->get()) {
            return false;
        }

        try {
            $form = RegistrationForm::query()->ordered()->first();
            if ($form === null || blank($form->google_form_id)) {
                return true;
            }

            $shouldAccept = $form->scheduledStatus() === RegistrationStatus::Open;
            if (! $force && $form->google_accepting_responses === $shouldAccept
                && $form->google_synced_at?->gte(now()->subMinutes(5))) {
                return true;
            }

            try {
                $error = $this->syncForm($form, $shouldAccept);
            } catch (ConnectionException) {
                $error = 'Tidak dapat terhubung ke Google Forms.';
            }

            if ($error !== null && $error !== $form->google_sync_error) {
                Log::warning('Sinkronisasi jadwal Google Forms gagal.', ['registration_id' => $form->id, 'reason' => $error]);
            }

            $form->forceFill([
                'google_accepting_responses' => $error === null ? $shouldAccept : null,
                'google_synced_at' => $error === null ? now() : $form->google_synced_at,
                'google_sync_error' => $error,
            ])->saveQuietly();

            return $error === null;
        } finally {
            $lock->release();
        }
    }

    /** @return array{error: ?string, accepting: ?bool} */
    public function inspectConfiguration(string $formUrl, string $googleFormId): array
    {
        try {
            $current = $this->readForm($formUrl, $googleFormId);
        } catch (ConnectionException) {
            $current = 'Tidak dapat terhubung ke Google Forms.';
        }

        return is_string($current)
            ? ['error' => $current, 'accepting' => null]
            : ['error' => null, 'accepting' => $current['accepting']];
    }

    /** @return array{client: PendingRequest, url: string, published: bool, accepting: bool}|string */
    private function readForm(string $formUrl, string $googleFormId): array|string
    {
        $oauth = [
            'client_id' => config('services.google_forms.client_id'),
            'client_secret' => config('services.google_forms.client_secret'),
            'refresh_token' => config('services.google_forms.refresh_token'),
        ];
        if (in_array(null, $oauth, true) || in_array('', $oauth, true)) {
            return 'Kredensial sinkronisasi Google Forms belum lengkap.';
        }

        if (preg_match('/\A[A-Za-z0-9_-]+\z/', $googleFormId) !== 1) {
            return 'ID editor Google Form tidak valid.';
        }

        $oauthResponse = Http::asForm()->connectTimeout(3)->timeout(6)->withoutRedirecting()
            ->post('https://oauth2.googleapis.com/token', $oauth + ['grant_type' => 'refresh_token']);
        $accessToken = $oauthResponse->json('access_token');
        if (! $oauthResponse->successful() || ! is_string($accessToken) || $accessToken === '') {
            return 'Google menolak otorisasi. Periksa kredensial dan izin akun pengelola.';
        }

        $url = 'https://forms.googleapis.com/v1/forms/'.$googleFormId;
        $client = Http::withToken($accessToken)->acceptJson()->connectTimeout(3)->timeout(6)->withoutRedirecting();
        $current = $client->get($url, ['fields' => 'formId,responderUri,publishSettings']);
        if (! $current->successful() || $current->json('formId') !== $googleFormId) {
            return 'Google Form tidak dapat dibaca. Periksa ID editor dan izin akun pengelola.';
        }

        $publishState = $current->json('publishSettings.publishState');
        if (! is_array($publishState)) {
            return 'Google Form ini tidak mendukung sinkronisasi status publikasi.';
        }

        $configuredDestination = $this->respondentPath($formUrl);
        $googleDestination = $this->respondentPath($current->json('responderUri'));
        if ($configuredDestination === null || $configuredDestination !== $googleDestination) {
            return 'Tautan peserta tidak cocok dengan Google Form dari ID editor.';
        }

        return [
            'client' => $client,
            'url' => $url,
            'published' => ($publishState['isPublished'] ?? false) === true,
            'accepting' => ($publishState['isAcceptingResponses'] ?? false) === true,
        ];
    }

    private function syncForm(RegistrationForm $form, bool $shouldAccept): ?string
    {
        $googleFormId = (string) $form->google_form_id;
        $current = $this->readForm((string) $form->form_url, $googleFormId);
        if (is_string($current)) {
            return $current;
        }

        ['client' => $client, 'url' => $url, 'published' => $published, 'accepting' => $accepting] = $current;
        if (($form->scheduledStatus() === RegistrationStatus::Open) !== $shouldAccept) {
            return 'Jadwal berubah saat sinkronisasi. Coba sinkronkan kembali.';
        }

        if ($accepting === $shouldAccept && (! $shouldAccept || $published)) {
            return null;
        }

        $updated = $client->post($url.':setPublishSettings', [
            'publishSettings' => ['publishState' => [
                'isPublished' => $published || $shouldAccept,
                'isAcceptingResponses' => $shouldAccept,
            ]],
            'updateMask' => 'publishState',
        ]);
        $confirmed = $updated->json('publishSettings.publishState');
        if (! $updated->successful() || $updated->json('formId') !== $googleFormId || ! is_array($confirmed)
            || (($confirmed['isAcceptingResponses'] ?? false) === true) !== $shouldAccept
            || ($shouldAccept && ($confirmed['isPublished'] ?? false) !== true)) {
            return 'Google belum mengonfirmasi perubahan status penerimaan.';
        }

        return null;
    }

    private function respondentPath(mixed $url): ?string
    {
        if (! is_string($url)) {
            return null;
        }

        $action = $this->schemaService->buildFormResponseUrl($url);
        $path = $action === null ? null : parse_url($action, PHP_URL_PATH);

        return is_string($path) ? preg_replace('~^/forms/u/[0-9]+/~', '/forms/', $path) : null;
    }
}
