<?php

declare(strict_types=1);

namespace App\Filament\Resources\Galleries\Tables;

use App\Filament\Resources\Galleries\Pages\ListGalleries;
use App\Models\Gallery;
use Filament\Actions\Action;
use Filament\Actions\DeleteAction;
use Filament\Actions\EditAction;
use Filament\Support\Icons\Heroicon;
use Filament\Tables\Columns\ImageColumn;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Columns\ViewColumn;
use Filament\Tables\Table;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

class GalleriesTable
{
    public static function configure(Table $table): Table
    {
        return $table
            ->paginated(false)
            ->recordUrl(null)
            ->reorderable('sort_order', condition: fn (ListGalleries $livewire): bool => ! $livewire->hasTableSearch())
            ->beforeReordering(function ($livewire): void {
                $livewire->tableSort = null;
            })
            ->reorderRecordsTriggerAction(fn (Action $action): Action => $action->hidden())
            ->defaultSort(fn (Builder $query): Builder => $query->ordered())
            ->columns([
                ViewColumn::make('drag_handle')
                    ->label('')
                    ->view('filament.tables.columns.drag-handle')
                    ->visible(fn (): bool => $table->isReorderable())
                    ->disabledClick()
                    ->width('48px'),

                ImageColumn::make('image_path')
                    ->label('Foto')
                    ->disk('public')
                    ->defaultImageUrl(fn (Gallery $record): string => $record->imageUrl())
                    ->square(),

                TextColumn::make('title')
                    ->label('Judul')
                    ->searchable()
                    ->limit(50),

                TextColumn::make('event_date')
                    ->label('Tanggal')
                    ->date('j M Y'),
            ])
            ->recordActions([
                self::moveAction('moveUp', 'Naikkan', Heroicon::OutlinedArrowUp, -1),
                self::moveAction('moveDown', 'Turunkan', Heroicon::OutlinedArrowDown, 1),
                EditAction::make(),
                DeleteAction::make(),
            ]);
    }

    private static function moveAction(string $name, string $label, Heroicon $icon, int $offset): Action
    {
        return Action::make($name)
            ->label(fn (Gallery $record): string => "{$label} {$record->title}")
            ->icon($icon)
            ->iconButton()
            ->color('gray')
            ->extraAttributes(['data-gallery-move' => $name])
            ->disabled(function (Gallery $record, ListGalleries $livewire) use ($offset): bool {
                if (! $livewire->getTable()->isReorderable()) {
                    return true;
                }

                $records = $livewire->getTableRecords();
                $boundaryRecord = $offset < 0 ? $records->first() : $records->last();

                return $record->is($boundaryRecord);
            })
            ->action(function (Gallery $record, ListGalleries $livewire) use ($offset): void {
                DB::transaction(function () use ($record, $livewire, $offset): void {
                    $order = Gallery::query()->ordered()->lockForUpdate()->pluck('id')->all();
                    $currentIndex = array_search($record->getKey(), $order, true);

                    if ($currentIndex === false || ! isset($order[$currentIndex + $offset])) {
                        return;
                    }

                    $newIndex = $currentIndex + $offset;
                    [$order[$currentIndex], $order[$newIndex]] = [$order[$newIndex], $order[$currentIndex]];

                    $livewire->reorderTable($order, $record->getKey());
                }, attempts: 3);
            });
    }
}
