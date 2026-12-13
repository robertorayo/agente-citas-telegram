// Tipos comunes a todos los canales: lo que entra (un texto o un botón) y lo que sale (texto y botones).
import type { Canal, Cita } from './api.js'

export interface Boton {
  texto: string
  /** Paso del flujo y datos elegidos, codificados (máx. 64 caracteres, el límite de Telegram). */
  accion: string
}

export interface Salida {
  texto: string
  /** Filas de botones. */
  botones: Boton[][]
  /** La cita que se acaba de reservar, para que el canal la muestre como tarjeta. */
  cita?: Cita
}

interface EntradaBase {
  canal: Canal
  chatId: number
  nombre: string
}

export type Entrada =
  | (EntradaBase & { tipo: 'texto'; texto: string })
  | (EntradaBase & { tipo: 'accion'; accion: string; etiqueta?: string })
  | (EntradaBase & { tipo: 'inicio' })

export interface Respuesta {
  /** null: no se responde (la conversación la lleva una persona). */
  salida: Salida | null
  traspasada?: boolean
  /** El chat ha superado un tope: lo que haya en `salida` no se ha guardado, así que el canal lo entrega por su cuenta. */
  topeSuperado?: boolean
}
