<?php

declare(strict_types=1);

namespace App\Filament\Pages;

use App\Models\Setting;
use BackedEnum;
use Filament\Actions\Action;
use Filament\Forms\Components\FileUpload;
use Filament\Forms\Components\Textarea;
use Filament\Forms\Components\TextInput;
use Filament\Notifications\Notification;
use Filament\Pages\Page;
use Filament\Schemas\Components\Group;
use Filament\Schemas\Components\Section;
use Filament\Schemas\Components\Tabs;
use Filament\Schemas\Components\Tabs\Tab;
use Filament\Schemas\Components\Text;
use Filament\Schemas\Schema;
use Filament\Support\Enums\FontWeight;
use Filament\Support\Icons\Heroicon;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Livewire\Attributes\Locked;

/**
 * @property-read Schema $form
 */
class SettingsPage extends Page
{
    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedCog6Tooth;

    protected static ?string $navigationLabel = 'Pengaturan';

    protected static ?string $title = 'Pengaturan Situs';

    protected static ?string $slug = 'pengaturan';

    protected static ?int $navigationSort = 9;

    protected string $view = 'filament.pages.settings-page';

    /**
     * @var array<string, mixed> | null
     */
    public ?array $data = [];

    /**
     * @var array<string, mixed>
     */
    #[Locked]
    public array $savedData = [];

    /** @var array<string, ?string> */
    #[Locked]
    public array $savedValues = [];

    public function mount(): void
    {
        $this->savedValues = Setting::allCached();
        $this->form->fill($this->savedValues);
        $this->savedData = $this->data;
    }

    protected function getHeaderActions(): array
    {
        return [
            Action::make('save')
                ->label('Simpan Pengaturan')
                ->submit('save')
                ->formId('form'),
        ];
    }

    public function form(Schema $schema): Schema
    {
        return $schema
            ->statePath('data')
            ->components([
                Tabs::make('Pengaturan')
                    ->tabs([
                        Tab::make('Umum')
                            ->schema([
                                Section::make('Identitas')
                                    ->contained(false)
                                    ->schema([
                                        TextInput::make('site_name')
                                            ->label('Nama Singkat Situs')
                                            ->required()
                                            ->maxLength(100),

                                        TextInput::make('site_full_name')
                                            ->label('Nama Lengkap Organisasi')
                                            ->required()
                                            ->maxLength(150),

                                        Textarea::make('site_tagline')
                                            ->label('Deskripsi Singkat Organisasi')
                                            ->rows(2)
                                            ->maxLength(300),
                                    ]),

                                Section::make('Logo & Ikon')
                                    ->contained(false)
                                    ->schema([
                                        FileUpload::make('site_logo')
                                            ->label('Logo Organisasi')
                                            ->disk('public')
                                            ->directory('branding')
                                            ->acceptedFileTypes(['image/png', 'image/webp', 'image/jpeg'])
                                            ->maxSize(4096)
                                            ->imagePreviewHeight('160')
                                            ->extraAttributes(['class' => 'gp-settings-logo-upload'])
                                            ->helperText('Format PNG, WebP, atau JPG (maks. 4 MB).'),
                                    ]),
                            ])
                            ->columns(['default' => 1, 'xl' => 2]),

                        Tab::make('Kontak')
                            ->schema([
                                Textarea::make('contact_address')
                                    ->label('Alamat Sekretariat')
                                    ->rows(2)
                                    ->required()
                                    ->columnSpan(['xl' => 3]),

                                Textarea::make('map_embed_url')
                                    ->label('Peta Lokasi Google Maps')
                                    ->rows(2)
                                    ->helperText('Masukkan tautan URL sematan https:// dari Google Maps atau kode <iframe>.')
                                    ->rules([
                                        fn (): \Closure => function (string $attribute, mixed $value, \Closure $fail): void {
                                            $raw = trim((string) $value);
                                            if ($raw === '') {
                                                return;
                                            }
                                            if (! Setting::isAllowedMapEmbedUrl($raw)) {
                                                $fail('URL sematan peta harus menggunakan tautan HTTPS resmi dari Google Maps (/maps...).');
                                            }
                                        },
                                    ])
                                    ->columnSpan(['xl' => 3]),

                                TextInput::make('address_locality')
                                    ->label('Kota / Kabupaten')
                                    ->required()
                                    ->maxLength(100)
                                    ->columnSpan(['xl' => 2]),

                                TextInput::make('address_region')
                                    ->label('Provinsi')
                                    ->required()
                                    ->maxLength(100)
                                    ->columnSpan(['xl' => 2]),

                                TextInput::make('address_postal_code')
                                    ->label('Kode Pos')
                                    ->required()
                                    ->inputMode('numeric')
                                    ->rules(['regex:/^[0-9]{5}$/'])
                                    ->validationMessages([
                                        'required' => 'Kode pos wajib diisi.',
                                        'regex' => 'Kode pos harus terdiri dari 5 digit angka.',
                                    ])
                                    ->columnSpan(['xl' => 2]),

                                TextInput::make('contact_phone_1')
                                    ->label('Nomor Telepon 1')
                                    ->maxLength(50)
                                    ->columnSpan(['xl' => 2]),

                                TextInput::make('contact_phone_2')
                                    ->label('Nomor Telepon 2')
                                    ->maxLength(50)
                                    ->columnSpan(['xl' => 2]),

                                TextInput::make('contact_email')
                                    ->label('Alamat Email Resmi')
                                    ->email()
                                    ->maxLength(150)
                                    ->columnSpan(['xl' => 2]),
                            ])
                            ->columns(['default' => 1, 'xl' => 6]),

                        Tab::make('Media Sosial')
                            ->schema([
                                $this->socialProfileFields('tiktok', 'TikTok'),
                                $this->socialProfileFields('facebook', 'Facebook'),
                                $this->socialProfileFields('instagram', 'Instagram'),
                                $this->socialProfileFields('youtube', 'YouTube'),
                            ]),
                    ])
                    ->columnSpanFull(),
            ]);
    }

