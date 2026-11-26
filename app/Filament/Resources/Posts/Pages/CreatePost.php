<?php

declare(strict_types=1);

namespace App\Filament\Resources\Posts\Pages;

use App\Filament\Pages\CreateAdminRecord;
use App\Filament\Resources\Posts\PostResource;

class CreatePost extends CreateAdminRecord
{
    protected static string $resource = PostResource::class;
}
