<?php

use App\Dominio\Agenda;
use App\Dominio\ErrorAgenda;
use App\Dominio\Recordatorios;
use App\Models\Cita;
use App\Models\Conversacion;
use App\Models\Evento;
use App\Models\Mensaje;

beforeEach(function () {
    $this->travelTo(ahora());
    $this->agenda = app(Agenda::class);
    $this->recordatorios = app(Recordatorios::class);
});

function conversacionDe(int $chatId, string $canal = 'telegram'): void
{
    Conversacion::create(['chat_id' => $chatId, 'nombre' => 'Ana', 'canal' => $canal, 'modo' => 'bot', 'actualizada' => now()]);
}

/** Cita del martes 17 a las 9:00, reservada el lunes 16 a las 8:00 (25 horas antes): con recordatorio. */
function citaDelMartes(int $chatId = 7): Cita
{
    return app(Agenda::class)->reservar($chatId, 'Ana', MEDICINA, '2026-11-17', '09:00', ahora());
}

describe('cuándo se programa', function () {
    it('con más de 24 horas de antelación', function () {
        $cita = $this->agenda->reservar(7, 'Ana', MEDICINA, '2026-11-17', '09:00', hora(8, 59));
        expect($cita->refresh()->recordatorio_pendiente)->toBeTrue();
    });

    it('con 24 horas justas, no', function () {
        $cita = $this->agenda->reservar(7, 'Ana', MEDICINA, '2026-11-17', '09:00', hora(9));
        expect($cita->refresh()->recordatorio_pendiente)->toBeFalse();
    });

    it('con menos de 24 horas, no', function () {
        $cita = $this->agenda->reservar(7, 'Ana', MEDICINA, '2026-11-17', '09:00', hora(9, 1));
        expect($cita->refresh()->recordatorio_pendiente)->toBeFalse();
    });

    it('al cambiar la cita se vuelve a calcular con la hora nueva', function () {
        $cita = citaDelMartes();
        $this->agenda->cambiar(7, $cita->id, '2026-11-16', '12:00', ahora());
        expect($cita->refresh()->recordatorio_pendiente)->toBeFalse();
        $this->agenda->cambiar(7, $cita->id, '2026-11-18', '09:00', ahora());
        expect($cita->refresh()->recordatorio_pendiente)->toBeTrue();
    });
});

describe('cuándo toca enviarlo', function () {
    beforeEach(function () {
        conversacionDe(7);
        $this->cita = citaDelMartes();
    });

    $ids = fn (string $dia, int $h, int $m = 0) => app(Recordatorios::class)->pendientes(hora($h, $m, $dia))->pluck('id')->all();

    it('justo antes de las 24 horas, todavía no', function () use ($ids) {
        expect($ids('2026-11-16', 8, 59))->toBe([]);
    });

    it('a 24 horas justas, sí', function () use ($ids) {
        expect($ids('2026-11-16', 9))->toBe([$this->cita->id]);
    });

    it('justo antes de empezar la cita, sí', function () use ($ids) {
        expect($ids('2026-11-17', 8, 59))->toBe([$this->cita->id]);
    });

    it('cuando la cita ya ha empezado, no', function () use ($ids) {
        expect($ids('2026-11-17', 9))->toBe([]);
    });

    it('si la cita está cancelada, no', function () use ($ids) {
        $this->agenda->cancelar(7, $this->cita->id, ahora());
        expect($ids('2026-11-16', 9))->toBe([]);
    });
});

it('solo a pacientes de Telegram', function () {
    conversacionDe(-5, 'web');
    citaDelMartes(-5);
    expect($this->recordatorios->pendientes(hora(9))->all())->toBe([]);
});

it('una cita creada sin indicar el recordatorio (como las de antes de la migración) no lo tiene', function () {
    conversacionDe(7);
    $cita = Cita::create([
        'chat_id' => 7, 'nombre' => 'Ana', 'servicio_id' => MEDICINA, 'estado' => Cita::CONFIRMADA,
        'inicio' => hora(9, 0, '2026-11-17')->utc(), 'fin' => hora(9, 20, '2026-11-17')->utc(), 'creada' => ahora()->utc(),
    ]);
    expect($cita->refresh()->recordatorio_pendiente)->toBeFalse()
        ->and($this->recordatorios->pendientes(hora(9))->all())->toBe([]);
});

