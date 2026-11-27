<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Page;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class StaticPageTest extends TestCase
{
    use RefreshDatabase;

    public function test_visi_misi_page_renders_content(): void
    {
        Page::factory()->create([
            'slug' => 'visi-misi',
            'title' => 'Visi & Misi',
            'content' => '<p>Mewujudkan generasi muda.</p>',
        ]);

        $this->get('/profil/visi-misi')
            ->assertStatus(200)
            ->assertSee('Visi')
            ->assertSee('Mewujudkan generasi muda.');
    }

    public function test_unconfigured_vision_and_mission_page_shows_an_empty_state(): void
    {
        $this->get(route('profil.visi-misi'))->assertOk()->assertSee('Visi dan misi belum tersedia.');
        $this->assertDatabaseMissing('pages', ['slug' => 'visi-misi']);
    }

    public function test_retired_pages_are_not_served_or_listed_in_the_sitemap(): void
    {
        Page::factory()->create(['slug' => 'program']);
        Page::factory()->create(['slug' => 'dokumen']);

        $this->get('/program')->assertNotFound();
        $this->get('/dokumen')->assertNotFound();
        $this->get(route('sitemap'))
            ->assertOk()
            ->assertDontSeeHtml('<loc>'.url('/program').'</loc>')
            ->assertDontSeeHtml('<loc>'.url('/dokumen').'</loc>');
    }

    public function test_contact_page_renders_successfully(): void
    {
        $this->get('/hubungi-kami')
            ->assertStatus(200);
    }
}
