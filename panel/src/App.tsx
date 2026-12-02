import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { api, demo, ErrorApi, token } from './api'
import { Auditoria } from './componentes/Auditoria'
import { Chat } from './componentes/Chat'
import { Citas } from './componentes/Citas'
import { ListaConversaciones } from './componentes/ListaConversaciones'
import { Metricas } from './componentes/Metricas'
import { Tarjetas } from './componentes/Tarjetas'
import { useCambios, useConexionEnVivo } from './enVivo'
import { useSondeo } from './useSondeo'

type Vista = 'conversaciones' | 'citas' | 'metricas' | 'auditoria'

export default function App() {
  const [conectado, setConectado] = useState(Boolean(token.leer()) || demo.activo())
  return (
    <>
      {conectado ? (
        <Panel
          alSalir={() => {
            token.borrar()
            demo.salir()
            setConectado(false)
          }}
        />
      ) : (
        <Acceso alEntrar={() => setConectado(true)} />
      )}
    </>
  )
}

function Acceso({ alEntrar }: { alEntrar: () => void }) {
  const [valor, setValor] = useState('')
  const [error, setError] = useState('')
  const [cargando, setCargando] = useState(false)

  async function entrarDemo() {
    setCargando(true)
    setError('')
    try {
      await demo.entrar()
      try {
        await api.resumen()
      } catch (err) {
        // La sesión del chat guardada ya no existe en el servidor (y `pedir` la ha olvidado): se crea otra.
        if (!(err instanceof ErrorApi && err.status === 401)) throw err
        await demo.entrar()
      }
      alEntrar()
    } catch (err) {
      demo.salir()
      setError((err as Error).message)
    } finally {
      setCargando(false)
    }
  }

  // Desde la web de la clínica se llega con /panel/?demo y se entra directamente en modo demo.
  const auto = useRef(false)
  useEffect(() => {
    if (auto.current || !new URLSearchParams(location.search).has('demo')) return
    auto.current = true
    history.replaceState(null, '', location.pathname)
    void entrarDemo()
  })

  async function entrar(e: React.FormEvent) {
    e.preventDefault()
    setCargando(true)
    token.guardar(valor.trim())
    try {
      await api.resumen()
      alEntrar()
    } catch (err) {
      token.borrar()
      setError(err instanceof ErrorApi && err.status === 401 ? 'Clave incorrecta.' : (err as Error).message)
    } finally {
      setCargando(false)
    }
  }

  return (
    // Fondo oscuro con la luz del amanecer, como el inicio de la web.
    <main className="grid min-h-screen place-items-center bg-noche bg-[radial-gradient(ellipse_at_15%_100%,rgb(246_182_108/0.22),transparent_60%)] px-4">
      <form onSubmit={entrar} className="w-full max-w-sm animate-brotar rounded-[20px] bg-tarjeta p-8 shadow-[0_24px_60px_rgb(0_0_0/0.35)]">
        <Marca />
        <h1 className="mt-7 font-serif text-3xl leading-tight">Panel de recepción</h1>
        <div className="mt-5 rounded-2xl bg-luz p-4">
          <p className="text-sm text-texto-2">
            ¿Vienes de la web? Entra sin clave: verás tu propia conversación del chat y podrás contestarte como si
            fueras el equipo de recepción.
          </p>
          <button
            type="button"
            onClick={entrarDemo}
            disabled={cargando}
            className="mt-3 w-full rounded-[10px] bg-acento py-2.5 font-medium text-white transition-colors hover:bg-acento-hover disabled:opacity-50"
          >
            Entrar en modo demo
          </button>
        </div>
        <p className="mt-6 text-sm text-texto-2">O, si eres del equipo, introduce la clave del panel.</p>
        <label className="mt-3 block text-sm font-medium" htmlFor="clave">Clave</label>
        <input
          id="clave"
          type="password"
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          className="mt-1.5 w-full rounded-[10px] border border-texto-3 bg-tarjeta px-3.5 py-2.5 transition outline-none focus:border-acento focus:ring-4 focus:ring-acento/15"
        />
        {error && <p className="mt-2 text-sm text-acento-hover" role="alert">{error}</p>}
        <button
          disabled={!valor || cargando}
          className="mt-4 w-full rounded-[10px] border border-tinta/20 py-2.5 font-medium transition-colors enabled:hover:bg-noche enabled:hover:text-sobre-noche disabled:opacity-45"
        >
          {cargando ? 'Comprobando…' : 'Entrar con clave'}
        </button>
      </form>
    </main>
  )
}

