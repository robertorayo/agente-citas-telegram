import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { GrammyError, HttpError } from 'grammy'
import { z } from 'zod'
import { ErrorApi } from '../src/api.js'
import { CanalTelegram, TEXTO_COMO_DEVOLVER, TEXTO_FALLO_OPERADOR } from '../src/canales/telegram.js'
import { resumirError } from '../src/errores.js'
import type { ModeloIA } from '../src/ia/modelo.js'
import { ApiFalsa, crearNucleo, ModeloSimulado, texto } from './falsos.js'

const OPERADOR = 8417755514
const PACIENTE = 7

interface Enviado {
  metodo: string
  texto?: string
  chatId?: number
  payload: Record<string, unknown>
}

/**
 * Un canal de Telegram sin red: las llamadas a la API de Telegram se guardan en vez de enviarse.
 * `fallan` lista los métodos que Telegram rechaza (p. ej., editar un mensaje demasiado antiguo).
 */
function canal({
  modelo = null,
  api = new ApiFalsa(),
  fallan = [],
  mensajeOperador = async () => ({ ok: true as const }),
}: { modelo?: ModeloIA | null; api?: ApiFalsa; fallan?: string[]; mensajeOperador?: () => Promise<{ ok: true }> } = {}) {
  const { nucleo } = crearNucleo(modelo, api)
  const devueltas: number[] = []
  const t = new CanalTelegram(
    nucleo,
    { mensajeOperador, devolver: async (id: number) => (devueltas.push(id), { ok: true as const }), guardarMensaje: api.guardarMensaje.bind(api) },
    { token: '1:falso', operadorChatId: OPERADOR, urlPanel: '' },
  )
  t.bot.botInfo = { id: 1, is_bot: true, first_name: 'Turnos', username: 'turnos_demobot' } as never
  const enviados: Enviado[] = []
  t.bot.api.config.use(async (_prev, metodo, payload) => {
    const p = payload as Record<string, unknown>
    enviados.push({ metodo, texto: p.text as string | undefined, chatId: p.chat_id as number | undefined, payload: p })
    if (fallan.includes(metodo)) return { ok: false, error_code: 400, description: 'Bad Request: message can\'t be edited' } as never
    return { ok: true, result: { message_id: 1, date: 0, chat: { id: OPERADOR, type: 'private' } } } as never
  })
  return { t, api, enviados, devueltas }
}

const mensaje = (texto: string, extra: object = {}, de = OPERADOR, tipo = 'private') => ({
  update_id: 1,
  message: {
    message_id: 5, date: 0, text: texto,
    chat: { id: de, type: tipo }, from: { id: de, is_bot: false, first_name: 'Roberto' },
    entities: texto.startsWith('/') ? [{ type: 'bot_command', offset: 0, length: texto.split(' ')[0]!.length }] : undefined,
    ...extra,
  },
})

/** Pulsación de un botón del mensaje 10 del paciente; `id` distingue pulsaciones (cada una es una consulta nueva). */
const pulsacion = (accion: string, id = 'q1', etiqueta = 'Confirmar') => ({
  update_id: 2,
  callback_query: {
    id, chat_instance: 'x', data: accion,
    from: { id: PACIENTE, is_bot: false, first_name: 'Ana' },
    message: {
      message_id: 10, date: 0, text: '¿Confirmo la cita?',
      chat: { id: PACIENTE, type: 'private' },
      reply_markup: { inline_keyboard: [[{ text: etiqueta, callback_data: accion }]] },
    },
  },
})

const RESERVAR = 'reservar:s1.d20261116.h0900'

describe('operador por Telegram', () => {
  it('si escribe /devolver sin responder a un aviso, le explica cómo hacerlo', async () => {
    const { t, enviados, devueltas } = canal()
    await t.bot.handleUpdate(mensaje('/devolver') as never)
    assert.equal(enviados.at(-1)!.texto, TEXTO_COMO_DEVOLVER)
    assert.deepEqual(devueltas, [])
  })

  it('respondiendo al aviso con /devolver, devuelve esa conversación', async () => {
    const { t, enviados, devueltas } = canal()
    const aviso = { message_id: 4, date: 0, chat: { id: OPERADOR, type: 'private' }, from: { id: 1, is_bot: true, first_name: 'Turnos' }, text: '🔔 Aviso\n#c-123' }
    await t.bot.handleUpdate(mensaje('/devolver', { reply_to_message: aviso }) as never)
    assert.deepEqual(devueltas, [-123])
    assert.match(enviados.at(-1)!.texto!, /vuelve al asistente/)
  })
})

