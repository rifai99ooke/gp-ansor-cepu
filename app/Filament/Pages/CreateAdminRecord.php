<?php

declare(strict_types=1);

namespace App\Filament\Pages;

use Filament\Resources\Pages\CreateRecord;

abstract class CreateAdminRecord extends CreateRecord
{
    protected static bool $canCreateAnother = false;

    protected function getHeaderActions(): array
    {
        return [
            $this->getCreateFormAction()->formId('form'),
            $this->getCancelFormAction(),
        ];
    }

    protected function getFormActions(): array
    {
        return [];
    }
}
