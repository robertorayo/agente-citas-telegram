import { useState } from 'react'
import { api } from '../api'
import { useContador } from '../useContador'
import { useSondeo } from '../useSondeo'

const periodos: [number, string][] = [
  [24, '24 h'],
  [24 * 7, '7 días'],
  [24 * 30, '30 días'],
]

const nombresHerramienta: Record<string, string> = {
  listar_servicios: 'Listar servicios',
  proximos_dias_libres: 'Días libres',
  consultar_huecos: 'Consultar huecos',
  reservar_cita: 'Reservar',
  mis_citas: 'Mis citas',
  cancelar_cita: 'Cancelar',
  pasar_a_humano: 'Pasar a una persona',
}

const ms = (v: number | null) => (v === null ? '—' : v >= 1000 ? `${(v / 1000).toFixed(1)} s` : `${v} ms`)
const pct = (v: number | null) => (v === null ? '—' : `${(v * 100).toFixed(1)} %`)

// Color de cada grupo de cifras: neutros cálidos, y el terracota solo para lo que pide atención.
const acentos = {
  actividad: 'bg-noche',
  citas: 'bg-texto-2',
  ia: 'bg-[#cbbca9]',
  atencion: 'bg-acento',
} as const
type Acento = keyof typeof acentos

export function Metricas() {
  const [horas, setHoras] = useState(24)
  return <Panel key={horas} horas={horas} alCambiar={setHoras} />
}

// Con `key={horas}`, cada periodo monta su propio sondeo: pide los datos al momento y una respuesta del periodo
// anterior que llegue tarde no puede pisar la del nuevo.
function Panel({ horas, alCambiar }: { horas: number; alCambiar: (h: number) => void }) {
  const { datos: m, error } = useSondeo(() => api.metricas(horas), 15000)

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-serif text-2xl">Métricas del servicio</h2>
        <div className="caja flex gap-1 rounded-[10px] p-1" role="group" aria-label="Periodo">
          {periodos.map(([valor, texto]) => (
            <button
              key={valor}
              aria-pressed={horas === valor}
              onClick={() => alCambiar(valor)}
              className={`rounded-md px-3.5 py-1 text-sm transition-colors duration-300 ${
                horas === valor ? 'bg-noche text-sobre-noche' : 'text-texto-2 hover:text-tinta'
              }`}
            >
              {texto}
            </button>
          ))}
        </div>
      </div>
      {error && <p className="text-sm text-acento-hover" role="alert">{error.message}</p>}

      <Grupo titulo="Actividad" acento="actividad">
        <Dato titulo="Conversaciones activas" valor={m?.conversaciones_activas} acento="actividad" i={0} />
        <Dato titulo="Conversaciones nuevas" valor={m?.conversaciones_nuevas} acento="actividad" i={1} />
        <Dato titulo="Mensajes de usuarios" valor={m?.mensajes_de_usuarios} acento="actividad" i={2} />
        <Dato
          titulo="Por canal"
          valor={m ? `${m.por_canal.telegram ?? 0} Telegram · ${m.por_canal.web ?? 0} web` : undefined}
          acento="actividad"
          i={3}
          pequeno
        />
      </Grupo>

      <Grupo titulo="Citas y traspasos" acento="citas">
        <Dato titulo="Citas reservadas" valor={m?.citas_reservadas} acento="citas" i={0} />
        <Dato titulo="Citas canceladas" valor={m?.citas_canceladas} acento="citas" i={1} />
        <Dato titulo="Pasadas a una persona" valor={m?.traspasos} acento="citas" i={2} />
        <Dato titulo="Mensajes de operador" valor={m?.mensajes_de_operador} acento="citas" i={3} />
      </Grupo>

      <Grupo titulo="Inteligencia artificial" acento="ia">
        <Dato titulo="Respuestas" valor={m?.ia.respuestas} acento="ia" i={0} />
        <Dato
          titulo="Tasa de fallo"
          valor={m ? pct(m.ia.tasa_de_fallo) : undefined}
          acento={m && m.ia.fallos > 0 ? 'atencion' : 'ia'}
          alerta={Boolean(m && m.ia.fallos > 0)}
          i={1}
        />
        <Dato titulo="Tiempo medio" valor={m ? ms(m.ia.ms_media) : undefined} acento="ia" i={2} />
        <Dato titulo="Tiempo p95" valor={m ? ms(m.ia.ms_p95) : undefined} acento="ia" i={3} />
      </Grupo>

      <div className="grid gap-4 lg:grid-cols-2">
        <Lista
          titulo="Herramientas usadas por la IA"
          acento="ia"
          filas={m ? Object.entries(m.ia.herramientas).map(([k, v]) => [nombresHerramienta[k] ?? k, v]) : null}
        />
        <Lista
          titulo="Guardarraíles"
          acento="atencion"
          filas={
            m
              ? [
                  ['Posibles urgencias', m.avisos.urgencias],
                  ['Consejos médicos rechazados', m.avisos.consejo_medico_rechazado],
                  ['Límite de mensajes superado', m.avisos.limite_superado],
                  ['Respuestas de la IA recortadas', m.ia.cortadas],
                ]
              : null
          }
        />
      </div>
      {m?.eventos_truncados && (
        <p className="text-xs text-texto-2">Hay muchos eventos en este periodo: las cifras cuentan los más recientes.</p>
      )}
    </section>
  )
}