describe('errores sin datos del paciente', () => {
  const aviso = { message_id: 4, date: 0, chat: { id: OPERADOR, type: 'private' }, from: { id: 1, is_bot: true, first_name: 'Turnos' }, text: '🔔 Aviso\n#c7' }
  /** Ejecuta `f` y devuelve lo que se ha escrito con console.warn. */
  const capturarAvisos = async (f: () => Promise<unknown>) => {
    const avisos = console.warn
    const escrito: string[] = []
    console.warn = (...args: unknown[]) => void escrito.push(args.map(String).join(' '))
    try {
      await f()
    } finally {
      console.warn = avisos
    }
    return escrito.join('\n')
  }
  const errorTelegram = () =>
    new GrammyError(
      "Call to 'sendMessage' failed!",
      { ok: false, error_code: 403, description: 'Forbidden: bot was blocked by the user' },
      'sendMessage',
      { chat_id: 7, text: 'Tu cita de fisioterapia es mañana' },
    )

  it('el resumen de un error de Telegram lleva el código y el motivo, no el texto ni el chat enviados', () => {
    const r = resumirError(errorTelegram())
    assert.match(r, /403/)
    assert.match(r, /bot was blocked/)
    assert.doesNotMatch(r, /fisioterapia|chat_id/)
    assert.equal(resumirError(new ErrorApi(503, 'La API ha respondido 503')), 'Error 503: La API ha respondido 503')
    assert.equal(resumirError('texto suelto'), 'error desconocido')
  })

  it('de un fallo de red da el código de la causa, y de zod solo la ruta y el tipo de fallo', () => {
    const red = new TypeError('fetch failed', { cause: Object.assign(new Error('connect ECONNREFUSED 10.0.0.5:8000'), { code: 'ECONNREFUSED' }) })
    assert.equal(resumirError(red), 'TypeError: fetch failed (causa: ECONNREFUSED)')
    // grammY envuelve el fetch fallido en su HttpError (en `error`), y el código va un nivel más abajo.
    assert.match(resumirError(new HttpError("Network request for 'sendMessage' failed!", red)), /\(causa: ECONNREFUSED\)$/)
    assert.equal(resumirError(new SyntaxError('Unexpected token \'h\', "hola Laura" is not valid JSON')), 'SyntaxError')
    const zod = z.object({ nombre: z.literal('Ana') }).safeParse({ nombre: 'Laura Pérez' })
    assert.ok(!zod.success)
    const r = resumirError(zod.error)
    assert.match(r, /^ZodError: nombre /)
    assert.doesNotMatch(r, /Laura/)
  })

  it('si Telegram falla al responder al operador, el log no lleva el texto ni el chat', async () => {
    const { t, enviados } = canal({ mensajeOperador: async () => Promise.reject(errorTelegram()) })
    const log = await capturarAvisos(() => t.bot.handleUpdate(mensaje('Hola', { reply_to_message: aviso }) as never))
    assert.match(log, /403/)
    assert.doesNotMatch(log, /fisioterapia|chat_id/)
    assert.equal(enviados.at(-1)!.texto, TEXTO_FALLO_OPERADOR)
  })

  it('si falla por red, el operador recibe un texto fijo y no el detalle del error', async () => {
    const { t, enviados } = canal({ mensajeOperador: async () => Promise.reject(new Error('connect ECONNREFUSED 10.0.0.5:8000')) })
    await capturarAvisos(() => t.bot.handleUpdate(mensaje('Hola, ahora te llamo', { reply_to_message: aviso }) as never))
    assert.equal(enviados.at(-1)!.texto, TEXTO_FALLO_OPERADOR)
    assert.doesNotMatch(enviados.at(-1)!.texto!, /ECONNREFUSED/)
  })

  it('si la API rechaza la respuesta con su motivo, el operador lo ve', async () => {
    const { t, enviados } = canal({ mensajeOperador: async () => Promise.reject(new ErrorApi(422, 'La conversación no la lleva una persona.')) })
    await capturarAvisos(() => t.bot.handleUpdate(mensaje('Hola', { reply_to_message: aviso }) as never))
    assert.equal(enviados.at(-1)!.texto, 'No se ha podido: La conversación no la lleva una persona.')
  })

  it('un 401 entre motor y API no se enseña al operador', async () => {
    const { t, enviados } = canal({ mensajeOperador: async () => Promise.reject(new ErrorApi(401, 'Token del motor no válido')) })
    await capturarAvisos(() => t.bot.handleUpdate(mensaje('Hola', { reply_to_message: aviso }) as never))
    assert.equal(enviados.at(-1)!.texto, TEXTO_FALLO_OPERADOR)
  })
})

