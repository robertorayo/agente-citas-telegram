<?php

namespace App\Dominio;

use App\Models\Cita;
use App\Models\Conversacion;
use App\Models\Evento;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Recordatorios de cita por Telegram, unas horas antes.
 *
 * La API solo decide qué citas tocan y apunta lo que pasó; quien los envía es el motor, que es quien habla con los
 * canales. Solo Telegram: el chat web no puede avisar a quien no tiene la página abierta.
 */
final class Recordatorios
{
    public function __construct(private Conversaciones $conversaciones) {}

    /**
     * Si una cita reservada o cambiada ahora necesita recordatorio: solo si faltan más horas que el aviso. A quien
     * reserva hoy para mañana no hace falta recordárselo.
     */
    public static function hayQueProgramar(CarbonImmutable $inicio, CarbonImmutable $ahora): bool
    {
        return $inicio->greaterThan($ahora->addHours(config('clinica.recordatorio_horas_antes')));
    }

    /**
     * Recordatorios que tocan: citas confirmadas de Telegram que aún no han empezado y empiezan dentro del plazo.
     *
     * @return Collection<int, Cita>
     */
    public function pendientes(CarbonImmutable $ahora, int $limite = 20): Collection
    {
        return Cita::with('servicio')
            ->where('recordatorio_pendiente', true)
            ->where('estado', Cita::CONFIRMADA)
            ->where('inicio', '>', Fechas::utc($ahora))
            ->where('inicio', '<=', Fechas::utc($ahora->addHours(config('clinica.recordatorio_horas_antes'))))
            ->whereIn('chat_id', Conversacion::select('chat_id')->where('canal', Conversacion::CANAL_TELEGRAM))
            ->orderBy('inicio')
            ->limit($limite)
            ->get();
    }

    /**
     * Apunta que el recordatorio se ha enviado (y lo guarda en la conversación) o que no se ha podido entregar
     * (p. ej., el paciente ha bloqueado el bot). En los dos casos deja de estar pendiente.
     *
     * `$inicio` es la hora de la cita que se recordó: si el paciente la ha cambiado entretanto, el recordatorio de la
     * hora nueva no se da por enviado.
     */
    public function marcar(int $chatId, int $citaId, CarbonImmutable $inicio, bool $enviado, ?string $texto): void
    {
        DB::transaction(function () use ($chatId, $citaId, $inicio, $enviado, $texto) {
            $cita = Cita::lockForUpdate()->find($citaId);
            // Se responde igual si no existe, es de otra persona o ya no está pendiente.
            if ($cita === null || $cita->chat_id !== $chatId || ! $cita->recordatorio_pendiente || $cita->estado !== Cita::CONFIRMADA) {
                throw new ErrorAgenda('No encuentro ese recordatorio pendiente.');
            }
            if (! $cita->inicio->equalTo($inicio)) {
                throw new ErrorAgenda('La cita ha cambiado desde que se preparó el recordatorio.');
            }
            $cita->update(['recordatorio_pendiente' => false]);
            if ($enviado && $texto !== null) {
                $this->conversaciones->guardarMensaje($chatId, 'bot', $texto);
            }
            Evento::registrar($enviado ? 'recordatorio_enviado' : 'recordatorio_fallido', $chatId, ['cita_id' => $cita->id]);
        });
    }
}
