import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { cargarFlujo } from '../src/flujos/esquema.js'
import { MotorFlujos } from '../src/flujos/motor.js'
import { Recordador } from '../src/recordatorios.js'
import type { Salida } from '../src/tipos.js'
import { ANA, ApiFalsa, ARCHIVO_FLUJO, crearNucleo } from './falsos.js'

class Bloqueado extends Error {}

/** Un canal que guarda lo que envía; `fallo` hace que el envío lance ese error. */
function canal(fallo?: Error) {
  const enviados: { chatId: number; salida: Salida }[] = []
  return {
    enviados,
    enviar: async (chatId: number, salida: Salida) => {
      if (fallo) throw fallo
      enviados.push({ chatId, salida })
    },
    esDefinitivo: (e: unknown) => e instanceof Bloqueado,
  }
}

/** Ana (chat 7) con una cita de medicina general el lunes a las 9:00, cuyo recordatorio toca. */
async function preparar(fallo?: Error) {
  const { flujos, api, nucleo } = crearNucleo()
  const cita = await api.reservar(ANA.chatId, 1, '2026-11-16', '09:00')
  api.recordatoriosQueTocan = [cita]
  const c = canal(fallo)
  const cambios: number[] = []
  const recordador = new Recordador(api, flujos, c, (chatId) => cambios.push(chatId))
  return { api, nucleo, cita, canal: c, cambios, recordador }
}

const callado = async (f: () => Promise<void>) => {
  const avisos = console.warn
  console.warn = () => {}
  try {
    await f()
  } finally {
    console.warn = avisos
  }
}

describe('recordatorios', () => {
  it('envía el recordatorio con sus botones y lo marca como enviado con el mismo texto', async () => {
    const { api, cita, canal, cambios, recordador } = await preparar()
    await recordador.revisar()
    assert.equal(canal.enviados.length, 1)
    const { chatId, salida } = canal.enviados[0]!
    assert.equal(chatId, ANA.chatId)
    assert.equal(salida.texto, 'Te recuerdo tu cita de Medicina general, lunes 16 de noviembre a las 09:00. ¿Te viene bien?')
    assert.deepEqual(salida.botones.flat().map((b) => [b.texto, b.accion]), [
      ['Sí, allí estaré', 'mantener:c1'],
      ['Cambiar día u hora', 'cambio_dias:c1'],
      ['Cancelar cita', 'anular:c1'],
    ])
    assert.deepEqual(api.marcas, [{ chatId: ANA.chatId, citaId: cita.id, enviado: true, inicio: cita.inicio, texto: salida.texto }])
    assert.deepEqual(cambios, [ANA.chatId], 'avisa al panel')
  })

  it('«Sí, allí estaré» confirma la cita y vuelve al menú', async () => {
    const { nucleo } = await preparar()
    const r = await nucleo.procesar({ ...ANA, tipo: 'accion', accion: 'mantener:c1' })
    assert.equal(r.salida!.texto, 'Perfecto, te esperamos: Medicina general, lunes 16 de noviembre a las 09:00.')
    assert.ok(r.salida!.botones.flat().some((b) => b.texto === 'Pedir cita'))
  })

  it('si el paciente ha bloqueado el bot, lo marca como no enviado para no reintentarlo', async () => {
    const { api, cita, recordador } = await preparar(new Bloqueado())
    await recordador.revisar()
    assert.deepEqual(api.marcas, [{ chatId: ANA.chatId, citaId: cita.id, enviado: false, inicio: cita.inicio }])
  })

  it('si falla la red, no lo marca: sale en la siguiente vuelta', async () => {
    const { api, recordador } = await preparar(new Error('sin red'))
    await callado(() => recordador.revisar())
    assert.deepEqual(api.marcas, [])
  })

  it('si la cita ya no está entre sus citas pendientes, no envía nada ni la marca', async () => {
    const { api, cita, canal, recordador } = await preparar()
    await api.cancelar(ANA.chatId, cita.id)
    await recordador.revisar()
    assert.deepEqual(canal.enviados, [])
    assert.deepEqual(api.marcas, [])
  })

  it('un recordatorio que falla no frena los demás', async () => {
    const { api, cita, canal, recordador } = await preparar()
    const otra = await api.reservar(8, 2, '2026-11-16', '10:30')
    const marcar = api.marcarRecordatorio.bind(api)
    // La API falla al marcar la primera; la segunda sale igual.
    api.marcarRecordatorio = async (chatId, citaId, marca) => {
      if (citaId === cita.id) throw new Error('API caída')
      return marcar(chatId, citaId, marca)
    }
    api.recordatoriosQueTocan = [cita, otra]
    await callado(() => recordador.revisar())
    assert.deepEqual(canal.enviados.map((e) => e.chatId), [ANA.chatId, 8])
    assert.deepEqual(api.marcas.map((m) => m.citaId), [otra.id])
  })

  it('si la API falla al marcarlo, la siguiente vuelta lo marca sin enviarlo otra vez', async () => {
    const { api, cita, canal, recordador } = await preparar()
    const marcar = api.marcarRecordatorio.bind(api)
    let fallos = 1
    api.marcarRecordatorio = async (chatId, citaId, marca) => {
      if (fallos-- > 0) throw new Error('API caída')
      return marcar(chatId, citaId, marca)
    }
    await callado(() => recordador.revisar())
    assert.deepEqual(api.marcas, [])
    await recordador.revisar()
    assert.equal(canal.enviados.length, 1, 'el paciente recibe un solo recordatorio')
    assert.deepEqual(api.marcas.map((m) => [m.citaId, m.enviado, m.texto]), [[cita.id, true, canal.enviados[0]!.salida.texto]])
  })

  it('dos revisiones a la vez hacen una sola vuelta', async () => {
    const { canal, recordador } = await preparar()
    await Promise.all([recordador.revisar(), recordador.revisar()])
    assert.equal(canal.enviados.length, 1)
  })

  it('si la API no responde, la vuelta acaba sin lanzar', async () => {
    const { api, canal, recordador } = await preparar()
    api.recordatoriosPendientes = async () => {
      throw new Error('API caída')
    }
    await callado(() => recordador.revisar())
    assert.deepEqual(canal.enviados, [])
  })

  it('al apagar no empieza envíos nuevos', async () => {
    const { api, cita, canal, recordador } = await preparar()
    const otra = await api.reservar(8, 2, '2026-11-16', '10:30')
    api.recordatoriosQueTocan = [cita, otra]
    // Se pide parar mientras sale el primero.
    const enviar = canal.enviar
    canal.enviar = async (chatId, salida) => {
      void recordador.parar()
      await enviar(chatId, salida)
    }
    await recordador.revisar()
    assert.deepEqual(canal.enviados.map((e) => e.chatId), [ANA.chatId])
  })

  it('sin el paso «recordatorio» en el flujo, no arranca', async () => {
    const api = new ApiFalsa()
    const flujo = cargarFlujo(ARCHIVO_FLUJO)
    delete flujo.pasos.recordatorio
    let preguntas = 0
    api.recordatoriosPendientes = async () => (preguntas++, [])
    const recordador = new Recordador(api, new MotorFlujos(flujo, api), canal())
    await callado(async () => recordador.arrancar())
    await recordador.parar()
    assert.equal(preguntas, 0)
  })
})
