<?php

declare(strict_types=1);

namespace App\Enums;

enum RegistrationSubmissionResult: string
{
    case Confirmed = 'confirmed';
    case Rejected = 'rejected';
    case Unconfirmed = 'unconfirmed';
}
