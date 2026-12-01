<?php

use App\Dominio\Agenda;
use App\Dominio\ErrorAgenda;
use App\Dominio\Fechas;
use App\Models\Cita;
use Illuminate\Database\QueryException;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;

beforeEach(function () {
    $this->travelTo(ahora());
    $this->agenda = app(Agenda::class);
});

$horas = fn (array $huecos) => array_map(fn ($h) => $h->format('H:i'), $huecos);

it('calcula los huecos de un día completo', function () use ($horas) {
    $huecos = Agenda::calcularHuecos(hora(0), 60, [], ahora());
    // Mañana 9-14 (5 huecos de una hora) y tarde 16-19 (3 huecos).
    expect($horas($huecos))->toBe(['09:00', '10:00', '11:00', '12:00', '13:00', '16:00', '17:00', '18:00']);
});

it('respeta la antelación mínima de una hora', function () {
    $huecos = Agenda::calcularHuecos(hora(0), 60, [], hora(10, 30));
    expect($huecos[0]->equalTo(hora(12)))->toBeTrue(); // las 11:00 quedan a menos de una hora
});

it('no da huecos en fin de semana ni a más de 30 días', function () {
    expect(Agenda::calcularHuecos(hora(0, 0, '2026-11-21'), 20, [], ahora()))->toBe([])
        ->and(Agenda::calcularHuecos(hora(0, 0, '2026-12-21'), 20, [], ahora()))->toBe([]);
});

it('quita los huecos que solapan con un tramo ocupado', function () use ($horas) {
    $huecos = $horas(Agenda::calcularHuecos(hora(0), 60, [[hora(9, 30), hora(10, 30)]], ahora()));
    expect($huecos)->not->toContain('09:00')->not->toContain('10:00')->toContain('11:00');
});

it('reserva y no deja repetir el hueco en el mismo servicio', function () {
    $cita = $this->agenda->reservar(1, 'Ana', MEDICINA, '2026-11-16', '09:00', ahora());
    expect($cita->servicio->nombre)->toBe('Medicina general')
        ->and($cita->inicio->diffInMinutes($cita->fin))->toEqual(20)
        ->and($cita->describir())->toBe('Medicina general, lunes 16 de noviembre a las 09:00');

    expect(fn () => $this->agenda->reservar(2, 'Luis', MEDICINA, '2026-11-16', '09:00', ahora()))
        ->toThrow(ErrorAgenda::class, 'ya no está disponible');
    // El mismo hueco en otro servicio sí está libre (cada servicio tiene su profesional).
    $this->agenda->reservar(2, 'Luis', FISIO, '2026-11-16', '09:00', ahora());
});

it('no acepta horas fuera de la rejilla ni formatos raros', function () {
    expect(fn () => $this->agenda->reservar(1, 'Ana', MEDICINA, '2026-11-16', '09:07', ahora()))->toThrow(ErrorAgenda::class)
        ->and(fn () => $this->agenda->reservar(1, 'Ana', MEDICINA, '16/11/2026', '09:00', ahora()))->toThrow(ErrorAgenda::class)
        ->and(fn () => $this->agenda->reservar(1, 'Ana', 99, '2026-11-16', '09:00', ahora()))->toThrow(ErrorAgenda::class, 'servicio no existe');
});

it('limita las citas del paciente y no deja que se solapen', function () {
    $this->agenda->reservar(1, 'Ana', MEDICINA, '2026-11-16', '09:00', ahora());
    expect(fn () => $this->agenda->reservar(1, 'Ana', FISIO, '2026-11-16', '09:00', ahora()))
        ->toThrow(ErrorAgenda::class, 'otra cita a esa hora');
    $this->agenda->reservar(1, 'Ana', FISIO, '2026-11-16', '16:00', ahora());
    expect(fn () => $this->agenda->reservar(1, 'Ana', MEDICINA, '2026-11-16', '18:00', ahora()))
        ->toThrow(ErrorAgenda::class, 'Solo se pueden tener 2');
});

