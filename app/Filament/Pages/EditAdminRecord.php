<?php

declare(strict_types=1);

namespace App\Filament\Pages;

use Filament\Resources\Pages\EditRecord;

abstract class EditAdminRecord extends EditRecord
{
    protected function getHeaderActions(): array
    {
        return [
            $this->getSaveFormAction()->formId('form'),
            $this->getCancelFormAction(),
        ];
    }

    protected function getFormActions(): array
    {
        return [];
    }
}
