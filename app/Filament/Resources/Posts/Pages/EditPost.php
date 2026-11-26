<?php

declare(strict_types=1);

namespace App\Filament\Resources\Posts\Pages;

use App\Filament\Pages\EditAdminRecord;
use App\Filament\Resources\Posts\PostResource;
use Filament\Actions\DeleteAction;

class EditPost extends EditAdminRecord
{
    protected static string $resource = PostResource::class;

    protected function getHeaderActions(): array
    {
        return [
            ...parent::getHeaderActions(),
            DeleteAction::make(),
        ];
    }
}
