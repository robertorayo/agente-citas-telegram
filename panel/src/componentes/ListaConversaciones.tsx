import { useState } from 'react'
import type { Conversacion } from '../api'
import { fechaHora } from '../formato'
import { Avatar } from './Avatar'

interface Props {
  conversaciones: Conversacion[] | null
  seleccionada: number | null
  alSeleccionar: (chatId: number) => void
}

export function ListaConversaciones({ conversaciones, seleccionada, alSeleccionar }: Props) {
  const [soloEsperando, setSoloEsperando] = useState(false)
  const lista = (conversaciones ?? []).filter((c) => !soloEsperando || c.modo === 'humano')
  // Primero las que esperan a una persona.
  lista.sort((a, b) => Number(b.modo === 'humano') - Number(a.modo === 'humano'))

  return (
    <aside className="caja flex max-h-[640px] flex-col overflow-hidden rounded-2xl">
      <div className="flex items-center justify-between gap-2 border-b border-linea px-4 py-3.5">
        <h2 className="font-serif text-lg">Conversaciones</h2>
        <label className="flex cursor-pointer items-center gap-2 text-xs text-texto-2 select-none">
          <input
            type="checkbox"
            className="peer sr-only"
            checked={soloEsperando}
            onChange={(e) => setSoloEsperando(e.target.checked)}
          />
          <span
            aria-hidden="true"
            className="relative h-5 w-9 rounded-full bg-texto-3 transition-colors duration-300 peer-checked:bg-acento peer-focus-visible:ring-2 peer-focus-visible:ring-acento peer-focus-visible:ring-offset-2 after:absolute after:top-0.5 after:left-0.5 after:size-4 after:rounded-full after:bg-white after:shadow after:transition-transform after:duration-300 after:ease-suave peer-checked:after:translate-x-4"
          />
          Solo en espera
        </label>
      </div>
      <ul className="flex-1 overflow-y-auto p-2">
        {conversaciones === null && (
          <>
            {[0, 1, 2].map((i) => (
              <li key={i} className="flex animate-pulse items-center gap-3 p-3">
                <span className="size-10 rounded-[10px] bg-luz" />
                <span className="h-3 flex-1 rounded bg-luz" />
              </li>
            ))}
          </>
        )}
        {conversaciones !== null && lista.length === 0 && (
          <li className="p-6 text-center text-sm text-texto-3">
            No hay conversaciones todavía. Escribe al bot por Telegram o por el chat de la web.
          </li>
        )}
        {lista.map((c, i) => {
          const activa = seleccionada === c.chat_id
          return (
            <li key={c.chat_id} className="animate-brotar" style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}>
              <button
                onClick={() => alSeleccionar(c.chat_id)}
                aria-current={activa || undefined}
                className={`group relative flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition duration-300 ease-suave ${
                  activa ? 'bg-papel' : 'hover:bg-papel'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`absolute top-3 bottom-3 left-0 w-1 rounded-full bg-acento transition-transform duration-300 ease-suave ${
                    activa ? 'scale-y-100' : 'scale-y-0'
                  }`}
                />
                <Avatar nombre={c.nombre} enEspera={c.modo === 'humano'} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium">{c.nombre}</span>
                    <span className="shrink-0 font-mono text-[11px] text-texto-3">{fechaHora(c.actualizada)}</span>
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5">
                    <span
                      className="shrink-0 rounded-md border border-tinta/15 px-1.5 text-[11px] text-texto-2"
                    >
                      {c.canal === 'web' ? 'Web' : 'Telegram'}
                    </span>
                    {c.modo === 'humano' && (
                      <span className="shrink-0 rounded-md bg-acento/10 px-1.5 text-[11px] font-medium text-acento-hover">
                        En espera
                      </span>
                    )}
                    <span className="truncate text-sm text-texto-2">{c.ultimo}</span>
                  </div>
                </div>
              </button>
            </li>
          )
        })}
      </ul>
    </aside>
  )
}