it('solo deja cancelar las citas propias y libera el hueco', function () {
    $cita = $this->agenda->reservar(1, 'Ana', MEDICINA, '2026-11-16', '09:00', ahora());
    expect(fn () => $this->agenda->cancelar(2, $cita->id, ahora()))->toThrow(ErrorAgenda::class, 'No encuentro');

    $this->agenda->cancelar(1, $cita->id, ahora());
    expect($this->agenda->citasFuturas(1, ahora()))->toBeEmpty();
    $libres = array_map(fn ($h) => $h->format('H:i'), $this->agenda->huecosLibres(MEDICINA, hora(0), ahora()));
    expect($libres)->toContain('09:00');
});

it('cambia la hora de una cita en el mismo servicio, conserva su id y libera el hueco anterior', function () use ($horas) {
    $cita = $this->agenda->reservar(1, 'Ana', FISIO, '2026-11-16', '09:00', ahora());
    $cambiada = $this->agenda->cambiar(1, $cita->id, '2026-11-17', '16:00', ahora());

    expect($cambiada->id)->toBe($cita->id)
        ->and($cambiada->describir())->toBe('Fisioterapia, martes 17 de noviembre a las 16:00')
        ->and($cambiada->inicio->diffInMinutes($cambiada->fin))->toEqual(45)
        ->and($this->agenda->citasFuturas(1, ahora()))->toHaveCount(1)
        ->and($horas($this->agenda->huecosLibres(FISIO, hora(0), ahora())))->toContain('09:00')
        ->and($horas($this->agenda->huecosLibres(FISIO, hora(0, 0, '2026-11-17'), ahora())))->not->toContain('16:00');
    expect(\App\Models\Evento::where('tipo', 'cita_cambiada')->first()->detalle)
        ->toMatchArray(['cita_id' => $cita->id, 'antes' => '2026-11-16T09:00:00+01:00', 'inicio' => '2026-11-17T16:00:00+01:00']);
});

it('si la hora nueva no está libre, la cita se queda como estaba', function () {
    $cita = $this->agenda->reservar(1, 'Ana', MEDICINA, '2026-11-16', '09:00', ahora());
    $this->agenda->reservar(2, 'Luis', MEDICINA, '2026-11-16', '10:00', ahora());

    expect(fn () => $this->agenda->cambiar(1, $cita->id, '2026-11-16', '10:00', ahora()))
        ->toThrow(ErrorAgenda::class, 'ya no está disponible')
        ->and(fn () => $this->agenda->cambiar(1, $cita->id, '2026-11-16', '09:07', ahora()))->toThrow(ErrorAgenda::class)
        ->and(fn () => $this->agenda->cambiar(1, $cita->id, '16/11/2026', '10:20', ahora()))->toThrow(ErrorAgenda::class, 'no son válidas')
        ->and(fn () => $this->agenda->cambiar(1, $cita->id, '2026-11-16', '09:00', ahora()))->toThrow(ErrorAgenda::class, 'ya es a esa hora');
    expect($cita->fresh()->inicio->equalTo(hora(9)))->toBeTrue()
        ->and(\App\Models\Evento::where('tipo', 'cita_cambiada')->count())->toBe(0);
});

it('solo cambia citas propias y confirmadas, y no la solapa con otra del paciente', function () {
    $cita = $this->agenda->reservar(1, 'Ana', MEDICINA, '2026-11-16', '09:00', ahora());
    $this->agenda->reservar(1, 'Ana', FISIO, '2026-11-16', '16:00', ahora());

    expect(fn () => $this->agenda->cambiar(2, $cita->id, '2026-11-16', '10:00', ahora()))->toThrow(ErrorAgenda::class, 'No encuentro')
        ->and(fn () => $this->agenda->cambiar(1, 999, '2026-11-16', '10:00', ahora()))->toThrow(ErrorAgenda::class, 'No encuentro')
        ->and(fn () => $this->agenda->cambiar(1, $cita->id, '2026-11-16', '16:20', ahora()))->toThrow(ErrorAgenda::class, 'otra cita a esa hora');
    // Al cambiar no cuenta para el límite de citas: tiene 2 (el máximo) y puede mover una.
    $this->agenda->cambiar(1, $cita->id, '2026-11-16', '17:00', ahora());

    $this->agenda->cancelar(1, $cita->id, ahora());
    expect(fn () => $this->agenda->cambiar(1, $cita->id, '2026-11-16', '18:00', ahora()))->toThrow(ErrorAgenda::class, 'No encuentro');
});