describe('paciente por Telegram', () => {
  it('responde a un mensaje de texto (sin IA, con el menú)', async () => {
    const { t, api, enviados } = canal()
    await t.bot.handleUpdate(mensaje('hola', {}, PACIENTE) as never)
    const r = enviados.find((e) => e.metodo === 'sendMessage')!
    assert.equal(r.texto, api.ultimoBot(PACIENTE))
    assert.ok(r.payload.reply_markup, 'lleva el menú')
  })

  it('en un grupo no responde ni guarda nada', async () => {
    const { t, api, enviados } = canal()
    await t.bot.handleUpdate(mensaje('hola', {}, -100, 'group') as never)
    assert.deepEqual(enviados, [])
    assert.deepEqual(api.mensajes, [])
  })

  it('al pulsar un botón edita el mismo mensaje', async () => {
    const { t, enviados } = canal()
    await t.bot.handleUpdate(pulsacion('mis_citas', 'q1', 'Mis citas') as never)
    assert.equal(enviados.find((e) => e.metodo === 'editMessageText')?.texto, 'No tienes citas pendientes.')
    assert.ok(enviados.some((e) => e.metodo === 'answerCallbackQuery'))
  })

  it('si no se puede editar el mensaje, envía uno nuevo', async () => {
    const { t, enviados } = canal({ fallan: ['editMessageText'] })
    await t.bot.handleUpdate(pulsacion('mis_citas', 'q1', 'Mis citas') as never)
    assert.equal(enviados.find((e) => e.metodo === 'sendMessage')?.texto, 'No tienes citas pendientes.')
  })

  it('si la API no responde, le dice al paciente que no puede atenderle en vez de quedarse callado', async () => {
    const api = new ApiFalsa()
    api.conversacion = async () => {
      throw new Error('API caída')
    }
    const { t, enviados } = canal({ api })
    const avisos = console.warn
    console.warn = () => {}
    try {
      await t.bot.handleUpdate(mensaje('hola', {}, PACIENTE) as never)
    } finally {
      console.warn = avisos
    }
    const r = enviados.find((e) => e.metodo === 'sendMessage')
    assert.equal(r?.chatId, PACIENTE)
    assert.equal(r?.texto, crearNucleo().nucleo.textos.noDisponible)
  })

  it('dos pulsaciones seguidas de «Confirmar» reservan una vez y el mensaje se queda en «Cita confirmada»', async () => {
    const { t, api, enviados } = canal()
    // Con webhook, las actualizaciones se procesan a la vez: las dos pulsaciones llegan antes de que acabe la primera.
    await Promise.all([t.bot.handleUpdate(pulsacion(RESERVAR, 'q1') as never), t.bot.handleUpdate(pulsacion(RESERVAR, 'q2') as never)])
    assert.equal(api.tipos().filter((x) => x === 'cita_reservada').length, 1)
    const ediciones = enviados.filter((e) => e.metodo === 'editMessageText')
    assert.match(ediciones.at(-1)!.texto!, /^Cita confirmada/)
    assert.equal(enviados.filter((e) => e.metodo === 'answerCallbackQuery').length, 2, 'las dos pulsaciones dejan de girar')
  })

  it('el mismo botón se puede volver a pulsar cuando la primera pulsación ha terminado', async () => {
    const { t, enviados } = canal()
    await t.bot.handleUpdate(pulsacion('mis_citas', 'q1', 'Mis citas') as never)
    await t.bot.handleUpdate(pulsacion('mis_citas', 'q2', 'Mis citas') as never)
    assert.equal(enviados.filter((e) => e.metodo === 'editMessageText').length, 2)
  })

  it('con IA, muestra «escribiendo…» antes de responder', async () => {
    const { t, enviados } = canal({ modelo: new ModeloSimulado([texto('Tenemos huecos el lunes. ¿Te viene bien?')]) })
    await t.bot.handleUpdate(mensaje('¿tenéis hueco el lunes?', {}, PACIENTE) as never)
    const metodos = enviados.map((e) => e.metodo)
    const accion = enviados.find((e) => e.metodo === 'sendChatAction')
    assert.equal(accion?.payload.action, 'typing')
    assert.equal(accion?.chatId, PACIENTE)
    assert.ok(metodos.indexOf('sendChatAction') < metodos.indexOf('sendMessage'))
  })

  it('sin IA no muestra «escribiendo…» (la respuesta es inmediata)', async () => {
    const { t, enviados } = canal()
    await t.bot.handleUpdate(mensaje('hola', {}, PACIENTE) as never)
    assert.ok(!enviados.some((e) => e.metodo === 'sendChatAction'))
  })
})

