<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\RegistrationForm;
use App\Services\GoogleFormSchemaService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class RegistrationSubmissionIntegrityTest extends TestCase
{
    use RefreshDatabase;

    private const FORM = 'https://docs.google.com/forms/d/e/SubmissionIntegrity';

    public function test_native_form_renders_a_submission_token(): void
    {
        $this->createForm();
        Http::fake([self::FORM.'/viewform' => Http::response($this->formHtml())]);

        $this->get('/pendaftaran')->assertOk()
            ->assertViewHas('submissionToken', fn (mixed $token): bool => is_string($token) && $token !== '')
            ->assertSee('name="submission_token"', false);
    }

    public function test_a_previously_managed_campaign_receives_submissions_during_its_portal_schedule(): void
    {
        $this->freezeTime();
        $form = $this->createForm();
        $form->forceFill([
            'opens_at' => now()->addHour(),
            'closes_at' => now()->addHours(2),
            'google_form_id' => 'LegacyEditor',
            'google_accepting_responses' => false,
        ])->saveQuietly();
        Http::fake([
            self::FORM.'/viewform' => Http::response($this->formHtml()),
            self::FORM.'/formResponse' => Http::response($this->confirmationHtml()),
        ]);

        $this->get('/pendaftaran')->assertOk()->assertSee('Pendaftaran Segera Dibuka');

        $this->travelTo($form->opens_at);
        $answers = ['submission_token' => $this->submissionToken(), 'entry_123' => 'Peserta uji'];
        $this->followingRedirects()->post('/pendaftaran', $answers)
            ->assertOk()
            ->assertSee('Pendaftaran Berhasil Dikirim!');
        Http::assertSent(fn (Request $request): bool => $request->method() === 'POST' && $request->url() === self::FORM.'/formResponse');

        $this->travelTo($form->closes_at);
        $this->get('/pendaftaran')->assertOk()->assertSee('Pendaftaran Telah Ditutup');
    }

    public function test_missing_or_altered_submission_tokens_do_not_reach_google(): void
    {
        $this->createForm();
        Http::fake([
            self::FORM.'/viewform' => Http::response($this->formHtml()),
            self::FORM.'/formResponse' => Http::response($this->confirmationHtml()),
        ]);

        $this->post('/pendaftaran', ['entry_123' => 'Peserta uji'])
            ->assertSessionHasErrors('form');

        $token = $this->submissionToken();
        $this->post('/pendaftaran', ['submission_token' => 'invalid-'.$token, 'entry_123' => 'Peserta uji'])
            ->assertSessionHasErrors('form');

        Http::assertNotSent(fn (Request $request): bool => $request->method() === 'POST');
    }

    public function test_submitting_a_stale_tab_does_not_send_answers_to_the_replacement_campaign(): void
    {
        $form = $this->createForm();
        $replacement = 'https://docs.google.com/forms/d/e/ReplacementCampaign';
        Http::fake([
            self::FORM.'/viewform' => Http::response($this->formHtml()),
            $replacement.'/viewform' => Http::response($this->formHtml(456)),
            $replacement.'/formResponse' => Http::response($this->confirmationHtml()),
        ]);
        $token = $this->submissionToken();
        $form->update(['form_url' => $replacement.'/viewform']);

        $this->post('/pendaftaran', ['submission_token' => $token, 'entry_123' => 'Peserta uji'])
            ->assertRedirect(route('pendaftaran.index'))
            ->assertSessionHasErrors('form')
            ->assertSessionMissing('registration_submitted');

        Http::assertNotSent(fn (Request $request): bool => $request->method() === 'POST');
    }

    public function test_changed_google_questions_invalidate_the_token_even_when_the_form_url_is_unchanged(): void
    {
        $this->createForm();
        Http::fake([
            self::FORM.'/viewform' => Http::sequence()
                ->push($this->formHtml())
                ->whenEmpty(Http::response($this->formHtml(456))),
            self::FORM.'/formResponse' => Http::response($this->confirmationHtml()),
        ]);
        $token = $this->submissionToken();

        $this->post('/pendaftaran', ['submission_token' => $token, 'entry_123' => 'Peserta uji'])
            ->assertRedirect(route('pendaftaran.index'))
            ->assertSessionHasErrors('form')
            ->assertSessionMissing('registration_submitted');

        Http::assertNotSent(fn (Request $request): bool => $request->method() === 'POST');
    }

    public function test_replaying_a_confirmed_submission_token_sends_one_answer_to_google(): void
    {
        $this->createForm();
        Http::fake([
            self::FORM.'/viewform' => Http::response($this->formHtml()),
            self::FORM.'/formResponse' => Http::response($this->confirmationHtml()),
        ]);
        $answers = ['submission_token' => $this->submissionToken(), 'entry_123' => 'Peserta uji'];

        $this->post('/pendaftaran', $answers)->assertSessionHas('registration_submitted', true);
        $this->post('/pendaftaran', $answers)->assertRedirect(route('pendaftaran.index'));

        $posts = Http::recorded(fn (Request $request): bool => $request->method() === 'POST');
        $this->assertCount(1, $posts);
        $this->assertSame('entry.123=Peserta%20uji', $posts->first()[0]->body());
    }

    public function test_a_cache_miss_fetches_the_google_schema_once_during_submission(): void
    {
        $this->createForm();
        Http::fake([
            self::FORM.'/viewform' => Http::sequence()->push($this->formHtml())->push($this->formHtml()),
            self::FORM.'/formResponse' => Http::response($this->confirmationHtml()),
        ]);
        $token = $this->submissionToken();
        app(GoogleFormSchemaService::class)->forgetCache(self::FORM.'/viewform');

        $this->post('/pendaftaran', ['submission_token' => $token, 'entry_123' => 'Peserta uji'])
            ->assertSessionHas('registration_submitted', true);

        Http::assertSentCount(3);
    }

    public function test_replaying_a_token_after_an_uncertain_result_does_not_send_again(): void
    {
        $this->createForm();
        $attempts = 0;
        $timeout = Http::failedConnection();
        Http::fake([
            self::FORM.'/viewform' => Http::response($this->formHtml()),
            self::FORM.'/formResponse' => function (Request $request) use (&$attempts, $timeout) {
                $attempts++;

                return $timeout($request);
            },
        ]);
        $answers = ['submission_token' => $this->submissionToken(), 'entry_123' => 'Peserta uji'];

        $this->post('/pendaftaran', $answers)->assertSessionHas('registration_failed.unconfirmed', true);
        $this->post('/pendaftaran', $answers)->assertSessionHas('registration_failed.unconfirmed', true);

        $this->assertSame(1, $attempts);
    }

    public function test_a_second_request_while_the_first_is_sending_cannot_post_to_google(): void
    {
        $this->createForm();
        $attempts = 0;
        $answers = [];
        Http::preventStrayRequests();
        Http::fake([
            self::FORM.'/viewform' => Http::response($this->formHtml()),
            self::FORM.'/formResponse' => function () use (&$answers, &$attempts) {
                $attempts++;
                if ($attempts === 1) {
                    $this->post('/pendaftaran', $answers)->assertSessionHas('registration_failed.unconfirmed', true);
                }

                return Http::response($this->confirmationHtml());
            },
        ]);
        $answers = ['submission_token' => $this->submissionToken(), 'entry_123' => 'Peserta uji'];

        $this->post('/pendaftaran', $answers)->assertSessionHas('registration_submitted', true);

        $this->assertSame(1, $attempts);
    }

    private function createForm(): RegistrationForm
    {
        Http::preventStrayRequests();

        return RegistrationForm::factory()->create(['form_url' => self::FORM.'/viewform']);
    }

    private function submissionToken(): string
    {
        return $this->get('/pendaftaran')->assertOk()
            ->assertViewHas('submissionToken', fn (mixed $token): bool => is_string($token) && $token !== '')
            ->viewData('submissionToken');
    }

    private function formHtml(int $entryId = 123): string
    {
        $form = [null, [null, [[1, 'Nama', null, 0, [[$entryId, null, 0]]]]]];

        return '<script>var FB_PUBLIC_LOAD_DATA_ = '.json_encode($form, JSON_THROW_ON_ERROR).';</script>';
    }

    private function confirmationHtml(): string
    {
        return '<div class="vHW8K">Jawaban Anda telah direkam.</div>';
    }
}
