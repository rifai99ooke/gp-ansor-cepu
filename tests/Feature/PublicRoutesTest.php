<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Enums\PostStatus;
use App\Enums\PostType;
use App\Models\Body;
use App\Models\Gallery;
use App\Models\Officer;
use App\Models\Post;
use App\Models\RegistrationForm;
use App\Models\Setting;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class PublicRoutesTest extends TestCase
{
    use RefreshDatabase;

    public function test_all_public_routes_render_successfully_with_content(): void
    {
        $this->seed();
        $berita = Post::factory()->create();
        $officer = Officer::factory()->create();
        $body = Body::factory()->create();
        $form = RegistrationForm::factory()->create(['is_active' => false]);

        $routes = [
            '/',
            '/berita',
            '/berita/'.$berita->slug,
            '/profil/visi-misi',
            '/profil/struktur-organisasi',
            '/profil/struktur-organisasi/'.$officer->slug,
            '/badan-lembaga',
            '/badan-lembaga/'.$body->slug,
            '/galeri',
            '/hubungi-kami',
            '/pendaftaran',
            '/program',
            '/dokumen',
            '/sitemap.xml',
        ];

        foreach ($routes as $uri) {
            $response = $this->get($uri);
            $response->assertStatus(200, "Failed asserting that GET {$uri} returned 200.");
        }

        $this->get('/pendaftaran')
            ->assertStatus(200)
            ->assertSee($form->title);
    }

    public function test_search_and_pagination_work_on_berita_and_beranda(): void
    {
        Post::factory()->create(['title' => 'Posko Ramadhan']);
        Post::factory()->create(['title' => 'Pelatihan Banser']);
        Post::factory()->count(10)->create();

        // Search on Beranda
        $this->get('/?q=Ramadhan')
            ->assertStatus(200)
            ->assertSee('Posko Ramadhan');

        // Pagination on Beranda (6 per page)
        $this->get('/?page=2')
            ->assertStatus(200);

        // Search on Berita
        $this->get('/berita?q=Banser')
            ->assertStatus(200)
            ->assertSee('Banser');

        // Pagination on Berita (9 per page)
        $this->get('/berita?page=2')
            ->assertStatus(200);

        // Empty search state on Berita
        $this->get('/berita?q=KataKunciYangTidakAdaSamaSekali999')
            ->assertStatus(200)
            ->assertSee('Belum ada berita');

        // Pagination on Galeri (max 9 per page)
        Gallery::factory()->count(10)->create();
        $this->get('/galeri')
            ->assertStatus(200)
            ->assertSee('?page=2');
        $this->get('/galeri?page=2')
            ->assertStatus(200);
    }

    public function test_post_views_count_increments_once_per_session(): void
    {
        $post = Post::factory()->create(['views_count' => 10]);
        $modifiedAt = $post->updated_at->toAtomString();
        $this->travel(1)->minute();

        $this->get('/berita/'.$post->slug)->assertOk()->assertSee($modifiedAt, false);
        $this->assertSame(11, $post->fresh()->views_count);
        $this->assertSame($modifiedAt, $post->fresh()->updated_at->toAtomString());

        // Second visit in the same session does not increment again
        $this->get('/berita/'.$post->slug)->assertStatus(200);
        $this->assertSame(11, $post->fresh()->views_count);

        $this->app['session']->invalidate();
        $this->get('/berita/'.$post->slug)->assertOk();
        $this->assertSame(12, $post->fresh()->views_count);
        $this->get('/sitemap.xml')->assertOk()->assertSee('<lastmod>'.$modifiedAt.'</lastmod>', false);

        $post->update(['title' => 'Judul hasil penyuntingan']);
        $this->get('/sitemap.xml')->assertOk()->assertSee('<lastmod>'.now()->toAtomString().'</lastmod>', false);
    }

    public function test_pages_hide_the_headline_banner_when_no_article_is_featured(): void
    {
        $post = Post::factory()->create(['cover_image' => null]);

        foreach (['/', '/berita'] as $uri) {
            $this->get($uri)
                ->assertOk()
                ->assertSee($post->title)
                ->assertDontSee('data-hero-carousel', false);
        }
    }

    public function test_headline_banner_contains_only_published_featured_articles(): void
    {
        Post::factory()->create(['cover_image' => null]);
        Post::factory()->featured()->draft()->create(['cover_image' => null]);
        Post::factory()->featured()->create(['published_at' => now()->addDay(), 'cover_image' => null]);
        $headline = Post::factory()->featured()->create(['cover_image' => null]);

        foreach (['/', '/berita'] as $uri) {
            $this->get($uri)
                ->assertOk()
                ->assertSee('data-hero-carousel', false)
                ->assertViewHas('heroSlides', fn (Collection $slides): bool => $slides->modelKeys() === [$headline->id]);
        }
    }

    public function test_html_sanitization_and_auto_excerpt_on_post_save(): void
    {
        $post = Post::create([
            'type' => PostType::Berita,
            'title' => 'Uji Sanitasi HTML dan Excerpt Otomatis',
            'content' => '<p>Paragraf pembuka yang aman untuk diuji.</p><script>alert("xss")</script>',
            'status' => PostStatus::Published,
        ]);

        $this->assertStringNotContainsString('<script>', $post->content);
        $this->assertStringContainsString('Paragraf pembuka yang aman', (string) $post->excerpt);
    }

    public function test_scheduled_posts_are_excluded_until_published_at_is_reached(): void
    {
        $futurePost = Post::factory()->create([
            'title' => 'Berita Terjadwal Masa Depan',
            'status' => PostStatus::Published,
            'published_at' => now()->addDay(),
        ]);

        $this->assertFalse(Post::query()->published()->whereKey($futurePost->id)->exists());
        $this->get('/berita/'.$futurePost->slug)->assertNotFound();
    }

    public function test_custom_404_page_is_rendered(): void
    {
        $this->get('/halaman-tidak-ditemukan-404')
            ->assertStatus(404)
            ->assertSee('Halaman Tidak Ditemukan');
    }

    public function test_repeated_requests_with_database_cache_store_succeed(): void
    {
        config(['cache.default' => 'database']);

        Post::factory()->featured()->create();

        // First request populates cache; second request reads from serialized database cache
        $this->get('/')->assertStatus(200);
        $this->get('/')->assertStatus(200);
        $this->get('/berita')->assertStatus(200);
        $this->get('/berita')->assertStatus(200);
    }

    public function test_home_reads_warm_settings_cache_once_and_uses_saved_changes(): void
    {
        config(['cache.default' => 'database']);
        Cache::store('database')->put(Setting::CACHE_KEY, Setting::defaults(), 600);

        DB::enableQueryLog();
        try {
            $this->get('/')->assertOk();
            $reads = array_filter(DB::getQueryLog(), fn (array $query): bool => str_starts_with($query['query'], 'select')
                && str_contains((string) ($query['bindings'][0] ?? ''), Setting::CACHE_KEY));
            $this->assertCount(1, $reads);
        } finally {
            DB::disableQueryLog();
            DB::flushQueryLog();
        }

        Setting::setValue('site_name', 'Ansor Cepu Diperbarui');
        $this->get('/')->assertOk()->assertSee('Ansor Cepu Diperbarui');
    }

    public function test_models_auto_assign_sort_order_and_deduplicate_slugs(): void
    {
        $firstOfficer = Officer::create([
            'name' => 'H. Tokoh Duplikat',
            'position' => 'Ketua Bidang',
        ]);

        $secondOfficer = Officer::create([
            'name' => 'H. Tokoh Duplikat',
            'position' => 'Wakil Ketua',
        ]);

        $this->assertSame(1, $firstOfficer->fresh()->sort_order);
        $this->assertSame(2, $secondOfficer->fresh()->sort_order);
        $this->assertSame('h-tokoh-duplikat', $firstOfficer->slug);
        $this->assertSame('h-tokoh-duplikat-2', $secondOfficer->slug);
    }

    public function test_home_registration_banner_respects_open_and_close_dates(): void
    {
        $form = RegistrationForm::create([
            'title' => 'Pendaftaran Kader',
            'form_url' => 'https://docs.google.com/forms/d/e/1FAIpQLSdBannerTest/viewform',
            'opens_at' => now()->subDays(10),
            'closes_at' => now()->subDay(),
            'is_active' => true,
        ]);

        $this->get('/')
            ->assertStatus(200)
            ->assertDontSee('Bergabung Bersama Kami');

        $form->update([
            'opens_at' => now()->subDay(),
            'closes_at' => now()->addDays(5),
        ]);

        $this->get('/')
            ->assertStatus(200)
            ->assertSee('Bergabung Bersama Kami');
    }

    public function test_search_escapes_sqlite_like_wildcards(): void
    {
        Post::factory()->create([
            'title' => 'Berita Reguler Tanpa Simbol Persen',
            'excerpt' => 'Ringkasan biasa',
            'content' => '<p>Isi biasa</p>',
        ]);

        Post::factory()->create([
            'title' => 'Capaian 100% Kaderisasi Nasional',
            'excerpt' => 'Ringkasan persen',
            'content' => '<p>Isi persen</p>',
        ]);

        $results = Post::query()->search('100%')->pluck('title')->all();

        $this->assertSame(['Capaian 100% Kaderisasi Nasional'], $results);
    }
}
