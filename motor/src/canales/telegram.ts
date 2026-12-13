// Canal de Telegram (grammY).
//
// Traduce los mensajes y los botones de Telegram a entradas del núcleo, y sus salidas a mensajes con teclado.
// También es el canal del operador: recibe los avisos de traspaso y puede contestar respondiendo a ellos.
import { Bot, GrammyError, InlineKeyboard, type Context } from 'grammy'
import type { Update } from 'grammy/types'
import { ErrorApi, type Api } from '../api.js'
import { resumirError } from '../errores.js'
import type { Aviso, AvisosProceso, Nucleo } from '../nucleo.js'
import type { Boton, Respuesta, Salida } from '../tipos.js'

export const FIRMA_OPERADOR = '— Equipo de la clínica'
export const TEXTO_COMO_DEVOLVER =
  'Para devolver una conversación al asistente, responde a su aviso (mantén pulsado el aviso y elige «Responder») ' +
  'con /devolver. También puedes hacerlo desde el panel.'
export const TEXTO_FALLO_OPERADOR = 'No se ha podido enviar por un problema técnico. Inténtalo de nuevo o hazlo desde el panel.'
const NOMBRE_CANAL = { telegram: 'Telegram', web: 'chat web' } as const
// Telegram quita el «escribiendo…» a los 5 segundos: se repite antes mientras la IA sigue pensando.
const REPETIR_ESCRIBIENDO_MS = 4_000

const COMANDOS = [
  { command: 'menu', description: 'Ver el menú' },
  { command: 'citas', description: 'Ver mis citas pendientes' },
  { command: 'ayuda', description: 'Cómo usar el asistente' },
]
const COMANDOS_OPERADOR = [...COMANDOS, { command: 'devolver', description: 'Devolver al asistente (respondiendo a su aviso)' }]

// Marca que llevan los avisos al operador para saber a qué conversación responde.
// Solo vale al final del aviso: el nombre o el mensaje del paciente podrían incluir un «#c...» falso.
export const MARCA_CONVERSACION = /#c(-?\d+)\s*$/

export function textoAviso(aviso: Aviso, urlPanel = ''): string {
  const lineas = [
    '🔔 Conversación pasada a una persona',
    `Paciente: ${aviso.nombre} (${NOMBRE_CANAL[aviso.canal]})`,
    `Motivo: ${aviso.motivo}`,
  ]
  if (aviso.ultimo) lineas.push(`Último mensaje: «${aviso.ultimo.slice(0, 300)}»`)
  lineas.push('', 'Responde a este mensaje para contestarle, o responde /devolver para devolverlo al asistente.')
  if (urlPanel) lineas.push(`Panel: ${urlPanel}`)
  lineas.push(`#c${aviso.chatId}`)
  return lineas.join('\n')
}

export function teclado(botones: Boton[][]): InlineKeyboard | undefined {
  if (botones.length === 0) return undefined
  return InlineKeyboard.from(botones.map((fila) => fila.map((b) => InlineKeyboard.text(b.texto, b.accion))))
}

const nombreDe = (ctx: Context) =>
  [ctx.from?.first_name, ctx.from?.last_name].filter(Boolean).join(' ') || 'Sin nombre'

export interface OpcionesTelegram {
  token: string
  operadorChatId: number | null
  urlPanel: string
}

export class CanalTelegram {
  readonly bot: Bot
  private readonly tareas = new Set<Promise<void>>()
  // Mensajes cuyo botón se está procesando. Con webhook, dos pulsaciones seguidas se procesan a la vez y la segunda
  // (p. ej., un segundo «Confirmar») fallaría y taparía el resultado de la primera.
  private readonly pulsando = new Set<string>()

  constructor(
    private readonly nucleo: Nucleo,
    private readonly api: Pick<Api, 'mensajeOperador' | 'devolver' | 'guardarMensaje'>,
    private readonly opciones: OpcionesTelegram,
  ) {
    this.bot = new Bot(opciones.token)
    this.conectarOperador()
    this.registrar()
  }

  private conectarOperador() {
    const operador = this.opciones.operadorChatId
    if (!operador) return
    this.nucleo.avisarOperador = async (aviso) => {
      await this.bot.api.sendMessage(operador, textoAviso(aviso, this.opciones.urlPanel))
    }
    this.nucleo.alertarOperador = async (texto) => {
      await this.bot.api.sendMessage(operador, texto)
    }
  }

  private async enviar(chatId: number, salida: Salida) {
    await this.bot.api.sendMessage(chatId, salida.texto, { reply_markup: teclado(salida.botones) })
  }

