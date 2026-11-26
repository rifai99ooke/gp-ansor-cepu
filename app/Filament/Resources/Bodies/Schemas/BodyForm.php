<?php

declare(strict_types=1);

namespace App\Filament\Resources\Bodies\Schemas;

use App\Filament\Forms\Components\BasicWritingEditor;
use Filament\Forms\Components\FileUpload;
use Filament\Forms\Components\TextInput;
use Filament\Schemas\Components\Section;
use Filament\Schemas\Schema;

class BodyForm
{
    public static function configure(Schema $schema): Schema
    {
        return $schema
            ->components([
                Section::make('Informasi Badan & Lembaga')
                    ->schema([
                        TextInput::make('name')
                            ->label('Nama Badan / Lembaga')
                            ->required()
                            ->maxLength(255),

                        FileUpload::make('logo')
                            ->label('Logo / Lambang')
                            ->disk('public')
                            ->directory('bodies')
                            ->acceptedFileTypes(['image/jpeg', 'image/png', 'image/webp'])
                            ->maxSize(4096)
                            ->helperText('Format PNG, WebP, atau JPG (maks. 4 MB).'),

                        BasicWritingEditor::make('description')
                            ->label('Deskripsi Lengkap')
                            ->columnSpanFull(),
                    ])
                    ->columns(['default' => 1, 'xl' => 2])
                    ->columnSpanFull(),
            ]);
    }
}
