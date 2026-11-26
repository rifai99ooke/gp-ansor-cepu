<?php

declare(strict_types=1);

namespace App\Filament\Resources\Officers\Pages;

use App\Filament\Pages\CreateAdminRecord;
use App\Filament\Resources\Officers\OfficerResource;

class CreateOfficer extends CreateAdminRecord
{
    protected static string $resource = OfficerResource::class;
}
