<?php

declare(strict_types=1);

namespace App\Filament\Pages;

use App\Enums\RegistrationStatus;
use App\Filament\Forms\Components\BasicWritingEditor;
use App\Models\RegistrationForm;
use App\Services\GoogleFormUrlNormalizer;
use BackedEnum;
use Closure;
use Filament\Actions\Action;
use Filament\Forms\Components\DateTimePicker;
use Filament\Forms\Components\Textarea;
use Filament\Forms\Components\TextInput;
use Filament\Forms\Components\Toggle;
use Filament\Notifications\Notification;
use Filament\Pages\Page;
use Filament\Schemas\Components\EmbeddedSchema;
use Filament\Schemas\Components\Form;
use Filament\Schemas\Components\Section;
use Filament\Schemas\Components\Utilities\Get;
use Filament\Schemas\Schema;
use Filament\Support\Icons\Heroicon;
use Illuminate\Contracts\Cache\LockTimeoutException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Livewire\Attributes\Locked;

/**
 * @property-read Schema $form
 */
class RegistrationPage extends Page
{
    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedClipboardDocumentList;

    protected static ?string $navigationLabel = 'Pendaftaran';

    protected static ?string $title = 'Formulir Pendaftaran';

    protected static ?string $slug = 'pendaftaran';

    protected static ?int $navigationSort = 7;

    /**
     * @var array<string, mixed> | null
     */
    public ?array $data = [];

    #[Locked]
    public ?string $configurationVersion = null;

    private ?RegistrationForm $registrationForm = null;

    public function mount(): void
    {
        $record = $this->getRegistrationForm();
        $this->configurationVersion = $this->versionOf($record);

        if ($record) {
            $this->form->fill([
                'title' => $record->title,
                'description' => $record->description,
                'form_url' => $record->form_url,
                'responses_url' => $record->responses_url,
                'opens_at' => $record->opens_at?->toDateTimeString(),
                'closes_at' => $record->closes_at?->toDateTimeString(),
                'is_active' => $record->is_active,
            ]);
        } else {
            $this->form->fill([
                'title' => 'Pendaftaran Kader GP Ansor',
                'is_active' => true,
            ]);
        }
    }

    protected function getRegistrationForm(): ?RegistrationForm
    {
        return $this->registrationForm ??= RegistrationForm::query()->ordered()->first();
    }

    protected function getHeaderActions(): array
    {
        return [
            Action::make('open_responses')
                ->label('Lihat Tanggapan (Google Sheets)')
                ->icon(Heroicon::OutlinedTableCells)
                ->color('gray')
                ->url(fn (): ?string => $this->getRegistrationForm()?->responses_url, shouldOpenInNewTab: true)
                ->visible(fn (): bool => filled($this->getRegistrationForm()?->responses_url)),

            Action::make('view_public')
                ->label('Lihat Halaman Publik')
                ->icon(Heroicon::OutlinedArrowTopRightOnSquare)
                ->color('primary')
                ->outlined()
                ->url(fn (): string => route('pendaftaran.index'), shouldOpenInNewTab: true),

            Action::make('save')
                ->label('Simpan Formulir Pendaftaran')
                ->submit('save')
                ->formId('form'),
        ];
    }

