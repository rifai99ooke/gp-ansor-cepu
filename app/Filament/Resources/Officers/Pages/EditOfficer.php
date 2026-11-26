<?php

declare(strict_types=1);

namespace App\Filament\Resources\Officers\Pages;

use App\Filament\Pages\EditAdminRecord;
use App\Filament\Resources\Officers\OfficerResource;
use Filament\Actions\DeleteAction;

class EditOfficer extends EditAdminRecord
{
    protected static string $resource = OfficerResource::class;

    protected function getHeaderActions(): array
    {
        return [
            ...parent::getHeaderActions(),
            DeleteAction::make(),
        ];
    }
}
