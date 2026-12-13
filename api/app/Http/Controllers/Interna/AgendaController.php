<?php

namespace App\Http\Controllers\Interna;

use App\Dominio\Agenda;
use App\Dominio\ErrorAgenda;
use App\Dominio\Fechas;
use App\Dominio\Recordatorios;
use App\Http\Controllers\Controller;
use App\Models\Cita;
use App\Models\Conversacion;
use App\Models\Servicio;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * La agenda vista por el motor: la usan los botones del flujo y las herramientas de la IA.
 * Quién es el paciente lo dice la ruta (el chat_id que pone el motor), nunca el modelo de IA.
 */
class AgendaController extends Controller
{
    public function __construct(private Agenda $agenda, private Recordatorios $recordatorios) {}

    public function servicios(): JsonResponse
    {
        return response()->json($this->agenda->servicios()->map(fn (Servicio $s) => $s->aJson()));
    }

    public function diasLibres(Request $request, int $servicio_id): JsonResponse
    {
        $cuantos = (int) ($request->validate(['cuantos' => ['sometimes', 'integer', 'min:1', 'max:10']])['cuantos'] ?? 6);
        $dias = $this->agenda->diasConHuecos($servicio_id, CarbonImmutable::now(), $cuantos);

        return response()->json(array_map(self::dia(...), $dias));
    }

    public function huecos(Request $request, int $servicio_id): JsonResponse
    {
        $datos = $request->validate([
            'fecha' => ['required', 'string'],
            // La cita que se va a cambiar: no cuenta como ocupada, igual que al hacer el cambio.
            'sin_cita' => ['sometimes', 'integer', 'min:1'],
            // Solo se puede descontar una cita propia: el motor ya pasa siempre una del paciente, pero la API no se fía.
            'chat_id' => ['required_with:sin_cita', 'integer'],
        ]);
        $dia = Fechas::dia($datos['fecha']) ?? throw new ErrorAgenda('La fecha no es válida (AAAA-MM-DD).');
        $sinCita = isset($datos['sin_cita']) ? (int) $datos['sin_cita'] : null;
        if ($sinCita !== null && ! $this->agenda->esCitaPendienteDe((int) $datos['chat_id'], $sinCita, CarbonImmutable::now())) {
            // El mismo texto que al cambiar una cita ajena, para no revelar si existe.
            throw new ErrorAgenda('No encuentro esa cita entre tus citas pendientes.');
        }
        $horas = $this->agenda->huecosLibres($servicio_id, $dia, CarbonImmutable::now(), $sinCita);

        return response()->json(['dia' => self::dia($dia), 'horas' => array_map(fn ($h) => $h->format('H:i'), $horas)]);
    }

    public function citas(int $chat_id): JsonResponse
    {
        return response()->json($this->agenda->citasFuturas($chat_id, CarbonImmutable::now())->map(fn (Cita $c) => $c->aJson()));
    }

    public function reservar(Request $request, int $chat_id): JsonResponse
    {
        $datos = $request->validate([
            'servicio_id' => ['required', 'integer'],
            'fecha' => ['required', 'string'],
            'hora' => ['required', 'string'],
        ]);
        $conv = Conversacion::find($chat_id) ?? throw new ErrorAgenda('Conversación no encontrada.');
        $cita = $this->agenda->reservar($chat_id, $conv->nombre, $datos['servicio_id'], $datos['fecha'], $datos['hora'], CarbonImmutable::now());

        return response()->json($cita->aJson(), 201);
    }

    public function cambiar(Request $request, int $chat_id, int $cita_id): JsonResponse
    {
        $datos = $request->validate([
            'fecha' => ['required', 'string', 'date_format:Y-m-d'],
            'hora' => ['required', 'string', 'regex:/^([01]\d|2[0-3]):[0-5]\d$/'],
        ]);
        $cita = $this->agenda->cambiar($chat_id, $cita_id, $datos['fecha'], $datos['hora'], CarbonImmutable::now());

        return response()->json($cita->aJson());
    }

    public function cancelar(int $chat_id, int $cita_id): JsonResponse
    {
        return response()->json($this->agenda->cancelar($chat_id, $cita_id, CarbonImmutable::now())->aJson());
    }

    /** Recordatorios que el motor tiene que enviar ahora. */
    public function recordatorios(): JsonResponse
    {
        return response()->json($this->recordatorios->pendientes(CarbonImmutable::now())->map(fn (Cita $c) => $c->aJson()));
    }

    /** El motor apunta si el recordatorio de una cita se ha enviado o no se ha podido entregar. */
    public function marcarRecordatorio(Request $request, int $chat_id, int $cita_id): JsonResponse
    {
        $datos = $request->validate([
            'enviado' => ['required', 'boolean'],
            // El formato exacto con el que la API da la cita (toIso8601ZuluString), no cualquier cosa que PHP entienda.
            'inicio' => ['required', 'date_format:Y-m-d\TH:i:s\Z'],
            'texto' => ['required_if_accepted:enviado', 'nullable', 'string', 'max:4000'],
        ]);
        $inicio = CarbonImmutable::parse($datos['inicio']);
        $this->recordatorios->marcar($chat_id, $cita_id, $inicio, $request->boolean('enviado'), $datos['texto'] ?? null);

        return response()->json(['ok' => true]);
    }

    /** @return array{fecha: string, texto: string} */
    private static function dia(CarbonImmutable $dia): array
    {
        return ['fecha' => Fechas::local($dia)->format('Y-m-d'), 'texto' => Fechas::legible($dia)];
    }
}
