<?php

declare(strict_types=1);

namespace App\Filament\Resources\Rantings\Pages;

use App\Filament\Pages\EditAdminRecord;
use App\Filament\Resources\Rantings\RantingResource;
use Filament\Actions\DeleteAction;

class EditRanting extends EditAdminRecord
{
    protected static string $resource = RantingResource::class;

    protected function getHeaderActions(): array
    {
        return [
            ...parent::getHeaderActions(),
            DeleteAction::make(),
        ];
    }
}