// El mismo logo que la cabecera de la web: el sol que asoma por el horizonte. La línea del horizonte va clara sobre
// fondo oscuro y oscura sobre claro, por eso va en línea y no carga public/favicon.svg: si cambia uno, cambia el otro.
function Marca({ sobreNoche = false }: { sobreNoche?: boolean }) {
  return (
    <a href="/" className="flex items-center gap-2.5" title="Ir a la web de la clínica">
      <svg viewBox="0 0 28 28" className="size-7 shrink-0" aria-hidden="true">
        <path d="M4 20a10 10 0 0 1 20 0Z" fill="#f6b66c" />
        <path d="M2 22.5h24" stroke={sobreNoche ? '#f3ede4' : '#1d1915'} strokeWidth="1.5" strokeLinecap="round" />
        <path d="M13 11h2v3h3v2h-3v3h-2v-3h-3v-2h3z" fill="#1d1915" />
      </svg>
      <span className="font-semibold">Clínica Alba</span>
      <span
        className={`rounded-md border px-1.5 font-mono text-xs ${
          sobreNoche ? 'border-sobre-noche/25 text-sobre-noche-2' : 'border-tinta/20 text-texto-2'
        }`}
      >
        demo
      </span>
    </a>
  )
}

function Panel({ alSalir }: { alSalir: () => void }) {
  const [vista, setVista] = useState<Vista>('conversaciones')
  const [seleccionada, setSeleccionada] = useState<number | null>(null)
  const salud = useSondeo(api.salud, 15000)
  const resumen = useSondeo(api.resumen, 4000)
  const conversaciones = useSondeo(api.conversaciones, 4000)
  const enVivo = useConexionEnVivo()
  useCambios(() => {
    conversaciones.refrescar()
    resumen.refrescar()
  })

  const sinPermiso = resumen.error instanceof ErrorApi && resumen.error.status === 401
  useEffect(() => {
    if (sinPermiso) alSalir()
  }, [sinPermiso, alSalir])

  return (
    <main className="mx-auto flex min-h-screen max-w-7xl flex-col gap-5 px-4 py-5 sm:px-6">
      <header className="flex animate-brotar flex-wrap items-center justify-between gap-3 rounded-2xl bg-noche px-5 py-3 text-sobre-noche">
        <Marca sobreNoche />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <Estado activo={enVivo} texto="En vivo" />
          <Estado activo={salud.datos?.telegram} texto="Telegram" />
          <Estado activo={salud.datos?.ia} texto="IA" />
          <button
            onClick={alSalir}
            className="rounded-[10px] border border-sobre-noche/30 px-3.5 py-1.5 transition-colors hover:bg-sobre-noche hover:text-noche"
          >
            Salir
          </button>
        </div>
      </header>

      {demo.activo() && <AvisoDemo />}

      <Tarjetas resumen={resumen.datos} />

      <Pestanas vista={vista} alCambiar={setVista} esperando={resumen.datos?.esperando_operador ?? 0} />

      <div
        key={vista}
        id="contenido-vista"
        role="tabpanel"
        aria-labelledby={`pestana-${vista}`}
        className="flex flex-1 animate-brotar flex-col"
      >
        {vista === 'conversaciones' && (
          <section className="grid min-h-[520px] flex-1 gap-4 lg:grid-cols-[350px_1fr]">
            <ListaConversaciones
              conversaciones={conversaciones.datos}
              seleccionada={seleccionada}
              alSeleccionar={setSeleccionada}
            />
            <Chat
              conversacion={conversaciones.datos?.find((c) => c.chat_id === seleccionada) ?? null}
              alCambiar={() => {
                conversaciones.refrescar()
                resumen.refrescar()
              }}
            />
          </section>
        )}
        {vista === 'citas' && <Citas />}
        {vista === 'metricas' && <Metricas />}
        {vista === 'auditoria' && <Auditoria />}
      </div>
    </main>
  )
}

const pestanas: [Vista, string][] = [
  ['conversaciones', 'Conversaciones'],
  ['citas', 'Citas'],
  ['metricas', 'Métricas'],
  ['auditoria', 'Auditoría'],
]

