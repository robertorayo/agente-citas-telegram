import { ZodError } from 'zod'

/**
 * Un error, resumido para los logs: nombre, código (si lo trae), mensaje y el código de su causa. Nunca el objeto entero:
 * un error de Telegram lleva en `payload` el texto y el chat del paciente (o el secreto del webhook), y los logs de
 * Render no deben guardarlos.
 */
export function resumirError(e: unknown): string {
  if (!(e instanceof Error)) return 'error desconocido'
  // De zod solo la ruta y el tipo de fallo: según la versión y la regla, el mensaje puede citar el valor recibido.
  if (e instanceof ZodError) return `ZodError: ${e.issues.map((i) => `${i.path.map(String).join('.') || '(raíz)'} ${i.code}`).join(', ')}`
  // El mensaje de un JSON mal formado cita un trozo del texto recibido.
  if (e instanceof SyntaxError) return 'SyntaxError'
  const codigo = 'error_code' in e ? ` ${String(e.error_code)}` : 'estado' in e ? ` ${String(e.estado)}` : ''
  return `${e.name}${codigo}: ${e.message}${causa(e)}`
}

/**
 * El motivo real de un fallo de red va en la cadena de causas (grammY guarda `fetch failed` en `error`, y este, el
 * ECONNREFUSED en `cause`). Solo el primer código que aparezca, o el nombre de la última: la causa también podría traer
 * datos en su mensaje.
 */
function causa(e: Error): string {
  let actual: Error = e
  let ultimo: string | null = null
  for (let nivel = 0; nivel < 3; nivel++) {
    const c: unknown = actual.cause ?? ('error' in actual ? actual.error : undefined)
    if (!(c instanceof Error)) break
    if ('code' in c && typeof c.code === 'string') return ` (causa: ${c.code})`
    ultimo = c.name
    actual = c
  }
  return ultimo ? ` (causa: ${ultimo})` : ''
}
