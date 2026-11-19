<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Enums\RegistrationSubmissionResult;
use App\Models\RegistrationForm;
use App\Services\GoogleFormSchemaService;
use App\Services\RegistrationSubmissionAttempts;
use Illuminate\Contracts\View\View;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class RegistrationController extends Controller
{
    public function index(Request $request, GoogleFormSchemaService $schemaService, RegistrationSubmissionAttempts $attempts): View
    {
        $form = RegistrationForm::query()
            ->ordered()
            ->first();

        $schema = ($form !== null && $form->isOpen())
            ? $schemaService->getSchema($form)
            : null;

        return view('registration.show', [
            'form' => $form,
            'schema' => $schema,
            'submissionToken' => $schema === null ? null : $attempts->issue($form, $schema, $request->session()->token()),
        ]);
    }

    public function submit(Request $request, GoogleFormSchemaService $schemaService, RegistrationSubmissionAttempts $attempts): RedirectResponse
    {
        $redirect = redirect()->route('pendaftaran.index');
        $staleMessage = 'Formulir ini sudah berubah atau kedaluwarsa. Muat ulang formulir sebelum mengisi kembali.';
        $token = $request->input('submission_token');
        $claims = is_string($token) ? $attempts->read($token, $request->session()->token()) : null;
        if ($claims === null) {
            return $redirect->withErrors(['form' => $staleMessage]);
        }

        $attemptId = $claims['attempt'];
        if (($result = $attempts->result($attemptId)) !== null) {
            return $this->submissionResponse($redirect, $result);
        }

        $form = RegistrationForm::query()
            ->ordered()
            ->first();

        if ($form === null || ! $form->isOpen()) {
            return $redirect->withErrors(['form' => 'Pendaftaran saat ini sedang ditutup.']);
        }

        if ($attempts->campaignVersion($form) !== $claims['campaign']) {
            return $redirect->withErrors(['form' => $staleMessage]);
        }

        $validated = null;
        $cached = $schemaService->cachedSchema($form);
        if ($cached !== null && $attempts->schemaVersion($cached) === $claims['schema']) {
            $validated = $this->validateAnswers($request, $cached, $redirect);
            if ($validated instanceof RedirectResponse) {
                return $validated;
            }
        }

        $schema = $schemaService->getSchema($form, refresh: true);
        if ($schema === null) {
            return $redirect->withErrors(['form' => 'Formulir pendaftaran belum dapat dimuat. Silakan coba lagi atau isi melalui Google Form.']);
        }
        if ($attempts->schemaVersion($schema) !== $claims['schema']) {
            return $redirect->withErrors(['form' => $staleMessage]);
        }

        $validated ??= $this->validateAnswers($request, $schema, $redirect);
        if ($validated instanceof RedirectResponse) {
            return $validated;
        }

        $claimed = DB::transaction(function () use ($attempts, $claims, $attemptId): ?bool {
            $current = RegistrationForm::query()->ordered()->lockForUpdate()->first();
            if ($current === null || ! $current->isOpen() || $attempts->campaignVersion($current) !== $claims['campaign']
                || $claims['expires_at'] <= now()->timestamp) {
                return null;
            }

            return $attempts->claim($attemptId, $claims['expires_at']);
        }, attempts: 3);

        if ($claimed === null) {
            return $redirect->withErrors(['form' => $staleMessage]);
        }
        if (! $claimed) {
            return $this->submissionResponse($redirect, $attempts->result($attemptId) ?? RegistrationSubmissionResult::Unconfirmed);
        }

        $result = $schemaService->submit($form, $schema, $validated);
        $attempts->finish($attemptId, $result);

        return $this->submissionResponse($redirect, $result);
    }

    /**
     * @param  array<string, mixed>  $schema
     * @return array<string, mixed>|RedirectResponse
     */
    private function validateAnswers(Request $request, array $schema, RedirectResponse $redirect): array|RedirectResponse
    {
        $rules = [];
        $attributes = [];

        foreach ($schema['fields'] as $field) {
            $inputName = $field['input_name'];
            $options = $field['options'] ?? [];
            $fieldRules = [$field['required'] ? 'required' : 'nullable'];

            if ($field['type'] === 'checkbox') {
                $fieldRules[] = 'array';
                $itemRules = ['string', 'max:500'];
                if ($options !== []) {
                    $itemRules[] = Rule::in($options);
                }
                $rules[$inputName.'.*'] = $itemRules;
                $attributes[$inputName.'.*'] = $field['label'];
            } elseif ($field['type'] === 'email') {
                $fieldRules[] = 'string';
                $fieldRules[] = 'email';
                $fieldRules[] = 'max:255';
            } elseif (in_array($field['type'], ['select', 'radio'], true)) {
                $fieldRules[] = 'string';
                $fieldRules[] = 'max:500';
                if ($options !== []) {
                    $fieldRules[] = Rule::in($options);
                }
            } else {
                $fieldRules[] = 'string';
                $fieldRules[] = 'max:2000';
            }

            $rules[$inputName] = $fieldRules;
            $attributes[$inputName] = $field['label'];
        }

        $validator = Validator::make($request->all(), $rules, [
            'required' => 'Kolom :attribute wajib diisi.',
            'array' => 'Kolom :attribute harus berisi daftar pilihan.',
            'string' => 'Kolom :attribute harus berupa teks.',
            'email' => 'Format :attribute harus berupa alamat email yang valid.',
            'max' => 'Kolom :attribute terlalu panjang.',
            'in' => 'Pilihan :attribute tidak valid.',
        ], $attributes);

        if ($validator->passes()) {
            return $validator->validated();
        }
        if ($request->expectsJson()) {
            throw new ValidationException($validator);
        }

        return $redirect->withErrors($validator);
    }

    private function submissionResponse(RedirectResponse $redirect, RegistrationSubmissionResult $result): RedirectResponse
    {
        if ($result === RegistrationSubmissionResult::Confirmed) {
            return $redirect->with('registration_submitted', true);
        }

        $unconfirmed = $result === RegistrationSubmissionResult::Unconfirmed;
        $message = $unconfirmed
            ? 'Status pengiriman belum dapat dikonfirmasi. Hubungi panitia untuk mengecek jawaban Anda sebelum mengirim ulang.'
            : 'Google Form menolak pengiriman. Gunakan tautan Google Form untuk melanjutkan.';

        return $redirect
            ->with('registration_failed', ['unconfirmed' => $unconfirmed, 'message' => $message])
            ->withErrors(['form' => $message]);
    }
}
