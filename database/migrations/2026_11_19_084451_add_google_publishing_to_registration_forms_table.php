<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::table('registration_forms', function (Blueprint $table): void {
            $table->string('google_form_id')->nullable();
            $table->boolean('google_accepting_responses')->nullable();
            $table->timestamp('google_synced_at')->nullable();
            $table->string('google_sync_error')->nullable();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('registration_forms', function (Blueprint $table): void {
            $table->dropColumn(['google_form_id', 'google_accepting_responses', 'google_synced_at', 'google_sync_error']);
        });
    }
};
