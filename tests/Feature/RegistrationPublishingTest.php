<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Enums\RegistrationStatus;
use App\Filament\Pages\RegistrationPage;
use App\Models\RegistrationForm;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Livewire\Livewire;
use Tests\TestCase;

class RegistrationPublishingTest extends TestCase
{
    use RefreshDatabase;

    private const VIEWER_URL = 'https://docs.google.com/forms/d/e/PublicCampaign/viewform';

    private const API_URL = 'https://forms.googleapis.com/v1/forms/EditorCampaign';

    public function test_google_acceptance_follows_the_open_and_close_schedule(): void
    {
        $this->configureGoogle();
        $this->travelTo(Carbon::parse('2026-11-19 09:00', 'Asia/Jakarta'));
        $form = RegistrationForm::factory()->create([
            'form_url' => self::VIEWER_URL,
            'google_form_id' => 'EditorCampaign',
            'opens_at' => now()->addMinutes(3),
            'closes_at' => now()->addMinutes(8),
        ]);
        $remoteAccepting = false;
        $changes = [];
        Http::preventStrayRequests();
        Http::fake([
            'https://oauth2.googleapis.com/token' => Http::response(['access_token' => 'test-access']),
            self::API_URL.'?*' => function () use (&$remoteAccepting) {
                return Http::response($this->googleForm($remoteAccepting));
            },
            self::API_URL.':setPublishSettings' => function (Request $request) use (&$remoteAccepting, &$changes) {
                $remoteAccepting = $request['publishSettings']['publishState']['isAcceptingResponses'];
                $changes[] = $remoteAccepting;

                return Http::response($this->googleForm($remoteAccepting));
            },
        ]);

        $this->artisan('registration:sync-google')->assertSuccessful();
        $this->assertSame(RegistrationStatus::Upcoming, $form->refresh()->status());
        $this->assertFalse($form->google_accepting_responses);
        $this->assertSame([], $changes);

        $this->travelTo($form->opens_at);
        $this->assertFalse($form->refresh()->isOpen());
        $this->artisan('registration:sync-google')->assertSuccessful();
        $this->assertTrue($form->refresh()->isOpen());

        $this->travelTo($form->closes_at);
        $this->assertFalse($form->refresh()->isOpen());
        $this->artisan('registration:sync-google')->assertSuccessful();
        $this->assertFalse($form->refresh()->google_accepting_responses);
        $this->assertSame([true, false], $changes);
        Http::assertSent(fn (Request $request): bool => $request->url() === self::API_URL.':setPublishSettings'
            && $request->hasHeader('Authorization', 'Bearer test-access'));
    }

    public function test_an_unrelated_google_form_is_never_changed_and_the_portal_stays_unavailable(): void
    {
        $this->configureGoogle();
        $form = RegistrationForm::factory()->create(['form_url' => self::VIEWER_URL, 'google_form_id' => 'EditorCampaign']);
        Http::preventStrayRequests();
        Http::fake([
            'https://oauth2.googleapis.com/token' => Http::response(['access_token' => 'test-access']),
            self::API_URL.'?*' => Http::response(array_replace($this->googleForm(true), [
                'responderUri' => 'https://docs.google.com/forms/d/e/Unrelated/viewform',
            ])),
        ]);

        $this->artisan('registration:sync-google')->assertFailed();
        $this->assertNotNull($form->refresh()->google_sync_error);
        $this->assertFalse($form->isOpen());
        $this->get('/pendaftaran')->assertOk()->assertSee('Pendaftaran Belum Tersedia')->assertDontSee('Buka Google Form');
        Http::assertNotSent(fn (Request $request): bool => str_ends_with($request->url(), ':setPublishSettings'));
    }

    public function test_a_new_editor_id_must_match_the_respondent_link_before_saving(): void
    {
        $this->configureGoogle();
        $this->actingAs(User::factory()->create());
        Storage::fake('public');
        Http::preventStrayRequests();
        Http::fake([
            'https://oauth2.googleapis.com/token' => Http::response(['access_token' => 'test-access']),
            self::API_URL.'?*' => Http::response($this->googleForm(false)),
        ]);

        Livewire::test(RegistrationPage::class)->fillForm([
            'title' => 'Pendaftaran Uji',
            'form_url' => 'https://docs.google.com/forms/d/e/OtherCampaign/viewform',
            'google_form_id' => 'EditorCampaign',
            'cover_image' => UploadedFile::fake()->createWithContent('sampul.png', base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a5e8AAAAASUVORK5CYII=')),
        ])->call('save')->assertHasFormErrors(['form_url']);

        $this->assertDatabaseEmpty('registration_forms');
        $this->assertSame([], Storage::disk('public')->allFiles('forms'));
    }

    public function test_admin_can_replace_an_unreachable_editor_id_after_confirming_manual_closure(): void
    {
        $this->configureGoogle();
        $this->actingAs(User::factory()->create());
        $form = RegistrationForm::factory()->create([
            'form_url' => self::VIEWER_URL,
            'google_form_id' => 'WrongEditor',
            'is_active' => false,
        ]);
        Http::preventStrayRequests();
        Http::fake([
            'https://oauth2.googleapis.com/token' => Http::response(['access_token' => 'test-access']),
            'https://forms.googleapis.com/v1/forms/WrongEditor?*' => Http::response([], 404),
            self::API_URL.'?*' => Http::response($this->googleForm(false)),
        ]);

        $page = Livewire::test(RegistrationPage::class)
            ->fillForm(['google_form_id' => 'EditorCampaign', 'is_active' => true]);
        $page->call('save')->assertHasFormErrors(['form_url']);
        $this->assertSame('WrongEditor', $form->refresh()->google_form_id);

        $page->callAction('recover_google')->assertHasNoFormErrors();
        $this->assertSame('EditorCampaign', $form->refresh()->google_form_id);
        $this->assertFalse($form->is_active);
    }

    public function test_a_form_known_to_be_accepting_cannot_be_replaced_even_with_manual_confirmation(): void
    {
        $this->configureGoogle();
        $this->actingAs(User::factory()->create());
        $form = RegistrationForm::factory()->create([
            'form_url' => self::VIEWER_URL,
            'google_form_id' => 'EditorCampaign',
            'is_active' => false,
        ]);
        Http::preventStrayRequests();
        Http::fake([
            'https://oauth2.googleapis.com/token' => Http::response(['access_token' => 'test-access']),
            self::API_URL.'?*' => Http::response($this->googleForm(true)),
        ]);

        Livewire::test(RegistrationPage::class)->fillForm(['google_form_id' => null])
            ->callAction('recover_google')->assertHasFormErrors(['form_url'], 'form');

        $this->assertSame('EditorCampaign', $form->refresh()->google_form_id);
    }

    private function configureGoogle(): void
    {
        config(['services.google_forms' => ['client_id' => 'test-client', 'client_secret' => 'test-secret', 'refresh_token' => 'test-refresh']]);
    }

    /** @return array<string, mixed> */
    private function googleForm(bool $accepting): array
    {
        return [
            'formId' => 'EditorCampaign',
            'responderUri' => self::VIEWER_URL,
            'publishSettings' => ['publishState' => ['isPublished' => true, 'isAcceptingResponses' => $accepting]],
        ];
    }
}
