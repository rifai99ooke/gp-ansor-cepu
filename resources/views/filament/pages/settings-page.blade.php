<x-filament-panels::page class="gp-settings-page">
    <style>
        .gp-settings-page .fi-header-actions-ctn {
            flex-direction: column;
            align-items: flex-start;
            gap: 0.375rem;
        }

        @media (min-width: 40rem) {
            .gp-settings-page .fi-header-actions-ctn {
                align-items: flex-end;
            }
        }

        .gp-settings-form .fi-section {
            background: transparent !important;
            border: 0 !important;
            border-radius: 0 !important;
            box-shadow: none !important;
            overflow: visible;
        }

        .gp-settings-form .fi-section-header {
            background: transparent !important;
            border-bottom: 0 !important;
            padding-bottom: 0.75rem;
        }

        .gp-settings-logo-upload {
            max-width: 20rem;
        }

        .gp-settings-save-status {
            color: #4b5563;
            font-size: 0.875rem;
        }

        .gp-settings-save-status[data-changed='true'] {
            color: #92400e;
            font-weight: 600;
        }
    </style>

    <form id="form" wire:submit="save" class="gp-settings-form">
        {{ $this->form }}
    </form>
</x-filament-panels::page>