    private function socialProfileFields(string $platformKey, string $platformName): Group
    {
        $handleKey = "social_{$platformKey}_handle";
        $urlKey = "social_{$platformKey}_url";
        $defaults = Setting::defaults();

        return Group::make([
            Text::make($platformName)
                ->weight(FontWeight::SemiBold)
                ->extraAttributes(['aria-hidden' => 'true']),

            TextInput::make($handleKey)
                ->label('Nama akun')
                ->placeholder($defaults[$handleKey])
                ->extraInputAttributes(['aria-label' => "Nama akun {$platformName}"])
                ->maxLength(100)
                ->columnSpan(['xl' => 2]),

            TextInput::make($urlKey)
                ->label('Tautan profil')
                ->placeholder($defaults[$urlKey])
                ->extraInputAttributes(['aria-label' => "Tautan profil {$platformName}"])
                ->url()
                ->maxLength(255)
                ->columnSpan(['xl' => 3]),
        ])
            ->extraAttributes(['role' => 'group', 'aria-label' => $platformName])
            ->dense()
            ->columns(['default' => 1, 'xl' => 6]);
    }

    public function save(): void
    {
        $changed = array_keys(Arr::where($this->savedData, fn (mixed $value, string $key): bool => ($this->data[$key] ?? null) !== $value));

        DB::transaction(function () use ($changed): void {
            $current = Setting::query()->whereIn('key', $changed)->lockForUpdate()->pluck('value', 'key')->all();
            $current += Setting::defaults();
            $conflicts = [];
            foreach ($changed as $key) {
                if (($current[$key] ?? null) !== ($this->savedValues[$key] ?? null)) {
                    $conflicts["data.{$key}"] = 'Pengaturan ini telah diubah di sesi lain. Muat ulang halaman sebelum mengeditnya kembali.';
                }
            }
            if ($conflicts !== []) {
                throw ValidationException::withMessages($conflicts);
            }

            $state = Arr::only($this->form->getState(), $changed);
            if (isset($state['map_embed_url'])) {
                $state['map_embed_url'] = Setting::normalizeMapEmbedUrl($state['map_embed_url']);
            }

            foreach ($state as $key => $value) {
                Setting::setValue($key, $value);
            }
        }, attempts: 3);

        $this->mount();

        Notification::make()
            ->title('Pengaturan situs berhasil disimpan.')
            ->success()
            ->send();

        if (in_array('site_logo', $changed, true)) {
            $this->redirect(static::getUrl());
        }
    }
}
