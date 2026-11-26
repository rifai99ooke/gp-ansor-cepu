<?php

declare(strict_types=1);

namespace App\Filament\Resources\Galleries\Schemas;

use Filament\Forms\Components\DatePicker;
use Filament\Forms\Components\FileUpload;
use Filament\Forms\Components\Textarea;
use Filament\Forms\Components\TextInput;
use Filament\Schemas\Components\Group;
use Filament\Schemas\Components\Section;
use Filament\Schemas\Schema;

class GalleryForm
{
    public static function configure(Schema $schema): Schema
    {
        return $schema
            ->components([
                Section::make('Dokumentasi Galeri')
                    ->schema([
                        Group::make([
                            TextInput::make('title')
                                ->label('Judul Kegiatan / Foto')
                                ->required()
                                ->maxLength(255),

                            DatePicker::make('event_date')
                                ->label('Tanggal Kegiatan')
                                ->default(now()),
                        ]),

                        FileUpload::make('image_path')
                            ->label('Foto Dokumentasi')
                            ->disk('public')
                            ->directory('galleries')
                            ->image()
                            ->acceptedFileTypes(['image/jpeg', 'image/png', 'image/webp'])
                            ->maxSize(6144)
                            ->required()
                            ->validationMessages([
                                'required' => 'Unggah foto dokumentasi sebelum menyimpan.',
                            ])
                            ->helperText('Unggah foto dokumentasi (rasio 16:9 disarankan, maks. 6 MB).'),

                        Textarea::make('description')
                            ->label('Keterangan / Deskripsi Singkat')
                            ->rows(3)
                            ->maxLength(500)
                            ->columnSpanFull(),
                    ])
                    ->columns(['default' => 1, 'xl' => 2])
                    ->columnSpanFull(),
            ]);
    }
}
