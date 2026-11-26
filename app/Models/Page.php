<?php

declare(strict_types=1);

namespace App\Models;

use App\Services\HtmlSanitizerService;
use Database\Factories\PageFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class Page extends Model
{
    /** @use HasFactory<PageFactory> */
    use HasFactory, HasUniqueSlug;

    public const string VISION_MISSION_SLUG = 'visi-misi';

    public const string VISION_MISSION_TITLE = 'Visi & Misi';

    protected $fillable = [
        'slug',
        'title',
        'subtitle',
        'content',
    ];

    protected static function booted(): void
    {
        static::saving(function (Page $page): void {
            $page->ensureUniqueSlug('title');

            if ($page->isDirty('content') || ! $page->exists) {
                $page->content = app(HtmlSanitizerService::class)->sanitize($page->content);
            }
        });
    }

    public static function findOrNewVisionMission(): self
    {
        return static::query()->firstOrNew(
            ['slug' => self::VISION_MISSION_SLUG],
            ['title' => self::VISION_MISSION_TITLE, 'content' => ''],
        );
    }
}
