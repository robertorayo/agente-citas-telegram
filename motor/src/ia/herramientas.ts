// Herramientas que el modelo de IA puede usar. Cada una es una llamada a la API de Laravel.
//
// El modelo solo elige qué herramienta llamar y con qué datos. Quién es el paciente (chatId) lo pone el motor,
// nunca el modelo: así un mensaje manipulado no puede consultar ni cancelar citas de otra persona.
//
// Reservar, cambiar y cancelar no se hacen desde aquí: la herramienta comprueba que se puede y el paciente recibe un
// botón para confirmarlo. La operación solo ocurre cuando lo pulsa (una acción del flujo), así que un mensaje que
// engañe al modelo no puede reservar, mover ni anular nada por su cuenta.
import { z } from 'zod'
import { type Api, type CambioCita, type Cita, ErrorApi } from '../api.js'
import { fechaLegible } from '../flujos/motor.js'
import type { Consulta, Datos } from '../flujos/motor.js'
import type { DefinicionHerramienta } from './modelo.js'

export const DEFINICIONES: DefinicionHerramienta[] = [
  {
    name: 'listar_servicios',
    description: 'Devuelve los servicios de la clínica con su id y duración.',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'proximos_dias_libres',
    description: 'Próximos días laborables con huecos libres para un servicio.',
    parameters: { type: 'object', properties: { servicio_id: { type: 'integer' } }, required: ['servicio_id'] },
  },
  {
    name: 'consultar_huecos',
    description: 'Horas libres de un servicio en una fecha concreta.',
    parameters: {
      type: 'object',
      properties: { servicio_id: { type: 'integer' }, fecha: { type: 'string', description: 'Formato AAAA-MM-DD' } },
      required: ['servicio_id', 'fecha'],
    },
  },
  {
    name: 'reservar_cita',
    description:
      'Prepara la reserva de una cita y le muestra al usuario un botón para confirmarla. No la reserva: solo queda hecha si el usuario pulsa el botón.',
    parameters: {
      type: 'object',
      properties: {
        servicio_id: { type: 'integer' },
        fecha: { type: 'string', description: 'Formato AAAA-MM-DD' },
        hora: { type: 'string', description: 'Formato HH:MM, una de las horas libres' },
      },
      required: ['servicio_id', 'fecha', 'hora'],
    },
  },
  {
    name: 'mis_citas',
    description: 'Citas pendientes del usuario, con su id.',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'cambiar_cita',
    description:
      'Prepara el cambio de día u hora de una cita del usuario, en el mismo servicio, y le muestra un botón para confirmarlo. Úsala en vez de cancelar y reservar. No la cambia: solo queda hecho si el usuario pulsa el botón.',
    parameters: {
      type: 'object',
      properties: {
        cita_id: { type: 'integer' },
        fecha: { type: 'string', description: 'Formato AAAA-MM-DD' },
        hora: { type: 'string', description: 'Formato HH:MM, una de las horas libres' },
      },
      required: ['cita_id', 'fecha', 'hora'],
    },
  },
  {
    name: 'cancelar_cita',
    description:
      'Prepara la cancelación de una cita del usuario y le muestra un botón para confirmarla. No la cancela: solo queda hecho si el usuario pulsa el botón.',
    parameters: { type: 'object', properties: { cita_id: { type: 'integer' } }, required: ['cita_id'] },
  },
  {
    name: 'pasar_a_humano',
    description:
      'Pasa la conversación a una persona del centro. Úsala si el usuario lo pide, si no puedes resolver su petición o si la consulta no es sobre citas.',
    parameters: { type: 'object', properties: { motivo: { type: 'string' } }, required: ['motivo'] },
  },
]

export interface ContextoHerramientas {
  chatId: number
  /** Motivo, si el modelo ha pedido pasar a una persona. */
  traspaso: string | null
  /** Lo último que la IA consultó o propuso: el motor lo ofrece como botones junto a la respuesta. */
  consulta?: Consulta | null
}

const id = z.coerce.number().int().positive()
const Argumentos = {
  proximos_dias_libres: z.object({ servicio_id: id }),
  consultar_huecos: z.object({ servicio_id: id, fecha: z.string() }),
  reservar_cita: z.object({ servicio_id: id, fecha: z.string(), hora: z.string() }),
  cambiar_cita: z.object({ cita_id: id, fecha: z.string(), hora: z.string() }),
  cancelar_cita: z.object({ cita_id: id }),
  pasar_a_humano: z.object({ motivo: z.string().optional() }),
}

/** Los argumentos que manda el modelo no cumplen el esquema de la herramienta. */
class ArgumentosNoValidos extends Error {}

function leer<T>(esquema: z.ZodType<T>, args: Record<string, unknown>): T {
  const r = esquema.safeParse(args)
  if (!r.success) throw new ArgumentosNoValidos()
  return r.data
}

type ApiHerramientas = Pick<Api, 'servicios' | 'diasLibres' | 'huecos' | 'citas'>

