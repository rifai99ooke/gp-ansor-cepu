<?php

declare(strict_types=1);

namespace App\Services;

use App\Enums\RegistrationSubmissionResult;
use App\Models\RegistrationForm;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class RegistrationSubmissionAttempts
{
    private const TABLE = 'registration_submission_attempts';

    /** @param array<string, mixed> $schema */
    public function issue(RegistrationForm $form, array $schema, string $sessionToken): string
    {
        return Crypt::encryptString(json_encode([
            'attempt' => Str::random(40),
            'campaign' => $this->campaignVersion($form),
            'schema' => $this->schemaVersion($schema),
            'session' => $sessionToken,
            'expires_at' => now()->addHours(2)->timestamp,
        ], JSON_THROW_ON_ERROR));
    }

    /** @return array{attempt: string, campaign: string, schema: string, session: string, expires_at: int}|null */
    public function read(string $token, string $sessionToken): ?array
    {
        if ($token === '' || strlen($token) > 2048) {
            return null;
        }

        try {
            $data = json_decode(Crypt::decryptString($token), true);
        } catch (DecryptException) {
            return null;
        }

        if (! is_array($data) || ! is_string($data['attempt'] ?? null)
            || ! is_string($data['campaign'] ?? null) || ! is_string($data['schema'] ?? null)
            || ($data['session'] ?? null) !== $sessionToken || ! is_int($data['expires_at'] ?? null)
            || $data['expires_at'] <= now()->timestamp) {
            return null;
        }

        return $data;
    }

    /** Keep the campaign fingerprint compatible with previously issued submission tokens. */
    public function campaignVersion(RegistrationForm $form): string
    {
        return hash('sha256', json_encode([
            $form->getKey(),
            $form->title,
            $form->form_url,
            $form->embed_url,
            $form->getRawOriginal('google_form_id'),
            $form->getRawOriginal('opens_at'),
            $form->getRawOriginal('closes_at'),
        ], JSON_THROW_ON_ERROR));
    }

    /** @param array<string, mixed> $schema */
    public function schemaVersion(array $schema): string
    {
        return hash('sha256', json_encode($schema, JSON_THROW_ON_ERROR));
    }

    public function result(string $attemptId): ?RegistrationSubmissionResult
    {
        $value = DB::table(self::TABLE)->where('token_hash', hash('sha256', $attemptId))->value('result');

        return RegistrationSubmissionResult::tryFrom((string) $value);
    }

    public function claim(string $attemptId, int $expiresAt): bool
    {
        return DB::table(self::TABLE)->insertOrIgnore([
            'token_hash' => hash('sha256', $attemptId),
            'result' => RegistrationSubmissionResult::Unconfirmed->value,
            'expires_at' => $expiresAt,
        ]) === 1;
    }

    public function finish(string $attemptId, RegistrationSubmissionResult $result): void
    {
        if ($result !== RegistrationSubmissionResult::Unconfirmed) {
            DB::table(self::TABLE)->where('token_hash', hash('sha256', $attemptId))->update(['result' => $result->value]);
        }
    }

    public function prune(): void
    {
        DB::table(self::TABLE)->where('expires_at', '<=', now()->timestamp)->delete();
    }
}
