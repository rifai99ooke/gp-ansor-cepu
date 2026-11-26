<?php

declare(strict_types=1);

namespace App\Filament\Resources\Galleries\Pages;

use App\Filament\Pages\CreateAdminRecord;
use App\Filament\Resources\Galleries\GalleryResource;

class CreateGallery extends CreateAdminRecord
{
    protected static string $resource = GalleryResource::class;
}