    public function form(Schema $schema): Schema
    {
        return $schema
            ->statePath('data')
            ->components([
                Section::make('Konfigurasi Formulir Pendaftaran')
                    ->schema([
                        TextInput::make('title')
                            ->label('Judul Pendaftaran')
                            ->placeholder('Contoh: Pendaftaran Kader GP Ansor')
                            ->required()
                            ->maxLength(255),

                        Toggle::make('is_active')
                            ->label('Aktifkan Pendaftaran')
                            ->default(true)
                            ->inline(false)
                            ->helperText(function (): string {
                                $status = $this->getRegistrationForm()?->status() ?? RegistrationStatus::Closed;

                                return 'Status publik: '.($status === RegistrationStatus::Upcoming ? 'Dijadwalkan' : $status->label());
                            }),

                        DateTimePicker::make('opens_at')
                            ->label('Tanggal Mulai Dibuka (Opsional)'),

                        DateTimePicker::make('closes_at')
                            ->label('Tanggal Ditutup (Opsional)')
                            ->rule('after_or_equal:data.opens_at', fn (Get $get): bool => filled($get('opens_at')))
                            ->validationMessages([
                                'after_or_equal' => 'Tanggal tutup pendaftaran harus sama dengan atau setelah tanggal buka.',
                            ]),

                        BasicWritingEditor::make('description')
                            ->label('Deskripsi & Ketentuan Pendaftaran')
                            ->columnSpanFull(),
                    ])
                    ->columns(['default' => 1, 'xl' => 2])
                    ->columnSpanFull(),

                Section::make('Google Forms')
                    ->description('Atur penerimaan jawaban untuk tautan langsung di Google Forms.')
                    ->schema([
                        Textarea::make('form_url')
                            ->label('Tautan atau kode sematan Google Forms')
                            ->required()
                            ->rows(3)
                            ->rules([
                                fn (): Closure => function (string $attribute, mixed $value, Closure $fail): void {
                                    try {
                                        app(GoogleFormUrlNormalizer::class)->normalize((string) $value);
                                    } catch (ValidationException $e) {
                                        $fail($e->validator->errors()->first() ?: 'Tautan Google Form tidak valid.');
                                    }
                                },
                            ])
                            ->columnSpanFull(),

                        TextInput::make('responses_url')
                            ->label('Tautan Google Sheets Tanggapan')
                            ->url()
                            ->placeholder('https://docs.google.com/spreadsheets/d/...'),
                    ])
                    ->columns(['default' => 1, 'xl' => 2])
                    ->columnSpanFull(),
            ]);
    }

    public function content(Schema $schema): Schema
    {
        return $schema
            ->components([
                Form::make([EmbeddedSchema::make('form')])
                    ->id('form')
                    ->livewireSubmitHandler('save'),
            ]);
    }

    public function save(): void
    {
        try {
            Cache::lock('registration:configuration', 60)
                ->block(3, fn () => $this->saveRegistration());
        } catch (LockTimeoutException) {
            throw ValidationException::withMessages(['data.form_url' => 'Formulir pendaftaran sedang disimpan. Coba lagi sesaat.']);
        }

        $this->mount();

        Notification::make()
            ->title('Formulir pendaftaran berhasil disimpan.')
            ->success()
            ->send();
    }

    private function saveRegistration(): void
    {
        $record = RegistrationForm::query()->ordered()->first();
        if ($this->configurationVersion !== $this->versionOf($record)) {
            throw ValidationException::withMessages(['data.form_url' => 'Konfigurasi pendaftaran telah diubah. Muat ulang halaman sebelum menyimpan kembali.']);
        }

        $record ??= new RegistrationForm;
        $state = $this->form->getState();

        $record->fill([
            'title' => $state['title'],
            'description' => $state['description'] ?? null,
            'form_url' => $state['form_url'],
            'responses_url' => $state['responses_url'] ?? null,
            'opens_at' => $state['opens_at'] ?? null,
            'closes_at' => $state['closes_at'] ?? null,
            'is_active' => (bool) ($state['is_active'] ?? true),
            'sort_order' => 1,
        ]);
        DB::transaction(function () use ($record): void {
            $record->save();
            RegistrationForm::query()->whereKeyNot($record->id)->eachById(function (RegistrationForm $redundantForm): void {
                $redundantForm->delete();
            });
        });

        $this->registrationForm = $record;
    }

    private function versionOf(?RegistrationForm $record): ?string
    {
        return $record === null ? null : hash('sha256', json_encode([
            $record->getKey(),
            $record->only($record->getFillable()),
        ], JSON_THROW_ON_ERROR));
    }
}