// Pestañas con una píldora terracota que se desliza hasta la activa.
function Pestanas({ vista, alCambiar, esperando }: { vista: Vista; alCambiar: (v: Vista) => void; esperando: number }) {
  const botones = useRef<Partial<Record<Vista, HTMLButtonElement | null>>>({})
  const [pildora, setPildora] = useState({ left: 0, width: 0 })

  const nav = useRef<HTMLElement>(null)

  // Se vuelve a medir cuando cambia cualquier botón de tamaño (contador de espera, carga de la fuente, ventana).
  useLayoutEffect(() => {
    const medir = () => {
      const b = botones.current[vista]
      if (b) setPildora({ left: b.offsetLeft, width: b.offsetWidth })
    }
    medir()
    const observador = new ResizeObserver(medir)
    if (nav.current) observador.observe(nav.current)
    Object.values(botones.current).forEach((b) => b && observador.observe(b))
    return () => observador.disconnect()
  }, [vista])

  function teclado(e: React.KeyboardEvent) {
    const i = pestanas.findIndex(([id]) => id === vista)
    const n = pestanas.length
    const destino: Record<string, number> = { ArrowRight: (i + 1) % n, ArrowLeft: (i + n - 1) % n, Home: 0, End: n - 1 }
    if (!(e.key in destino)) return
    e.preventDefault()
    const siguiente = pestanas[destino[e.key]][0]
    alCambiar(siguiente)
    botones.current[siguiente]?.focus()
  }

  return (
    <nav
      ref={nav}
      className="caja relative flex gap-1 overflow-x-auto rounded-2xl p-1.5 sm:w-fit"
      role="tablist"
      aria-label="Secciones del panel"
      onKeyDown={teclado}
    >
      <span
        aria-hidden="true"
        className="absolute top-1.5 bottom-1.5 rounded-[10px] bg-acento transition-all duration-500 ease-suave"
        style={{ left: pildora.left, width: pildora.width }}
      />
      {pestanas.map(([id, texto]) => (
        <button
          key={id}
          ref={(b) => {
            botones.current[id] = b
          }}
          role="tab"
          id={`pestana-${id}`}
          aria-controls="contenido-vista"
          aria-selected={vista === id}
          tabIndex={vista === id ? 0 : -1}
          onClick={() => alCambiar(id)}
          className={`relative flex flex-1 items-center justify-center gap-2 rounded-[10px] px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors duration-300 sm:flex-none ${
            vista === id ? 'text-white' : 'text-texto-2 hover:text-tinta'
          }`}
        >
          {texto}
          {id === 'conversaciones' && esperando > 0 && (
            <span
              className={`grid min-w-5 place-items-center rounded-md px-1.5 font-mono text-xs ${
                vista === id ? 'bg-white text-acento-hover' : 'bg-acento text-white'
              }`}
            >
              {esperando}
              <span className="sr-only"> en espera</span>
            </span>
          )}
        </button>
      ))}
    </nav>
  )
}

function Estado({ activo, texto }: { activo: boolean | undefined; texto: string }) {
  const color = activo === undefined ? 'bg-sobre-noche-2/40' : activo ? 'bg-ok-sobre-noche' : 'bg-sol'
  return (
    <span className="flex items-center gap-2 text-sobre-noche-2">
      <span className={`size-2 rounded-full ${color}`} />
      {texto} {activo === false && <span>(apagado)</span>}
    </span>
  )
}

function AvisoDemo() {
  return (
    <div className="flex animate-brotar flex-wrap items-center justify-between gap-3 rounded-2xl bg-luz px-5 py-4 text-sm">
      <p className="text-texto-2">
        <b className="text-tinta">Modo demo.</b> Solo ves tu conversación del chat de la web. Pide en el chat «hablar con
        una persona» y contéstate desde aquí (al equipo real también le llega un aviso). Las métricas son las de toda
        la demo.
      </p>
      <a
        href="/"
        target="_blank"
        rel="noopener"
        className="rounded-[10px] bg-noche px-3.5 py-1.5 font-medium whitespace-nowrap text-sobre-noche transition-colors hover:bg-acento hover:text-white"
      >
        Abrir el chat ↗
      </a>
    </div>
  )
}
