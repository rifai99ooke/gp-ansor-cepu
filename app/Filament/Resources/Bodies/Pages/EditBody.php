<?php

declare(strict_types=1);

namespace App\Filament\Resources\Bodies\Pages;

use App\Filament\Pages\EditAdminRecord;
use App\Filament\Resources\Bodies\BodyResource;
use Filament\Actions\DeleteAction;

class EditBody extends EditAdminRecord
{
    protected static string $resource = BodyResource::class;

    protected function getHeaderActions(): array
    {
        return [
            ...parent::getHeaderActions(),
            DeleteAction::make(),
        ];
    }
}