function Grupo({ titulo, acento, children }: { titulo: string; acento: Acento; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="mb-2.5 flex items-center gap-2 text-sm text-texto-2">
        <span className={`h-1.5 w-5 rounded-full ${acentos[acento]}`} />
        {titulo}
      </h3>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{children}</div>
    </div>
  )
}

interface PropsDato {
  titulo: string
  valor: number | string | undefined
  acento: Acento
  i: number
  alerta?: boolean
  pequeno?: boolean
}

function Dato({ titulo, valor, acento, i, alerta, pequeno }: PropsDato) {
  const numero = useContador(typeof valor === 'number' ? valor : undefined)
  const mostrado = typeof valor === 'number' ? numero : valor
  return (
    <div
      className={`caja relative animate-brotar overflow-hidden rounded-2xl p-4 ${
        alerta ? 'ring-2 ring-acento' : ''
      }`}
      style={{ animationDelay: `${i * 60}ms` }}
    >
      <span
        aria-hidden="true"
        className={`absolute inset-x-0 top-0 h-1 ${acentos[acento]}`}
      />
      <p className="text-sm text-texto-2">{titulo}</p>
      <p className={`mt-1 font-medium tabular-nums ${pequeno ? 'text-lg leading-9' : 'text-3xl'}`}>
        {mostrado ?? '—'}
      </p>
    </div>
  )
}

function Lista({ titulo, acento, filas }: { titulo: string; acento: Acento; filas: [string, number][] | null }) {
  const maximo = Math.max(1, ...(filas ?? []).map(([, v]) => v))
  return (
    <div className="caja rounded-2xl p-5">
      <h3 className="mb-4 font-serif text-lg">{titulo}</h3>
      {filas?.length === 0 && <p className="text-sm text-texto-3">Sin datos en este periodo.</p>}
      <ul className="flex flex-col gap-3 text-sm">
        {filas?.map(([nombre, valor], i) => (
          <li key={nombre} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1.5">
            <span>{nombre}</span>
            <span className="font-mono text-texto-2">{valor}</span>
            <span className="col-span-2 h-2 overflow-hidden rounded-full bg-luz">
              <span
                className={`block h-2 origin-left animate-crecer rounded-full ${acentos[acento]} transition-[width] duration-700 ease-suave`}
                style={{ width: `${(valor / maximo) * 100}%`, animationDelay: `${i * 80}ms` }}
              />
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
