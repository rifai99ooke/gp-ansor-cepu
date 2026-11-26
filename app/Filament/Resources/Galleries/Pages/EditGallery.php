<?php

declare(strict_types=1);

namespace App\Filament\Resources\Galleries\Pages;

use App\Filament\Pages\EditAdminRecord;
use App\Filament\Resources\Galleries\GalleryResource;
use Filament\Actions\DeleteAction;

class EditGallery extends EditAdminRecord
{
    protected static string $resource = GalleryResource::class;

    protected function getHeaderActions(): array
    {
        return [
            ...parent::getHeaderActions(),
            DeleteAction::make(),
        ];
    }
}