it('una cita se puede cambiar hasta el minuto antes de empezar', function () {
    $cita = $this->agenda->reservar(1, 'Ana', MEDICINA, '2026-11-16', '09:00', ahora());
    // Justo a la hora de la cita ya no; un minuto antes, sí.
    expect(fn () => $this->agenda->cambiar(1, $cita->id, '2026-11-16', '12:00', hora(9)))->toThrow(ErrorAgenda::class, 'ya ha pasado')
        ->and(fn () => $this->agenda->cambiar(1, $cita->id, '2026-11-16', '12:00', hora(9, 1)))->toThrow(ErrorAgenda::class, 'ya ha pasado');
    expect($this->agenda->cambiar(1, $cita->id, '2026-11-16', '12:00', hora(8, 59))->inicio->equalTo(hora(12)))->toBeTrue();
});

it('la hora nueva respeta la antelación mínima de una hora', function () {
    $cita = $this->agenda->reservar(1, 'Ana', MEDICINA, '2026-11-17', '09:00', ahora());
    // Las 9:00 a 59 minutos no valen; justo a 60, sí; a 61, también.
    expect(fn () => $this->agenda->cambiar(1, $cita->id, '2026-11-16', '09:00', hora(8, 1)))->toThrow(ErrorAgenda::class, 'ya no está disponible');
    expect($this->agenda->cambiar(1, $cita->id, '2026-11-16', '09:00', hora(8))->inicio->equalTo(hora(9)))->toBeTrue();
    expect($this->agenda->cambiar(1, $cita->id, '2026-11-16', '09:20', hora(8, 19))->inicio->equalTo(hora(9, 20)))->toBeTrue();
});

it('la hora nueva respeta el límite de días y no cae en fin de semana', function () {
    $cita = $this->agenda->reservar(1, 'Ana', MEDICINA, '2026-11-16', '09:00', ahora());
    // Hoy es el 16 de noviembre y se reserva hasta 30 días después: el 15 y el 16 de diciembre valen, el 17 ya no.
    expect($this->agenda->cambiar(1, $cita->id, '2026-12-15', '09:00', ahora())->inicio->equalTo(hora(9, 0, '2026-12-15')))->toBeTrue()
        ->and($this->agenda->cambiar(1, $cita->id, '2026-12-16', '09:00', ahora())->inicio->equalTo(hora(9, 0, '2026-12-16')))->toBeTrue();
    expect(fn () => $this->agenda->cambiar(1, $cita->id, '2026-12-17', '09:00', ahora()))->toThrow(ErrorAgenda::class, 'ya no está disponible')
        ->and(fn () => $this->agenda->cambiar(1, $cita->id, '2026-11-21', '09:00', ahora()))->toThrow(ErrorAgenda::class, 'ya no está disponible');
});

it('una cita que quedó fuera de la rejilla no tapa el hueco al que se cambia', function () use ($horas) {
    // Como si se hubiera reservado antes de cambiar el horario: 9:10-9:30, que pisa los huecos de 9:00 y de 9:20.
    $cita = Cita::create([
        'chat_id' => 1, 'nombre' => 'Ana', 'servicio_id' => MEDICINA,
        'inicio' => Fechas::utc(hora(9, 10)), 'fin' => Fechas::utc(hora(9, 30)), 'estado' => 'confirmada', 'creada' => now(),
    ]);
    // Las horas libres que ve la IA al proponer el cambio coinciden con lo que luego acepta el cambio.
    expect($horas($this->agenda->huecosLibres(MEDICINA, hora(0), ahora())))->not->toContain('09:20')
        ->and($horas($this->agenda->huecosLibres(MEDICINA, hora(0), ahora(), $cita->id)))->toContain('09:20');
    expect($this->agenda->cambiar(1, $cita->id, '2026-11-16', '09:20', ahora())->inicio->equalTo(hora(9, 20)))->toBeTrue();
});