  /**
   * Procesa una entrada mostrando «escribiendo…» si el núcleo avisa de que va a la IA. Se deja de repetir antes de
   * enviar la respuesta: si no, un aviso tardío dejaría «escribiendo…» visible después del mensaje.
   */
  private async procesarEscribiendo(chatId: number, procesar: (avisos: AvisosProceso) => Promise<Respuesta>): Promise<Respuesta> {
    let repetir: NodeJS.Timeout | undefined
    const escribiendo = () => void this.bot.api.sendChatAction(chatId, 'typing').catch(() => {})
    try {
      return await procesar({
        pensando: () => {
          if (repetir) return
          escribiendo()
          repetir = setInterval(escribiendo, REPETIR_ESCRIBIENDO_MS)
        },
      })
    } finally {
      clearInterval(repetir)
    }
  }

  /** Publica el menú de comandos de Telegram. Si falla, el bot funciona igual: solo no se ve el menú. */
  async registrarComandos() {
    try {
      await this.bot.api.setMyCommands(COMANDOS)
      const operador = this.opciones.operadorChatId
      if (operador) await this.bot.api.setMyCommands(COMANDOS_OPERADOR, { scope: { type: 'chat', chat_id: operador } })
    } catch (e) {
      console.warn('No se pudo registrar el menú de comandos de Telegram:', resumirError(e))
    }
  }

  private registrar() {
    // bot.catch solo actúa con long polling; con webhook (handleUpdate) el error se perdería. El errorBoundary vale para
    // los dos: sin él, si la API no responde, el paciente se queda sin respuesta y sin saber por qué.
    const bot = this.bot.errorBoundary(async (err) => {
      console.warn('Error atendiendo una actualización de Telegram:', resumirError(err.error))
      const ctx = err.ctx
      const texto = this.nucleo.textos.noDisponible
      if (ctx.callbackQuery) await ctx.answerCallbackQuery(texto).catch(() => {})
      else if (ctx.chat?.type === 'private') await ctx.reply(texto).catch(() => {})
    })
    // Red de seguridad para long polling: sin un manejador propio, grammY detiene el bot ante un error que se escape.
    this.bot.catch((err) => console.warn('Error sin atender en Telegram:', resumirError(err.error)))
    const operador = this.opciones.operadorChatId
    // Solo chats privados: en un grupo todos compartirían las mismas citas.
    const privado = bot.chatType('private')

    // El operador responde a un aviso desde su Telegram: se reenvía al paciente por el mismo camino que el panel.
    privado.on('message:text').filter(
      (ctx) => {
        const r = ctx.message.reply_to_message
        return Boolean(operador && ctx.chat.id === operador && r?.from?.is_bot && r.text && MARCA_CONVERSACION.test(r.text))
      },
      async (ctx) => {
        const chatId = Number(MARCA_CONVERSACION.exec(ctx.message.reply_to_message!.text!)![1])
        try {
          if (ctx.message.text.trim().toLowerCase() === '/devolver') {
            await this.api.devolver(chatId)
            await ctx.reply('Hecho: la conversación vuelve al asistente.')
          } else {
            await this.api.mensajeOperador(chatId, ctx.message.text)
            await ctx.reply('Enviado ✓')
          }
        } catch (e) {
          console.warn('No se pudo atender la respuesta del operador:', resumirError(e))
          // Los 422 de la API son textos pensados para mostrarse (p. ej., que la conversación ya no la lleva una persona);
          // el resto (red, 5xx, un 401 por un token mal puesto) podría enseñar detalles internos.
          const explicable = e instanceof ErrorApi && e.estado === 422
          await ctx.reply(explicable ? `No se ha podido: ${e.message}` : TEXTO_FALLO_OPERADOR)
        }
      },
    )

    // El operador escribe /devolver sin responder a ningún aviso: no se sabe qué conversación devolver, así que se
    // le explica cómo hacerlo en vez de tratarlo como un mensaje más (que se quedaría sin respuesta).
    privado.command('devolver', async (ctx, next) => {
      if (!operador || ctx.chat.id !== operador) return next()
      await ctx.reply(TEXTO_COMO_DEVOLVER)
    })

    privado.command(['start', 'menu', 'ayuda'], async (ctx) => {
      const r = await this.nucleo.procesar({ tipo: 'inicio', canal: 'telegram', chatId: ctx.chat.id, nombre: nombreDe(ctx) })
      if (r.salida) await ctx.reply(r.salida.texto, { reply_markup: teclado(r.salida.botones) })
    })

    privado.command('citas', async (ctx) => {
      const accion = this.nucleo.flujos.accionDe('mis_citas')
      const r = accion
        ? await this.nucleo.procesar({ tipo: 'accion', canal: 'telegram', chatId: ctx.chat.id, nombre: nombreDe(ctx), accion, etiqueta: '/citas' })
        : { salida: this.nucleo.bienvenida() } // un flujo sin lista de citas: se muestra el menú
      if (r.salida) await ctx.reply(r.salida.texto, { reply_markup: teclado(r.salida.botones) })
    })

    privado.on('message:text', async (ctx) => {
      const entrada = { tipo: 'texto', canal: 'telegram', chatId: ctx.chat.id, nombre: nombreDe(ctx), texto: ctx.message.text } as const
      const r = await this.procesarEscribiendo(ctx.chat.id, (avisos) => this.nucleo.procesar(entrada, avisos))
      if (r.salida) await ctx.reply(r.salida.texto, { reply_markup: teclado(r.salida.botones) })
    })

    privado.on('message', (ctx) => ctx.reply(this.nucleo.textos.soloTexto, { reply_markup: teclado(this.nucleo.flujos.menu()) }))

    bot.on('callback_query:data', async (ctx) => {
      const mensaje = ctx.callbackQuery.message
      if (!mensaje || mensaje.chat.type !== 'private') return ctx.answerCallbackQuery()
      const clave = `${mensaje.chat.id}:${mensaje.message_id}`
      if (this.pulsando.has(clave)) return ctx.answerCallbackQuery()
      this.pulsando.add(clave)
      try {
        // El texto del botón pulsado, para guardarlo en el historial («[Fisioterapia (45 min)]»).
        const etiqueta = mensaje.reply_markup?.inline_keyboard.flat().find((b) => 'callback_data' in b && b.callback_data === ctx.callbackQuery.data)?.text
        const r = await this.nucleo.procesar({
          tipo: 'accion', canal: 'telegram', chatId: mensaje.chat.id, nombre: nombreDe(ctx), accion: ctx.callbackQuery.data, etiqueta,
        })
        if (r.salida) {
          try {
            // Al navegar por los botones se edita el mismo mensaje, como en un menú.
            await ctx.editMessageText(r.salida.texto, { reply_markup: teclado(r.salida.botones) })
          } catch {
            await ctx.reply(r.salida.texto, { reply_markup: teclado(r.salida.botones) }) // p. ej., mensaje demasiado antiguo
          }
        }
        await ctx.answerCallbackQuery().catch(() => {})
      } finally {
        this.pulsando.delete(clave)
      }
    })
  }

