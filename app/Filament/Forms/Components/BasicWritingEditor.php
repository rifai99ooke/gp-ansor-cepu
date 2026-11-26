<?php

declare(strict_types=1);

namespace App\Filament\Forms\Components;

use App\Services\HtmlSanitizerService;
use Filament\Forms\Components\Field;

class BasicWritingEditor extends Field
{
    protected string $view = 'filament.forms.components.basic-writing-editor';

    public function getSanitizedContent(): string
    {
        $state = $this->getState();

        return is_string($state) ? app(HtmlSanitizerService::class)->sanitize($state) : '';
    }
}