it('en fisioterapia (45 minutos) se cambia al hueco contiguo', function () {
    $cita = $this->agenda->reservar(1, 'Ana', FISIO, '2026-11-16', '09:00', ahora());
    expect($this->agenda->cambiar(1, $cita->id, '2026-11-16', '09:45', ahora())->inicio->equalTo(hora(9, 45)))->toBeTrue();
});

it('busca días con huecos saltando el fin de semana', function () {
    $dias = $this->agenda->diasConHuecos(MEDICINA, ahora(), 6);
    expect($dias)->toHaveCount(6)
        ->and($dias[0]->format('Y-m-d'))->toBe('2026-11-16')
        ->and(collect($dias)->every(fn ($d) => $d->dayOfWeekIso <= 5))->toBeTrue();
});

it('escribe las fechas en español', function () {
    expect(Fechas::legible(hora(9)))->toBe('lunes 16 de noviembre')
        ->and(Fechas::legible(hora(9, 0, '2026-11-18')))->toBe('miércoles 18 de noviembre');
});

it('las reservas del mismo paciente se hacen de una en una aunque sean de servicios distintos (PostgreSQL)', function () {
    // Otra conexión deja a medias una reserva del paciente 1, como si llegara a la vez por otro canal o pestaña.
    config(['database.connections.pgsql_paralela' => config('database.connections.pgsql')]);
    $principal = DB::getDefaultConnection();
    $paralela = DB::connection('pgsql_paralela');
    $paralela->beginTransaction();
    try {
        DB::setDefaultConnection('pgsql_paralela');
        $this->agenda->reservar(1, 'Ana', MEDICINA, '2026-11-16', '09:00', ahora());
        DB::setDefaultConnection($principal);

        // La segunda, de otro servicio, no ve la primera (no está confirmada): sin el bloqueo por paciente pasaría.
        // Con él espera a que termine la primera; aquí se corta la espera para que el test no se quede colgado.
        DB::statement("set local lock_timeout = '500ms'");
        // Se mira el código SQLSTATE (55P03, tiempo de espera de un bloqueo) y no el texto, que puede ir traducido.
        expect(fn () => $this->agenda->reservar(1, 'Ana', FISIO, '2026-11-16', '09:00', ahora()))
            ->toThrow(fn (QueryException $e) => expect($e->getCode())->toBe('55P03'));
    } finally {
        DB::setDefaultConnection($principal);
        $paralela->rollBack();
        DB::purge('pgsql_paralela');
    }
})->skip(fn () => DB::getDriverName() !== 'pgsql', 'Solo en PostgreSQL: en SQLite las escrituras ya van de una en una');

it('protege el hueco con el índice único aunque falle la comprobación', function () {
    $this->agenda->reservar(1, 'Ana', MEDICINA, '2026-11-16', '09:00', ahora());
    expect(fn () => Cita::create([
        'chat_id' => 2, 'nombre' => 'Luis', 'servicio_id' => MEDICINA,
        'inicio' => Fechas::utc(hora(9)), 'fin' => Fechas::utc(hora(9, 20)), 'estado' => 'confirmada', 'creada' => now(),
    ]))->toThrow(UniqueConstraintViolationException::class);
});

it('guarda las fechas en UTC y las devuelve con zona', function () {
    $cita = $this->agenda->reservar(1, 'Ana', MEDICINA, '2026-11-16', '09:00', ahora());
    expect($cita->fresh()->aJson()['inicio'])->toBe('2026-11-16T08:00:00Z'); // 9:00 en Madrid = 8:00 UTC en invierno
});
