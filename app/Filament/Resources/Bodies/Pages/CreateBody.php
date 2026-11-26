<?php

declare(strict_types=1);

namespace App\Filament\Resources\Bodies\Pages;

use App\Filament\Pages\CreateAdminRecord;
use App\Filament\Resources\Bodies\BodyResource;

class CreateBody extends CreateAdminRecord
{
    protected static string $resource = BodyResource::class;
}
