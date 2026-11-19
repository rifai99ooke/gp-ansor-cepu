<?php

declare(strict_types=1);

namespace App\Filament\Pages;

use App\Models\RegistrationForm;
use App\Services\GoogleFormPublishingService;
use App\Services\GoogleFormUrlNormalizer;
use BackedEnum;
use Closure;
use Filament\Actions\Action;
use Filament\Forms\Components\DateTimePicker;
use Filament\Forms\Components\FileUpload;
use Filament\Forms\Components\RichEditor;
use Filament\Forms\Components\Textarea;
use Filament\Forms\Components\TextInput;
use Filament\Forms\Components\Toggle;
use Filament\Notifications\Notification;
use Filament\Pages\Page;
use Filament\Schemas\Components\Actions;
use Filament\Schemas\Components\EmbeddedSchema;
use Filament\Schemas\Components\Form;
use Filament\Schemas\Components\Section;
use Filament\Schemas\Components\Utilities\Get;
use Filament\Schemas\Schema;
use Filament\Support\Icons\Heroicon;
use Illuminate\Contracts\Cache\LockTimeoutException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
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
                'cover_image' => $record->cover_image,
                'description' => $record->description,
                'form_url' => $record->form_url,
                'responses_url' => $record->responses_url,
                'google_form_id' => $record->google_form_id,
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

            Action::make('sync_google')
                ->label('Sinkronkan Google Forms')
                ->color('gray')
                ->visible(fn (): bool => filled($this->getRegistrationForm()?->google_form_id))
                ->action(function (GoogleFormPublishingService $publishing): void {
                    $successful = $publishing->sync(force: true);
                    $this->getRegistrationForm()?->refresh();
                    $notification = Notification::make()->title($successful
                        ? 'Status Google Forms berhasil disinkronkan.'
                        : 'Sinkronisasi Google Forms belum berhasil.');

                    ($successful ? $notification->success() : $notification->warning())->send();
                }),

            Action::make('recover_google')
                ->label('Pulihkan konfigurasi Google')
                ->color('warning')
                ->visible(fn (): bool => $this->getRegistrationForm()?->is_active === false
                    && filled($this->getRegistrationForm()?->google_form_id))
                ->requiresConfirmation()
                ->modalDescription('Pastikan formulir lama sudah berhenti menerima jawaban langsung di Google. Tindakan ini menyimpan konfigurasi pengganti dalam keadaan nonaktif.')
                ->action(fn () => $this->persist(confirmClosure: true)),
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
                            ->label('Buka Pendaftaran (Aktif)')
                            ->default(true)
                            ->inline(false),

                        DateTimePicker::make('opens_at')
                            ->label('Tanggal Mulai Dibuka (Opsional)'),

                        DateTimePicker::make('closes_at')
                            ->label('Tanggal Ditutup (Opsional)')
                            ->rule('after_or_equal:data.opens_at', fn (Get $get): bool => filled($get('opens_at'))),

                        FileUpload::make('cover_image')
                            ->label('Gambar Sampul (Opsional)')
                            ->disk('public')
                            ->directory('forms')
                            ->image()
                            ->acceptedFileTypes(['image/jpeg', 'image/png', 'image/webp'])
                            ->maxSize(4096)
                            ->columnSpanFull(),

                        RichEditor::make('description')
                            ->label('Deskripsi & Ketentuan Pendaftaran')
                            ->columnSpanFull(),

                        Textarea::make('form_url')
                            ->label('Tautan Google Form / Kode Sematan <iframe>')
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
                            ->label('Tautan Google Sheets Tanggapan (Pintasan Admin)')
                            ->url()
                            ->placeholder('https://docs.google.com/spreadsheets/d/...')
                            ->columnSpanFull(),

                        TextInput::make('google_form_id')
                            ->label('ID editor Google Form (opsional)')
                            ->maxLength(255)
                            ->regex('/\A[A-Za-z0-9_-]+\z/')
                            ->helperText(fn (): string => $this->googleSyncStatus())
                            ->columnSpanFull(),
                    ])
                    ->columns(2)
                    ->columnSpanFull(),
            ]);
    }

    public function content(Schema $schema): Schema
    {
        return $schema
            ->components([
                Form::make([EmbeddedSchema::make('form')])
                    ->id('form')
                    ->livewireSubmitHandler('save')
                    ->footer([
                        Actions::make([
                            Action::make('save')
                                ->label('Simpan Formulir Pendaftaran')
                                ->submit('save'),
                        ]),
                    ]),
            ]);
    }

    public function save(): void
    {
        $this->persist();
    }

    private function persist(bool $confirmClosure = false): void
    {
        try {
            Cache::lock(GoogleFormPublishingService::LOCK, 60)
                ->block(3, fn () => $this->saveRegistration($confirmClosure));
        } catch (LockTimeoutException) {
            throw ValidationException::withMessages(['data.form_url' => 'Sinkronisasi Google Forms sedang berjalan. Coba simpan lagi sesaat.']);
        }

        $this->mount();

        Notification::make()
            ->title('Formulir pendaftaran berhasil disimpan.')
            ->success()
            ->send();
    }

    private function saveRegistration(bool $confirmClosure): void
    {
        $record = RegistrationForm::query()->ordered()->first();
        if ($this->configurationVersion !== $this->versionOf($record)) {
            throw ValidationException::withMessages(['data.form_url' => 'Konfigurasi pendaftaran telah diubah. Muat ulang halaman sebelum menyimpan kembali.']);
        }

        $record ??= new RegistrationForm;
        $previousEditorId = $record->google_form_id;
        $formUrl = null;
        $googleFormId = null;
        $googleChanged = false;
        if (filled($this->data['google_form_id'] ?? null) || filled($previousEditorId)) {
            $configuration = $this->form->validate()['data'];
            $googleFormId = filled($configuration['google_form_id'] ?? null) ? (string) $configuration['google_form_id'] : null;
            $formUrl = app(GoogleFormUrlNormalizer::class)->normalize($configuration['form_url'])['form_url'];
            if ($googleFormId !== null && ! GoogleFormUrlNormalizer::isAllowedEmbedUrl($formUrl)) {
                throw ValidationException::withMessages(['data.form_url' => 'Gunakan tautan peserta docs.google.com untuk sinkronisasi otomatis.']);
            }
            $googleChanged = $record->form_url !== $formUrl || $previousEditorId !== $googleFormId;
        }

        if ($confirmClosure && ! $googleChanged) {
            throw ValidationException::withMessages([
                'data.form_url' => 'Masukkan tautan peserta atau ID editor pengganti terlebih dahulu.',
            ]);
        }

        $manualClosure = $googleChanged && $this->verifyGoogleChange($record, $formUrl, $googleFormId, $confirmClosure);
        $state = $this->form->getState();

        $record->fill([
            'title' => $state['title'],
            'cover_image' => $state['cover_image'] ?? null,
            'description' => $state['description'] ?? null,
            'form_url' => $formUrl ?? $state['form_url'],
            'responses_url' => $state['responses_url'] ?? null,
            'google_form_id' => $googleFormId,
            'opens_at' => $state['opens_at'] ?? null,
            'closes_at' => $state['closes_at'] ?? null,
            'is_active' => ! $googleChanged && (bool) ($state['is_active'] ?? true),
            'sort_order' => 1,
        ]);
        DB::transaction(function () use ($record): void {
            $record->save();
            RegistrationForm::query()->whereKeyNot($record->id)->eachById(function (RegistrationForm $redundantForm): void {
                $redundantForm->delete();
            });
        });

        if ($manualClosure) {
            Log::notice('Konfigurasi Google Forms diganti setelah konfirmasi penutupan manual.', [
                'registration_id' => $record->id,
                'admin_id' => auth()->id(),
                'previous_editor_id' => $previousEditorId,
            ]);
        }

        $this->registrationForm = $record;
    }

    private function verifyGoogleChange(RegistrationForm $record, string $formUrl, ?string $googleFormId, bool $confirmClosure): bool
    {
        $publishing = app(GoogleFormPublishingService::class);
        $manualClosure = false;

        if (filled($record->google_form_id)) {
            if ($record->is_active) {
                throw ValidationException::withMessages(['data.form_url' => 'Nonaktifkan pendaftaran sebelum mengganti tautan atau ID editor.']);
            }

            $previous = $publishing->inspectConfiguration((string) $record->form_url, $record->google_form_id);
            if ($previous['accepting'] === true) {
                throw ValidationException::withMessages(['data.form_url' => 'Formulir lama masih menerima jawaban. Tutup penerimaan sebelum menggantinya.']);
            }
            if ($previous['error'] !== null) {
                if (! $confirmClosure) {
                    throw ValidationException::withMessages([
                        'data.form_url' => 'Penutupan Google belum dapat diverifikasi. Gunakan pemulihan konfigurasi setelah memastikan formulir lama sudah ditutup.',
                    ]);
                }
                $manualClosure = true;
            }
        }

        if ($googleFormId !== null) {
            $candidate = $publishing->inspectConfiguration($formUrl, $googleFormId);
            if ($candidate['error'] !== null) {
                throw ValidationException::withMessages(['data.form_url' => $candidate['error']]);
            }
        }

        return $manualClosure;
    }

    private function versionOf(?RegistrationForm $record): ?string
    {
        return $record === null ? null : hash('sha256', json_encode([
            $record->getKey(),
            $record->only($record->getFillable()),
        ], JSON_THROW_ON_ERROR));
    }

    private function googleSyncStatus(): string
    {
        $record = $this->getRegistrationForm();
        if (blank($record?->google_form_id)) {
            return 'Isi ID dari tautan editor /forms/d/[ID]/edit untuk sinkronisasi otomatis. Jika kosong, atur penerimaan jawaban langsung di Google Forms.';
        }

        if ($record->google_sync_error !== null) {
            return $record->google_sync_error;
        }

        if ($record->google_synced_at === null) {
            return 'Menunggu sinkronisasi Google Forms.';
        }

        $status = $record->google_accepting_responses ? 'menerima jawaban' : 'ditutup';

        return 'Status Google terakhir '.$status.' pada '.$record->google_synced_at->format('d/m/Y H:i').' WIB.';
    }
}
