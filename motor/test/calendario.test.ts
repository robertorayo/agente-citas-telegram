import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ics, tarjeta } from '../src/calendario.js'

const CITA = { id: 12, chat_id: 7, nombre: 'Ana', servicio: 'Fisioterapia', inicio: '2026-12-02T08:45:00Z', fin: '2026-12-02T09:30:00Z', texto: 'x' }
const AHORA = new Date('2026-12-01T20:00:00.123Z')
const lineas = (texto: string) => texto.split('\r\n')

describe('archivo de calendario (.ics)', () => {
  it('lleva la cita en UTC, con un UID estable y líneas acabadas en CRLF', () => {
    const texto = ics(CITA, AHORA)
    assert.ok(texto.startsWith('BEGIN:VCALENDAR\r\n') && texto.endsWith('END:VCALENDAR\r\n'))
    assert.doesNotMatch(texto.replaceAll('\r\n', ''), /\n/)
    const l = lineas(texto)
    assert.ok(l.includes('UID:cita-12@clinica-alba.demo'))
    assert.ok(l.includes('DTSTAMP:20261201T200000Z'))
    assert.ok(l.includes('DTSTART:20261202T084500Z'))
    assert.ok(l.includes('DTEND:20261202T093000Z'))
    assert.ok(l.includes('SUMMARY:Fisioterapia · Clínica Alba'))
  })

  it('cada versión de la misma cita lleva el mismo UID y una secuencia mayor', () => {
    const secuencia = (texto: string) => Number(/^SEQUENCE:(\d+)$/m.exec(texto)?.[1])
    const antes = ics(CITA, AHORA)
    const despues = ics({ ...CITA, inicio: '2026-12-02T11:45:00Z', fin: '2026-12-02T12:30:00Z' }, new Date(AHORA.getTime() + 1000))
    assert.equal(/^UID:.+$/m.exec(antes)?.[0], /^UID:.+$/m.exec(despues)?.[0])
    assert.ok(secuencia(despues) > secuencia(antes))
    assert.ok(secuencia(antes) <= 2 ** 31 - 1)
  })

  it('escapa los caracteres especiales del texto', () => {
    const l = lineas(ics({ ...CITA, servicio: 'Rayos X, columna; zona\\lumbar\ncompleta' }, AHORA))
    assert.ok(l.includes('SUMMARY:Rayos X\\, columna\\; zona\\\\lumbar\\ncompleta · Clínica Alba'))
  })

  it('un retorno de carro suelto tampoco abre una línea nueva', () => {
    const texto = ics({ ...CITA, servicio: 'Fisio\rDTSTART:20000101T000000Z' }, AHORA)
    assert.equal(texto.match(/^DTSTART/gm)?.length, 1)
    assert.ok(lineas(texto).includes('SUMMARY:Fisio\\nDTSTART:20000101T000000Z · Clínica Alba'))
  })

  it('pliega las líneas a 75 bytes sin partir caracteres', () => {
    const texto = ics({ ...CITA, servicio: 'Fisioterapia ' + 'ñ'.repeat(80) }, AHORA)
    const l = lineas(texto)
    for (const linea of l) assert.ok(Buffer.byteLength(linea) <= 75, linea)
    // Al desplegar (quitar «CRLF + espacio») vuelve la línea original, sin caracteres rotos.
    assert.ok(lineas(texto.replaceAll('\r\n ', '')).includes(`SUMMARY:Fisioterapia ${'ñ'.repeat(80)} · Clínica Alba`))
  })

  it('una línea de exactamente 75 bytes no se pliega y una de 76 sí', () => {
    // «SUMMARY:» (8) + servicio + « · Clínica Alba» (17 bytes): el servicio ocupa 50 o 51 bytes.
    const enLimite = lineas(ics({ ...CITA, servicio: 'a'.repeat(50) }, AHORA))
    assert.ok(enLimite.some((x) => x.startsWith('SUMMARY:') && Buffer.byteLength(x) === 75))
    assert.ok(!enLimite.some((x) => x.startsWith(' ')))
    const pasada = lineas(ics({ ...CITA, servicio: 'a'.repeat(51) }, AHORA))
    assert.ok(pasada.some((x) => x.startsWith(' ')))
  })

  it('rechaza una fecha que no se entiende', () => {
    assert.throws(() => ics({ ...CITA, fin: 'mañana' }, AHORA), RangeError)
  })

  it('la tarjeta lleva los datos que pinta el widget y su .ics', () => {
    const t = tarjeta(CITA, AHORA, 'Europe/Madrid')
    assert.deepEqual(
      { ...t, ics: undefined },
      { servicio: 'Fisioterapia', inicio: CITA.inicio, fin: CITA.fin, zona: 'Europe/Madrid', lugar: 'Clínica Alba (centro ficticio)', ics: undefined },
    )
    assert.ok(lineas(t.ics).includes(`LOCATION:${t.lugar}`))
    assert.match(t.ics, /DTSTART:20261202T084500Z/)
  })
})
