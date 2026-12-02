import { useEffect, useRef, useState } from 'react'
import { api, type Conversacion, type Mensaje } from '../api'
import { hora } from '../formato'
import { useCambios } from '../enVivo'
import { useSondeo } from '../useSondeo'
import { Avatar } from './Avatar'

interface Props {
  conversacion: Conversacion | null
  alCambiar: () => void
}

const estilos: Record<Mensaje['autor'], string> = {
  usuario: 'self-start rounded-bl-md bg-tarjeta text-tinta ring-1 ring-linea',
  bot: 'self-end rounded-br-md bg-noche text-sobre-noche',
  operador: 'self-end rounded-br-md bg-acento text-white',
}
const etiquetas: Record<Mensaje['autor'], string> = { usuario: 'Usuario', bot: 'Asistente', operador: 'Operador' }

export function Chat({ conversacion, alCambiar }: Props) {
  if (!conversacion) {
    return (
      <div className="caja grid place-items-center rounded-2xl p-8 text-center">
        <div>
          <span className="mx-auto grid size-16 place-items-center rounded-2xl bg-luz text-acento">
            <svg viewBox="0 0 24 24" className="size-8" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z" />
            </svg>
          </span>
          <p className="mt-4 font-serif text-lg">Selecciona una conversación</p>
          <p className="mt-1 text-sm text-texto-2">Las que esperan a una persona aparecen primero.</p>
        </div>
      </div>
    )
  }
  return <ChatAbierto key={conversacion.chat_id} conversacion={conversacion} alCambiar={alCambiar} />
}

function ChatAbierto({ conversacion, alCambiar }: { conversacion: Conversacion; alCambiar: () => void }) {
  const { chat_id: chatId } = conversacion
  const mensajes = useSondeo(() => api.mensajes(chatId), 3000)
  useCambios(() => mensajes.refrescar(), chatId)
  const [texto, setTexto] = useState('')
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  const final = useRef<HTMLDivElement>(null)

  useEffect(() => {
    final.current?.scrollIntoView({ block: 'end' })
  }, [mensajes.datos?.length])

  async function accion(fn: () => Promise<unknown>) {
    setEnviando(true)
    setError('')
    try {
      await fn()
      await mensajes.refrescar()
      alCambiar()
      return true
    } catch (e) {
      setError((e as Error).message)
      return false
    } finally {
      setEnviando(false)
    }
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault()
    if (await accion(() => api.responder(chatId, texto.trim()))) setTexto('')
  }

  const enEspera = conversacion.modo === 'humano'

  return (
    <div className="caja flex max-h-[640px] min-h-[420px] flex-col overflow-hidden rounded-2xl">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-linea px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <Avatar nombre={conversacion.nombre} enEspera={enEspera} />
          <div className="min-w-0">
            <h2 className="truncate font-serif text-lg">{conversacion.nombre}</h2>
            <p className="flex items-center gap-1.5 text-xs text-texto-2">
              <span className={`size-1.5 rounded-full ${enEspera ? 'bg-acento' : 'bg-ok'}`} />
              {enEspera ? `Atendida por una persona · ${conversacion.motivo ?? ''}` : 'Atendida por el asistente'}
            </p>
          </div>
        </div>
        {enEspera && (
          <button
            disabled={enviando}
            onClick={() => accion(() => api.devolver(chatId))}
            className="rounded-[10px] px-3.5 py-1.5 text-sm font-medium text-acento-hover ring-1 ring-acento/40 transition-colors hover:bg-acento hover:text-white disabled:opacity-50"
          >
            Devolver al asistente
          </button>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-2.5 overflow-y-auto bg-papel p-4">
        {mensajes.datos?.map((m) => (
          <div key={m.id} className={`max-w-[80%] animate-brotar rounded-2xl px-3.5 py-2 text-sm ${estilos[m.autor]}`}>
            <p className="break-words whitespace-pre-wrap">{m.texto}</p>
            <p className="mt-1 text-[11px]">
              {etiquetas[m.autor]} · {hora(m.fecha)}
            </p>
          </div>
        ))}
        <div ref={final} />
      </div>

      <form onSubmit={enviar} className="border-t border-linea bg-tarjeta p-3">
        {error && <p className="mb-2 text-sm text-acento-hover" role="alert">{error}</p>}
        <div className="flex gap-2">
          <input
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            maxLength={1000}
            placeholder={enEspera ? 'Escribe la respuesta…' : 'Escribir aquí toma el control de la conversación'}
            aria-label="Respuesta del operador"
            className="min-w-0 flex-1 rounded-[10px] border border-texto-3 bg-tarjeta px-3.5 py-2.5 text-sm transition outline-none focus:border-acento focus:ring-4 focus:ring-acento/15"
          />
          <button
            disabled={!texto.trim() || enviando}
            aria-label="Enviar"
            className="grid w-12 place-items-center rounded-[10px] bg-acento text-white transition-colors enabled:hover:bg-acento-hover disabled:opacity-45"
          >
            <svg viewBox="0 0 24 24" className="size-5" fill="currentColor" aria-hidden="true">
              <path d="M3.4 20.4 21 12 3.4 3.6l2.2 7.2L14 12l-8.4 1.2Z" />
            </svg>
          </button>
        </div>
      </form>
    </div>
  )
}
