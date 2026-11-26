<?php

declare(strict_types=1);

namespace App\Filament\Resources\Users\Pages;

use App\Filament\Pages\EditAdminRecord;
use App\Filament\Resources\Users\UserResource;
use App\Models\User;
use Filament\Actions\DeleteAction;

class EditUser extends EditAdminRecord
{
    protected static string $resource = UserResource::class;

    protected function getHeaderActions(): array
    {
        return [
            ...parent::getHeaderActions(),
            DeleteAction::make()
                ->hidden(fn (User $record): bool => $record->id === auth()->id() || once(static fn (): int => User::query()->count()) <= 1),
        ];
    }
}