/** Lo que recibe el modelo cuando propone una operación: aún no está hecha. */
function propuesta(resumen: string) {
  return {
    pendiente_de_confirmar: true,
    resumen,
    aviso: 'Aún no está hecho. El usuario tiene que pulsar el botón de confirmar que se le muestra debajo de tu respuesta.',
  }
}

/** Comprueba que la hora sigue libre ese día para ese servicio y devuelve la fecha (de la API) y la hora codificadas. */
async function huecoLibre(
  api: ApiHerramientas,
  servicioId: number,
  fecha: string,
  hora: string,
  cambio?: CambioCita,
): Promise<{ datos: Datos; dia: string }> {
  const r = await api.huecos(servicioId, fecha, cambio)
  const d = r.dia.fecha.replaceAll('-', '')
  // Las horas de la lista ya vienen en HH:MM: si está en ella, la hora es válida.
  if (!r.horas.includes(hora) || !/^\d{8}$/.test(d)) {
    throw new ErrorApi(422, 'Esa hora no está libre. Consulta las horas libres y propón otra.')
  }
  return { datos: { d, h: hora.replace(':', '') }, dia: fechaLegible(d) }
}

/** Una cita pendiente del propio paciente (el chatId lo pone el motor). */
async function citaPropia(api: ApiHerramientas, chatId: number, citaId: number): Promise<Cita> {
  const cita = (await api.citas(chatId)).find((c) => c.id === citaId)
  if (!cita) throw new ErrorApi(422, 'No encuentro esa cita entre tus citas pendientes.')
  return cita
}

/** Ejecuta una herramienta y devuelve un resultado serializable. Nunca lanza: los errores vuelven al modelo. */
export async function ejecutar(api: ApiHerramientas, ctx: ContextoHerramientas, nombre: string, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  try {
    switch (nombre) {
      case 'listar_servicios': {
        const servicios = await api.servicios()
        ctx.consulta = { de: 'servicios', datos: {} }
        return { servicios }
      }
      case 'proximos_dias_libres': {
        const a = leer(Argumentos.proximos_dias_libres, args)
        const dias = await api.diasLibres(a.servicio_id)
        ctx.consulta = { de: 'dias_libres', datos: { s: a.servicio_id } }
        return { dias }
      }
      case 'consultar_huecos': {
        const a = leer(Argumentos.consultar_huecos, args)
        const r = await api.huecos(a.servicio_id, a.fecha)
        // La fecha se toma de la respuesta de la API, no de lo que escribió el modelo.
        const d = r.dia.fecha.replaceAll('-', '')
        ctx.consulta = /^\d{8}$/.test(d) ? { de: 'huecos', datos: { s: a.servicio_id, d } } : null
        return { fecha: r.dia.texto, horas: r.horas }
      }
      case 'reservar_cita': {
        const a = leer(Argumentos.reservar_cita, args)
        const servicio = (await api.servicios()).find((s) => s.id === a.servicio_id)
        if (!servicio) throw new ErrorApi(422, 'Ese servicio no existe.')
        const { datos, dia } = await huecoLibre(api, a.servicio_id, a.fecha, a.hora)
        ctx.consulta = { confirmar: 'reservar', datos: { s: a.servicio_id, ...datos } }
        return propuesta(`${servicio.nombre}, ${dia} a las ${a.hora}`)
      }
      case 'mis_citas': {
        const citas = (await api.citas(ctx.chatId)).map((c) => ({ id: c.id, cita: c.texto }))
        ctx.consulta = { de: 'mis_citas', datos: {} }
        return { citas }
      }
      case 'cambiar_cita': {
        const a = leer(Argumentos.cambiar_cita, args)
        const cita = await citaPropia(api, ctx.chatId, a.cita_id)
        const { datos, dia } = await huecoLibre(api, cita.servicio_id, a.fecha, a.hora, { chatId: ctx.chatId, citaId: cita.id })
        ctx.consulta = { confirmar: 'cambiar', datos: { c: cita.id, ...datos } }
        return propuesta(`${cita.texto} pasa al ${dia} a las ${a.hora}`)
      }
      case 'cancelar_cita': {
        const a = leer(Argumentos.cancelar_cita, args)
        const cita = await citaPropia(api, ctx.chatId, a.cita_id)
        ctx.consulta = { confirmar: 'cancelar', datos: { c: cita.id } }
        return propuesta(`cancelar ${cita.texto}`)
      }
      case 'pasar_a_humano': {
        const a = leer(Argumentos.pasar_a_humano, args)
        ctx.traspaso = (a.motivo || 'Solicitado por el asistente').slice(0, 300)
        return { ok: true }
      }
      default:
        return { error: `La herramienta ${nombre} no existe.` }
    }
  } catch (e) {
    // Lo consultado antes ya no es lo último que ha visto el modelo: sin botones de esa consulta.
    ctx.consulta = null
    if (e instanceof ErrorApi && e.estado < 500) return { error: e.message }
    if (e instanceof ArgumentosNoValidos) return { error: 'Datos no válidos para esta herramienta.' }
    throw e
  }
}
