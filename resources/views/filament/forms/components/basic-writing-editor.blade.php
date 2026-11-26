@use('Filament\Support\Icons\Heroicon')

@php
    $tools = [
        ['Tebal', 'bold', null, Heroicon::OutlinedBold],
        ['Miring', 'italic', null, Heroicon::OutlinedItalic],
        ['Garis bawah', 'underline', null, Heroicon::OutlinedUnderline],
        ['Coret', 'strikeThrough', null, Heroicon::OutlinedStrikethrough],
        ['Paragraf', 'formatBlock', 'p', 'M20 4H9a4.5 4.5 0 0 0 0 9h3m0-9v16m5-16v16'],
        ['Judul', 'formatBlock', 'h2', Heroicon::OutlinedH2],
        ['Subjudul', 'formatBlock', 'h3', Heroicon::OutlinedH3],
        ['Rata kiri', 'justifyLeft', null, 'M4 6h16M4 10h11M4 14h16M4 18h11'],
        ['Rata tengah', 'justifyCenter', null, 'M4 6h16M7 10h10M4 14h16M7 18h10'],
        ['Rata kanan', 'justifyRight', null, 'M4 6h16M9 10h11M4 14h16M9 18h11'],
        ['Kutipan', 'formatBlock', 'blockquote', 'M4 12h6v6H4v-6a5 5 0 0 1 5-5m5 5h6v6h-6v-6a5 5 0 0 1 5-5'],
        ['Daftar poin', 'insertUnorderedList', null, Heroicon::OutlinedListBullet],
        ['Daftar nomor', 'insertOrderedList', null, Heroicon::OutlinedNumberedList],
    ];
@endphp

<x-dynamic-component
    :component="$getFieldWrapperView()"
    :field="$field"
>
    <div
        data-basic-writing-editor
        x-data="{
            state: $wire.$entangle(@js($getStatePath())),
            selection: null,
            rememberSelection() {
                const selection = window.getSelection();
                if (!selection?.rangeCount) return;
                const range = selection.getRangeAt(0);
                if (this.$refs.content.contains(range.commonAncestorContainer)) this.selection = range.cloneRange();
            },
            syncContent() {
                const content = this.$refs.content;
                this.state = content.textContent.trim() ? content.innerHTML : null;
                this.rememberSelection();
            },
            applyFormat(command, value) {
                const content = this.$refs.content;
                content.focus();
                if (this.selection && content.contains(this.selection.commonAncestorContainer)) {
                    const selection = window.getSelection();
                    selection.removeAllRanges();
                    selection.addRange(this.selection);
                }
                document.execCommand('styleWithCSS', false, command.startsWith('justify'));
                document.execCommand(command, false, value);
                this.syncContent();
            },
            pasteText(event) {
                const text = event.clipboardData?.getData('text/plain');
                if (text) document.execCommand('insertText', false, text);
                this.syncContent();
            },
        }"
        {{ $getExtraAttributeBag()->class(['gp-writing-editor']) }}
    >
        @unless ($isDisabled())
            <div class="gp-writing-editor-tools" role="group" aria-label="Format tulisan">
                @foreach ($tools as [$label, $command, $value, $icon])
                    <button
                        type="button"
                        aria-label="{{ $label }}"
                        title="{{ $label }}"
                        x-on:mousedown.prevent
                        x-on:click="applyFormat(@js($command), @js($value))"
                    >
                        @if ($icon instanceof Heroicon)
                            <x-filament::icon :icon="$icon" aria-hidden="true" />
                        @else
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                <path d="{{ $icon }}" />
                            </svg>
                        @endif
                    </button>
                @endforeach
            </div>
        @endunless

        <div
            wire:ignore
            id="{{ $getId() }}"
            class="gp-writing-editor-content"
            x-ref="content"
            role="textbox"
            aria-label="{{ $getLabel() }}"
            aria-multiline="true"
            @if ($isRequired()) aria-required="true" @endif
            @if ($isDisabled()) aria-readonly="true" @endif
            {{ new \Illuminate\View\ComponentAttributeBag($getAccessibilityAttributes()) }}
            contenteditable="{{ $isDisabled() ? 'false' : 'true' }}"
            x-on:input="syncContent()"
            x-on:keyup="rememberSelection()"
            x-on:mouseup="rememberSelection()"
            x-on:blur="rememberSelection()"
            x-on:paste.prevent="pasteText($event)"
            x-on:drop.prevent
        >{!! $getSanitizedContent() !!}</div>
    </div>
</x-dynamic-component>
