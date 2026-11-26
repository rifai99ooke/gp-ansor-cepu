<?php

declare(strict_types=1);

namespace App\Filament\Resources\Rantings\Pages;

use App\Filament\Pages\CreateAdminRecord;
use App\Filament\Resources\Rantings\RantingResource;

class CreateRanting extends CreateAdminRecord
{
    protected static string $resource = RantingResource::class;
}
