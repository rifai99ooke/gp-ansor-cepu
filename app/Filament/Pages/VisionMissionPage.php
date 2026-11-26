<?php

declare(strict_types=1);

namespace App\Filament\Pages;

use App\Filament\Forms\Components\BasicWritingEditor;
use App\Models\Page;
use BackedEnum;
use Filament\Actions\Action;
use Filament\Forms\Components\TextInput;
use Filament\Notifications\Notification;
use Filament\Pages\Page as FilamentPage;
use Filament\Schemas\Components\Section;
use Filament\Schemas\Schema;
use Filament\Support\Icons\Heroicon;

/**
 * @property-read Schema $form
 */
class VisionMissionPage extends FilamentPage
{
    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedFlag;

    protected static ?string $title = Page::VISION_MISSION_TITLE;

    protected static ?string $slug = Page::VISION_MISSION_SLUG;

    protected static ?int $navigationSort = 4;

    protected string $view = 'filament.pages.vision-mission-page';

    /** @var array<string, mixed>|null */
    public ?array $data = [];

    public function mount(): void
    {
        $this->form->fill(Page::findOrNewVisionMission()->only(['title', 'subtitle', 'content']));
    }

    protected function getHeaderActions(): array
    {
        return [
            Action::make('view_public')
                ->label('Lihat Halaman Publik')
                ->icon(Heroicon::OutlinedArrowTopRightOnSquare)
                ->outlined()
                ->url(fn (): string => route('profil.visi-misi'), shouldOpenInNewTab: true),

            Action::make('save')
                ->label('Simpan')
                ->submit('save')
                ->formId('form'),
        ];
    }

    public function form(Schema $schema): Schema
    {
        return $schema
            ->statePath('data')
            ->components([
                Section::make('Konten Halaman')
                    ->schema([
                        TextInput::make('title')
                            ->label('Judul Halaman')
                            ->required()
                            ->maxLength(255),

                        TextInput::make('subtitle')
                            ->label('Subjudul')
                            ->maxLength(255),

                        BasicWritingEditor::make('content')
                            ->label('Isi Visi & Misi')
                            ->helperText('Gunakan judul bagian untuk memisahkan Visi dan Misi.')
                            ->rule('string')
                            ->columnSpanFull(),
                    ])
                    ->columns(['default' => 1, 'xl' => 2])
                    ->columnSpanFull(),
            ]);
    }

    public function save(): void
    {
        $state = $this->form->getState();

        $page = Page::query()->updateOrCreate(
            ['slug' => Page::VISION_MISSION_SLUG],
            [
                'title' => $state['title'],
                'subtitle' => $state['subtitle'] ?? null,
                'content' => $state['content'] ?? '',
            ],
        );

        $this->form->fill($page->only(['title', 'subtitle', 'content']));

        Notification::make()->title('Visi dan misi berhasil disimpan.')->success()->send();
    }
}
