// Recordatorios de cita: cada pocos minutos pregunta a la API qué recordatorios tocan y los envía.
//
// Los dispara el motor y no un cron de Laravel porque la API no habla con los canales, y así no hace falta abrir
// ninguna ruta pública nueva. Si el servicio se duerme (plan gratuito de Render), salen al despertar mientras la cita
// no haya empezado. Qué citas tocan y cuándo lo decide la API (App\Dominio\Recordatorios).
import type { Api, Cita } from './api.js'
import { resumirError } from './errores.js'
import { type MotorFlujos, PASO_RECORDATORIO } from './flujos/motor.js'
import type { Salida } from './tipos.js'

export const REVISAR_CADA_MS = 10 * 60 * 1000

type ApiRecordatorios = Pick<Api, 'recordatoriosPendientes' | 'marcarRecordatorio'>

export interface CanalRecordatorios {
  enviar(chatId: number, salida: Salida): Promise<void>
  /** El canal no lo entregará nunca (p. ej., el paciente ha bloqueado el bot): no se reintenta. */
  esDefinitivo(e: unknown): boolean
}

export class Recordador {
  private temporizador: NodeJS.Timeout | null = null
  private enCurso: Promise<void> | null = null
  private parado = false
  // Recordatorios ya entregados cuyo marcado en la API falló: no se reenvían, solo se reintenta marcarlos.
  // Clave: cita y hora, porque si la cita cambia de hora el aviso de la hora nueva sí tiene que salir.
  private sinMarcar = new Map<string, string>()

  constructor(
    private readonly api: ApiRecordatorios,
    private readonly flujos: MotorFlujos,
    private readonly canal: CanalRecordatorios,
    /** Avisa a los paneles: el recordatorio queda en la conversación. */
    private readonly alCambiar: (chatId: number) => void = () => {},
  ) {}

  arrancar(cadaMs = REVISAR_CADA_MS) {
    if (this.temporizador) return
    if (!this.flujos.flujo.pasos[PASO_RECORDATORIO]) {
      console.warn(`El flujo no tiene el paso «${PASO_RECORDATORIO}»: no se envían recordatorios`)
      return
    }
    void this.revisar()
    this.temporizador = setInterval(() => void this.revisar(), cadaMs)
    this.temporizador.unref()
  }

  /** Deja de revisar y espera a que acabe la vuelta en curso (al apagar). */
  async parar() {
    this.parado = true
    if (this.temporizador) clearInterval(this.temporizador)
    this.temporizador = null
    await this.enCurso
  }

  /** Envía los recordatorios que tocan. Si ya hay una vuelta en curso, espera a esa en vez de empezar otra. */
  revisar(): Promise<void> {
    this.enCurso ??= this.vuelta()
      .catch((e) => console.warn('No se pudieron revisar los recordatorios:', resumirError(e)))
      .finally(() => {
        this.enCurso = null
      })
    return this.enCurso
  }

  private async vuelta() {
    for (const cita of await this.api.recordatoriosPendientes()) {
      // Al apagar no se empiezan envíos nuevos: los que queden salen en la siguiente vuelta tras arrancar.
      if (this.parado) return
      try {
        await this.recordar(cita)
      } catch (e) {
        // Un recordatorio que falla no frena los demás; si sigue pendiente, sale en la siguiente vuelta.
        console.warn(`No se pudo completar el recordatorio de la cita ${cita.id}:`, resumirError(e))
      }
    }
  }

  private async recordar(cita: Cita) {
    const clave = `${cita.id}@${cita.inicio}`
    const yaEnviado = this.sinMarcar.get(clave)
    if (yaEnviado !== undefined) {
      await this.api.marcarRecordatorio(cita.chat_id, cita.id, { enviado: true, inicio: cita.inicio, texto: yaEnviado })
      this.sinMarcar.delete(clave)
      return
    }
    const salida = await this.flujos.recordatorio(cita.id, cita.chat_id)
    if (!salida) return
    try {
      await this.canal.enviar(cita.chat_id, salida)
    } catch (e) {
      if (!this.canal.esDefinitivo(e)) throw e
      await this.api.marcarRecordatorio(cita.chat_id, cita.id, { enviado: false, inicio: cita.inicio })
      return
    }
    this.sinMarcar.set(clave, salida.texto)
    await this.api.marcarRecordatorio(cita.chat_id, cita.id, { enviado: true, inicio: cita.inicio, texto: salida.texto })
    this.sinMarcar.delete(clave)
    this.alCambiar(cita.chat_id)
  }
}
