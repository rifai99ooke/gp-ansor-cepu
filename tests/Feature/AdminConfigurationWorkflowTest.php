<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Filament\Pages\RegistrationPage;
use App\Filament\Pages\SettingsPage;
use App\Filament\Pages\VisionMissionPage;
use App\Models\Page;
use App\Models\RegistrationForm;
use App\Models\Setting;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Livewire\Livewire;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class AdminConfigurationWorkflowTest extends TestCase
{
    use RefreshDatabase;

    public function test_vision_and_mission_is_served_without_a_generic_admin_edit_route(): void
    {
        $page = Page::factory()->create([
            'slug' => 'visi-misi',
            'title' => 'Halaman Organisasi',
            'subtitle' => 'Informasi organisasi',
            'content' => '<p style="text-align: center">Konten organisasi</p><script>alert(1)</script>',
        ]);

        $this->get(route('profil.visi-misi'))->assertOk()->assertSee('Halaman Organisasi')->assertSee('Informasi organisasi')
            ->assertSeeHtml('<p style="text-align: center">Konten organisasi</p>')->assertDontSeeHtml('<script>alert(1)</script>');

        $this->actingAs(User::factory()->create())->get("/admin/pages/{$page->getKey()}/edit")->assertNotFound();
    }

    public function test_the_admin_panel_has_no_static_pages_menu_or_list(): void
    {
        $this->actingAs(User::factory()->create());
        $this->get('/admin')->assertOk()->assertDontSee('/admin/pages', false);
        $this->get('/admin/pages')->assertNotFound();
    }

    public function test_admin_publishes_vision_and_mission_when_the_page_has_no_record(): void
    {
        $this->actingAs(User::factory()->create());
        $content = '<h2>Visi</h2><p>Membangun kader mandiri.</p><h2>Misi</h2><ul><li>Mendampingi masyarakat.</li></ul>';

        Livewire::test(VisionMissionPage::class)
            ->assertFormFieldDoesNotExist('title')
            ->assertFormSet(['content' => ''])
            ->assertActionHasUrl('view_public', route('profil.visi-misi'))
            ->fillForm(['content' => $content])
            ->call('save')->assertHasNoFormErrors()->assertNotified();

        $this->assertDatabaseHas('pages', ['slug' => Page::VISION_MISSION_SLUG, 'title' => Page::VISION_MISSION_TITLE, 'content' => $content]);
        $this->get(route('profil.visi-misi'))->assertOk()->assertSeeHtml($content);
    }

    public function test_admin_updates_the_existing_vision_and_mission_page(): void
    {
        $this->actingAs(User::factory()->create());
        $visionMission = Page::factory()->create([
            'slug' => Page::VISION_MISSION_SLUG,
            'title' => 'Visi dan Misi Organisasi',
            'content' => '<p>Isi sebelumnya.</p>',
        ]);
        $legacyPage = Page::factory()->create(['slug' => 'program']);

        Livewire::test(VisionMissionPage::class)
            ->assertFormSet(['subtitle' => $visionMission->subtitle, 'content' => $visionMission->content])
            ->fillForm(['subtitle' => 'Pedoman organisasi', 'content' => '<p>Isi terbaru.</p><script>removed</script>'])
            ->call('save')->assertHasNoFormErrors();

        $this->assertDatabaseCount('pages', 2);
        $this->assertDatabaseHas('pages', ['id' => $visionMission->id, 'title' => $visionMission->title, 'content' => '<p>Isi terbaru.</p>']);
        $this->assertModelExists($legacyPage);
        $this->assertSame($legacyPage->content, $legacyPage->fresh()->content);
        $this->get(route('profil.visi-misi'))->assertOk()->assertSee('Visi dan Misi Organisasi')
            ->assertSee('Pedoman organisasi')->assertSeeHtml('<p>Isi terbaru.</p>')->assertDontSeeHtml('<script>removed</script>');
    }

    public function test_creates_registration_configuration_from_pasted_iframe_markup(): void
    {
        Http::preventStrayRequests();
        $this->actingAs(User::factory()->create());
        $url = 'https://docs.google.com/forms/d/e/AdminConfiguration/viewform';
        $responsesUrl = 'https://docs.google.com/spreadsheets/d/AdminResponses/edit';

        $page = Livewire::test(RegistrationPage::class)->fillForm([
            'title' => 'Pendaftaran Cepu', 'description' => '<p>Ketentuan baru</p>',
            'form_url' => '<iframe src="'.$url.'?embedded=true"></iframe>',
            'responses_url' => $responsesUrl, 'is_active' => false,
        ])->call('save')->assertHasNoFormErrors()->assertNotified();

        $record = RegistrationForm::query()->sole();
        $this->assertSame($url, $record->form_url);
        $this->assertSame($url.'?embedded=true', $record->embed_url);
        $this->assertFalse($record->is_active);
        $page->assertActionHasUrl('view_public', route('pendaftaran.index'))
            ->assertActionVisible('open_responses')->assertActionHasUrl('open_responses', $responsesUrl);
        $this->get('/pendaftaran')->assertOk()->assertSee('Pendaftaran Cepu')->assertSee('Pendaftaran Telah Ditutup');
        Http::assertNothingSent();
    }

    public function test_updates_registration_schedule_and_active_status(): void
    {
        Http::preventStrayRequests();
        $this->freezeTime();
        $this->actingAs(User::factory()->create());
        $record = RegistrationForm::factory()->create();
        $opensAt = now()->addDay()->startOfMinute();
        $closesAt = now()->addDays(3)->startOfMinute();
        $page = Livewire::test(RegistrationPage::class)->assertSee('Status publik: Dibuka');

        $page->fillForm(['title' => 'Jadwal Baru', 'opens_at' => $opensAt->toDateTimeString(), 'closes_at' => $closesAt->toDateTimeString()])
            ->call('save')->assertHasNoFormErrors()->assertSee('Status publik: Dijadwalkan');

        $record->refresh();
        $this->assertTrue($record->opens_at->equalTo($opensAt));
        $this->assertTrue($record->closes_at->equalTo($closesAt));
        $this->assertDatabaseCount('registration_forms', 1);
        $this->get('/pendaftaran')->assertOk()->assertSee('Pendaftaran Segera Dibuka');
        $page->fillForm(['is_active' => false])->call('save')->assertHasNoFormErrors()->assertSee('Status publik: Ditutup');
        $this->assertFalse($record->fresh()->is_active);
        $this->get('/pendaftaran')->assertOk()->assertSee('Pendaftaran Telah Ditutup');
        Http::assertNothingSent();
    }

    public function test_registration_uses_site_branding_instead_of_a_legacy_cover(): void
    {
        Storage::fake('public');
        $this->actingAs(User::factory()->create());
        $oldCover = 'forms/previous-cover.png';
        Storage::disk('public')->put($oldCover, 'Previous upload');
        $registration = RegistrationForm::factory()->create(['cover_image' => $oldCover, 'is_active' => false]);

        Livewire::test(RegistrationPage::class)
            ->assertDontSee('Gambar Sampul (Opsional)')
            ->fillForm(['title' => 'Pendaftaran Cepu'])
            ->call('save')->assertHasNoFormErrors();

        $this->assertSame($oldCover, $registration->refresh()->getRawOriginal('cover_image'));
        Storage::disk('public')->assertExists($oldCover);
        $this->get('/pendaftaran')->assertOk()->assertSee('Pendaftaran Cepu')
            ->assertSeeHtml('<meta property="og:image" content="'.url('/storage/branding/logo-ansor.svg').'">')
            ->assertDontSee($oldCover);
    }

    public function test_a_stale_admin_tab_cannot_reopen_registration(): void
    {
        $this->actingAs(User::factory()->create());
        $form = RegistrationForm::factory()->create(['is_active' => true]);
        $staleTab = Livewire::test(RegistrationPage::class);

        Livewire::test(RegistrationPage::class)->fillForm(['is_active' => false])
            ->call('save')->assertHasNoFormErrors();

        $staleTab->fillForm(['title' => 'Judul dari tab lama'])
            ->call('save')->assertHasFormErrors(['form_url']);

        $this->assertFalse($form->refresh()->is_active);
    }

    public function test_admin_can_replace_the_form_link_for_a_previously_managed_campaign(): void
    {
        Http::preventStrayRequests();
        $this->actingAs(User::factory()->create());
        $form = RegistrationForm::factory()->create();
        $form->forceFill(['google_form_id' => 'LegacyEditor', 'google_accepting_responses' => false])->saveQuietly();
        $replacement = 'https://docs.google.com/forms/d/e/Replacement/viewform';

        Livewire::test(RegistrationPage::class)
            ->assertDontSee('ID editor Google Forms')
            ->assertActionDoesNotExist('sync_google')
            ->assertActionDoesNotExist('recover_google')
            ->fillForm(['form_url' => $replacement])
            ->call('save')->assertHasNoFormErrors();

        $this->assertSame($replacement, $form->refresh()->form_url);
        $this->assertTrue($form->is_active);
        Http::assertNothingSent();
    }

    public function test_rejects_a_registration_schedule_that_ends_before_it_begins(): void
    {
        $this->actingAs(User::factory()->create());
        $form = RegistrationForm::factory()->create();
        $originalClose = $form->closes_at;

        Livewire::test(RegistrationPage::class)
            ->fillForm(['opens_at' => now()->addDays(2)->toDateTimeString(), 'closes_at' => now()->addDay()->toDateTimeString()])
            ->call('save')
            ->assertHasFormErrors(['closes_at'])
            ->assertSee('Tanggal tutup pendaftaran harus sama dengan atau setelah tanggal buka.');

        $this->assertTrue($form->fresh()->closes_at->equalTo($originalClose));
    }

    #[DataProvider('invalidRegistrationValues')]
    public function test_rejects_invalid_registration_configuration_without_saving_it(string $field, string $value): void
    {
        Http::preventStrayRequests();
        $this->actingAs(User::factory()->create());

        Livewire::test(RegistrationPage::class)->fillForm([
            'title' => 'Pendaftaran Cepu', 'form_url' => 'https://docs.google.com/forms/d/e/AdminConfiguration/viewform', $field => $value,
        ])->call('save')->assertHasFormErrors([$field]);

        $this->assertDatabaseCount('registration_forms', 0);
        Http::assertNothingSent();
    }

    public function test_resolves_a_short_form_link_when_saving_registration(): void
    {
        Http::preventStrayRequests();
        $this->actingAs(User::factory()->create());
        $shortUrl = 'https://forms.gle/AdminConfiguration';
        $resolvedUrl = 'https://docs.google.com/forms/d/e/ResolvedAdminConfiguration/viewform';
        Http::fake([$shortUrl => Http::response('', 302, ['Location' => $resolvedUrl])]);

        Livewire::test(RegistrationPage::class)->fillForm(['title' => 'Pendaftaran Cepu', 'form_url' => $shortUrl, 'is_active' => false])
            ->call('save')->assertHasNoFormErrors();

        $this->assertSame($resolvedUrl, RegistrationForm::query()->sole()->form_url);
        Http::assertSent(fn ($request): bool => $request->url() === $shortUrl);
    }

    public function test_saves_site_identity_contact_social_links_and_map_for_public_pages(): void
    {
        $this->actingAs(User::factory()->create());
        Setting::setValue('footer_copyright', 'Hak cipta Ansor Cepu');
        $state = [
            'site_name' => 'Ansor Cepu', 'site_full_name' => 'Gerakan Pemuda Ansor Cepu',
            'site_tagline' => 'Berkhidmat untuk masyarakat Cepu',
            'contact_phone_1' => '081234567890', 'contact_phone_2' => '0296123456', 'contact_email' => 'sekretariat@example.test',
            'social_instagram_handle' => 'ansor_cepu', 'social_instagram_url' => 'https://www.instagram.com/ansor_cepu',
            'map_embed_url' => '<iframe src="https://www.google.com/maps/embed?pb=cepu"></iframe>',
        ];

        Livewire::test(SettingsPage::class)->assertDontSee('Teks Hak Cipta')
            ->fillForm($state)->call('save')->assertHasNoFormErrors()->assertNotified();

        $this->assertSame('https://www.google.com/maps/embed?pb=cepu', setting('map_embed_url'));
        $this->get('/')->assertOk()->assertSee('Ansor Cepu')->assertSee('Berkhidmat untuk masyarakat Cepu')
            ->assertSee('Hak cipta Ansor Cepu');
        $this->get('/hubungi-kami')->assertOk()->assertSee('sekretariat@example.test')
            ->assertSee('081234567890')->assertSee('https://www.instagram.com/ansor_cepu')->assertSee('https://www.google.com/maps/embed?pb=cepu');
    }

    public function test_rejects_an_unapproved_map_without_changing_existing_site_settings(): void
    {
        $this->actingAs(User::factory()->create());
        Setting::setValue('site_name', 'Nama Asli');

        Livewire::test(SettingsPage::class)->fillForm(['site_name' => 'Nama Ditolak', 'map_embed_url' => 'https://example.test/maps'])
            ->call('save')->assertHasFormErrors(['map_embed_url']);

        $this->assertSame('Nama Asli', setting('site_name'));
        $this->assertDatabaseMissing('settings', ['key' => 'map_embed_url']);
    }

    /** @return array<string, array{string, string}> */
    public static function invalidRegistrationValues(): array
    {
        return [
            'missing title' => ['title', ''],
            'missing form URL' => ['form_url', ''],
            'unapproved host' => ['form_url', 'https://example.test/forms/example'],
            'non-form Google URL' => ['form_url', 'https://docs.google.com/spreadsheets/d/example/edit'],
            'invalid responses URL' => ['responses_url', 'not-a-url'],
        ];
    }
}
