<?php

declare(strict_types=1);

namespace App\Filament\Resources\Users\Pages;

use App\Filament\Pages\CreateAdminRecord;
use App\Filament\Resources\Users\UserResource;

class CreateUser extends CreateAdminRecord
{
    protected static string $resource = UserResource::class;
}