describe('API interna', function () {
    beforeEach(function () {
        conversacionDe(7);
        $this->cita = citaDelMartes();
        $this->travelTo(hora(9));
        $this->inicio = $this->cita->inicio->toIso8601ZuluString();
    });

    it('lista los recordatorios que tocan solo con el token del motor', function () {
        $this->getJson('/api/interna/recordatorios')->assertUnauthorized();
        $this->getJson('/api/interna/recordatorios', MOTOR)->assertOk()
            ->assertJsonCount(1)
            ->assertJsonPath('0.id', $this->cita->id)
            ->assertJsonPath('0.chat_id', 7)
            ->assertJsonPath('0.texto', 'Medicina general, martes 17 de noviembre a las 09:00');
    });

    it('al marcarlo como enviado, lo guarda en la conversación, lo audita y deja de estar pendiente', function () {
        $this->postJson("/api/interna/conversaciones/7/citas/{$this->cita->id}/recordatorio", [
            'enviado' => true, 'inicio' => $this->inicio, 'texto' => 'Te recuerdo tu cita',
        ], MOTOR)->assertOk()->assertExactJson(['ok' => true]);

        expect(Mensaje::where('chat_id', 7)->where('autor', 'bot')->pluck('texto')->all())->toBe(['Te recuerdo tu cita'])
            ->and(Evento::where('tipo', 'recordatorio_enviado')->first()?->detalle)->toBe(['cita_id' => $this->cita->id]);
        $this->getJson('/api/interna/recordatorios', MOTOR)->assertExactJson([]);
        // Una segunda vez ya no está pendiente.
        $this->postJson("/api/interna/conversaciones/7/citas/{$this->cita->id}/recordatorio", [
            'enviado' => true, 'inicio' => $this->inicio, 'texto' => 'Otra vez',
        ], MOTOR)->assertStatus(422);
    });

    it('si no se pudo entregar, lo audita sin guardar mensaje y no lo reintenta', function () {
        $this->postJson("/api/interna/conversaciones/7/citas/{$this->cita->id}/recordatorio", ['enviado' => false, 'inicio' => $this->inicio], MOTOR)
            ->assertOk();
        expect(Mensaje::count())->toBe(0)
            ->and(Evento::where('tipo', 'recordatorio_fallido')->count())->toBe(1);
        $this->getJson('/api/interna/recordatorios', MOTOR)->assertExactJson([]);
    });

    it('no deja marcar el recordatorio de la cita de otro paciente', function () {
        conversacionDe(8);
        $this->postJson("/api/interna/conversaciones/8/citas/{$this->cita->id}/recordatorio", [
            'enviado' => true, 'inicio' => $this->inicio, 'texto' => 'x',
        ], MOTOR)->assertStatus(422)->assertJsonPath('error', 'No encuentro ese recordatorio pendiente.');
        expect($this->cita->refresh()->recordatorio_pendiente)->toBeTrue();
    });

    it('si la cita ha cambiado de hora, el recordatorio de la hora nueva sigue pendiente', function () {
        $this->agenda->cambiar(7, $this->cita->id, '2026-11-18', '09:00', ahora());
        $this->postJson("/api/interna/conversaciones/7/citas/{$this->cita->id}/recordatorio", [
            'enviado' => true, 'inicio' => $this->inicio, 'texto' => 'x',
        ], MOTOR)->assertStatus(422)->assertJsonPath('error', 'La cita ha cambiado desde que se preparó el recordatorio.');
        expect($this->cita->refresh()->recordatorio_pendiente)->toBeTrue();
    });

    it('la hora de la cita tiene que venir en el formato exacto de la API', function () {
        foreach (['tomorrow', '2026-11-17 09:00', '2026-11-17T08:00:00+00:00'] as $inicio) {
            $this->postJson("/api/interna/conversaciones/7/citas/{$this->cita->id}/recordatorio", [
                'enviado' => true, 'inicio' => $inicio, 'texto' => 'x',
            ], MOTOR)->assertStatus(422);
        }
        expect($this->cita->refresh()->recordatorio_pendiente)->toBeTrue();
    });

    it('si la cita se ha cancelado después de pedir los recordatorios, no se marca', function () {
        $this->agenda->cancelar(7, $this->cita->id, ahora());
        $this->postJson("/api/interna/conversaciones/7/citas/{$this->cita->id}/recordatorio", [
            'enviado' => true, 'inicio' => $this->inicio, 'texto' => 'x',
        ], MOTOR)->assertStatus(422);
        expect(Mensaje::count())->toBe(0);
    });

    it('enviado sin texto no es válido', function () {
        $this->postJson("/api/interna/conversaciones/7/citas/{$this->cita->id}/recordatorio", ['enviado' => true, 'inicio' => $this->inicio], MOTOR)
            ->assertStatus(422);
        expect($this->cita->refresh()->recordatorio_pendiente)->toBeTrue();
    });
});

it('marcar desde el dominio también comprueba que la cita sea del paciente', function () {
    conversacionDe(7);
    $cita = citaDelMartes();
    expect(fn () => $this->recordatorios->marcar(99, $cita->id, $cita->inicio, true, 'x'))->toThrow(ErrorAgenda::class);
});
