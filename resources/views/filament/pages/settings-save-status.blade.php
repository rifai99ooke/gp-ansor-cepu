<p
    class="gp-settings-save-status"
    role="status"
    aria-live="polite"
    x-data="{
        get hasChanges() {
            return JSON.stringify($wire.data) !== JSON.stringify($wire.savedData);
        }
    }"
    :data-changed="hasChanges"
    x-text="hasChanges ? 'Ada perubahan belum disimpan.' : 'Semua perubahan tersimpan.'"
></p>
