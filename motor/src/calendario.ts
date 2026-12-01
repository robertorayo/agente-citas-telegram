// Cita reservada lista para pintarla como tarjeta y guardarla en el calendario del paciente (archivo .ics, RFC 5545).
import type { Cita } from './api.js'

const LUGAR = 'Clínica Alba (centro ficticio)'
const EPOCA_SECUENCIA = Date.UTC(2020, 0, 1)

export interface TarjetaCita {
  servicio: string
  inicio: string
  fin: string
  /** Zona de la clínica: la tarjeta enseña las horas como las dice el asistente, esté donde esté el visitante. */
  zona: string
  lugar: string
  /** Contenido del archivo .ics de la cita. */
  ics: string
}

/** «2026-11-16T08:00:00Z» → «20261116T080000Z». Las horas van en UTC: cada calendario las pasa a su zona. */
function fechaIcs(iso: string): string {
  const fecha = new Date(iso)
  if (Number.isNaN(fecha.getTime())) throw new RangeError(`Fecha no válida: ${iso}`)
  return fecha.toISOString().replace(/\.\d{3}/, '').replace(/[-:]/g, '')
}

/** En los textos del .ics, «\», «;», «,» y los saltos de línea van escapados. */
function textoIcs(texto: string): string {
  return texto.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r\n|\r|\n/g, '\\n')
}

/** Ninguna línea del .ics puede pasar de 75 bytes: las largas siguen en la siguiente, que empieza por un espacio. */
function plegar(linea: string): string {
  const trozos: string[] = []
  let actual = ''
  let bytes = 0
  for (const caracter of linea) {
    const tam = Buffer.byteLength(caracter)
    // La primera línea admite 75 bytes; las siguientes, 74 más el espacio inicial.
    if (bytes + tam > (trozos.length ? 74 : 75)) {
      trozos.push(actual)
      actual = ''
      bytes = 0
    }
    actual += caracter
    bytes += tam
  }
  trozos.push(actual)
  return trozos.join('\r\n ')
}

export function ics(cita: Pick<Cita, 'id' | 'servicio' | 'inicio' | 'fin'>, ahora: Date): string {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Clinica Alba//Demo de citas//ES',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    // Mismo UID para la misma cita (también al cambiarla de hora) y SEQUENCE creciente: el calendario sustituye la
    // versión que ya tiene en vez de añadir otra. La secuencia son los segundos desde 2020: siempre crece y cabe en
    // los 32 bits que esperan los calendarios hasta 2088.
    `UID:cita-${cita.id}@clinica-alba.demo`,
    `SEQUENCE:${Math.max(0, Math.floor((ahora.getTime() - EPOCA_SECUENCIA) / 1000))}`,
    `DTSTAMP:${fechaIcs(ahora.toISOString())}`,
    `DTSTART:${fechaIcs(cita.inicio)}`,
    `DTEND:${fechaIcs(cita.fin)}`,
    `SUMMARY:${textoIcs(`${cita.servicio} · Clínica Alba`)}`,
    `LOCATION:${textoIcs(LUGAR)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ]
    .map(plegar)
    .join('\r\n')
    .concat('\r\n')
}

export function tarjeta(cita: Cita, ahora: Date, zona: string): TarjetaCita {
  return { servicio: cita.servicio, inicio: cita.inicio, fin: cita.fin, zona, lugar: LUGAR, ics: ics(cita, ahora) }
}