  /** Envía una salida del núcleo a un chat sin que el paciente haya escrito (p. ej., un recordatorio). */
  async enviarSalida(chatId: number, salida: Salida) {
    await this.enviar(chatId, salida)
  }

  /**
   * Telegram no lo entregará nunca, por mucho que se reintente: el paciente ha bloqueado el bot o el chat ya no existe.
   * Otros 400 (texto demasiado largo, un botón mal formado) son fallos nuestros: no se dan por perdidos.
   */
  static esRechazoDefinitivo(e: unknown): boolean {
    if (!(e instanceof GrammyError)) return false
    return e.error_code === 403 || (e.error_code === 400 && /chat not found|user is deactivated/i.test(e.description))
  }

  /** Mensaje de un operador (desde el panel o desde su Telegram) para un paciente de Telegram. */
  async entregarOperador(chatId: number, texto: string) {
    await this.bot.api.sendMessage(chatId, `${texto}\n\n${FIRMA_OPERADOR}`)
  }

  /** La conversación vuelve al asistente: se avisa al paciente (el texto ya está guardado) con el menú. */
  async entregarDevuelta(chatId: number, texto: string) {
    await this.enviar(chatId, { texto, botones: this.nucleo.flujos.menu() })
  }

  /** Procesa una actualización del webhook sin hacer esperar a Telegram. Los errores se registran y no tumban nada. */
  procesarEnSegundoPlano(actualizacion: object) {
    const tarea = this.bot
      .handleUpdate(actualizacion as Update)
      .catch((e) => console.warn('Error procesando una actualización de Telegram:', resumirError(e)))
    this.tareas.add(tarea)
    void tarea.finally(() => this.tareas.delete(tarea))
  }

  /** Espera a las actualizaciones en curso (al apagar). */
  async esperarTareas() {
    await Promise.allSettled([...this.tareas])
  }

  static esRechazo(e: unknown): boolean {
    return e instanceof GrammyError
  }
}
