<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('citas', function (Blueprint $t) {
            // Falso por defecto: las citas que ya existían no reciben un recordatorio de golpe al desplegar.
            $t->boolean('recordatorio_pendiente')->default(false);
        });
    }

    public function down(): void
    {
        Schema::table('citas', function (Blueprint $t) {
            $t->dropColumn('recordatorio_pendiente');
        });
    }
};