describe('recordatorios por Telegram', () => {
  it('envía la salida al chat del paciente con sus botones', async () => {
    const { t, enviados } = canal()
    await t.enviarSalida(PACIENTE, { texto: 'Te recuerdo tu cita', botones: [[{ texto: 'Sí, allí estaré', accion: 'mantener:c1' }]] })
    const r = enviados.find((e) => e.metodo === 'sendMessage')!
    assert.equal(r.chatId, PACIENTE)
    assert.equal(r.texto, 'Te recuerdo tu cita')
    assert.ok(r.payload.reply_markup)
  })

  it('solo es definitivo que el paciente haya bloqueado el bot o que el chat ya no exista', () => {
    const rechazo = (codigo: number, descripcion: string) =>
      new GrammyError('rechazo', { ok: false, error_code: codigo, description: descripcion }, 'sendMessage', {})
    assert.equal(CanalTelegram.esRechazoDefinitivo(rechazo(403, 'Forbidden: bot was blocked by the user')), true)
    assert.equal(CanalTelegram.esRechazoDefinitivo(rechazo(400, 'Bad Request: chat not found')), true)
    // Un fallo nuestro (texto largo, botón mal formado) no se da por perdido: se reintenta cuando se arregle.
    assert.equal(CanalTelegram.esRechazoDefinitivo(rechazo(400, 'Bad Request: message is too long')), false)
    assert.equal(CanalTelegram.esRechazoDefinitivo(rechazo(429, 'Too Many Requests: retry after 5')), false)
    assert.equal(CanalTelegram.esRechazoDefinitivo(new Error('sin red')), false)
  })
})

describe('comandos de Telegram', () => {
  it('/citas muestra las citas pendientes del paciente', async () => {
    const { t, enviados } = canal()
    await t.bot.handleUpdate(mensaje('/citas', {}, PACIENTE) as never)
    assert.equal(enviados.find((e) => e.metodo === 'sendMessage')?.texto, 'No tienes citas pendientes.')
  })

  it('/ayuda muestra la bienvenida con el menú', async () => {
    const { t, enviados } = canal()
    await t.bot.handleUpdate(mensaje('/ayuda', {}, PACIENTE) as never)
    const r = enviados.find((e) => e.metodo === 'sendMessage')!
    assert.equal(r.texto, crearNucleo().nucleo.textos.bienvenida)
    assert.ok(r.payload.reply_markup)
  })

  it('registra el menú de comandos, con /devolver solo en el chat del operador', async () => {
    const { t, enviados } = canal()
    await t.registrarComandos()
    const llamadas = enviados.filter((e) => e.metodo === 'setMyCommands')
    const nombres = (e: Enviado) => (e.payload.commands as { command: string }[]).map((c) => c.command)
    const general = llamadas.find((e) => !e.payload.scope)!
    const operador = llamadas.find((e) => e.payload.scope)!
    assert.deepEqual(nombres(general), ['menu', 'citas', 'ayuda'])
    assert.deepEqual(operador.payload.scope, { type: 'chat', chat_id: OPERADOR })
    assert.ok(nombres(operador).includes('devolver'))
  })

  it('si Telegram rechaza el menú de comandos, no lanza', async () => {
    const { t } = canal({ fallan: ['setMyCommands'] })
    const avisos = console.warn
    console.warn = () => {}
    try {
      await t.registrarComandos()
    } finally {
      console.warn = avisos
    }
  })
})
