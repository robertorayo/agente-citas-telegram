import { api } from '../api'
import { fechaLarga, hora } from '../formato'
import { useCambios } from '../enVivo'
import { useSondeo } from '../useSondeo'
import { Avatar } from './Avatar'

export function Citas() {
  const { datos, refrescar } = useSondeo(api.citas, 8000)
  useCambios(() => refrescar())
  return (
    <section className="caja overflow-hidden rounded-2xl">
      <div className="flex items-center justify-between border-b border-linea px-5 py-4">
        <h2 className="font-serif text-lg">Próximas citas</h2>
        {datos && datos.length > 0 && (
          <span className="rounded-md bg-acento px-2 py-0.5 font-mono text-xs text-white">{datos.length}</span>
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-texto-3">
            <tr>
              <th className="px-5 py-3 font-medium">Día</th>
              <th className="px-5 py-3 font-medium">Hora</th>
              <th className="px-5 py-3 font-medium">Servicio</th>
              <th className="px-5 py-3 font-medium">Paciente</th>
            </tr>
          </thead>
          <tbody>
            {datos?.length === 0 && (
              <tr>
                <td colSpan={4} className="px-5 py-10 text-center text-texto-3">No hay citas pendientes.</td>
              </tr>
            )}
            {datos?.map((c, i) => (
              <tr
                key={c.id}
                className="animate-brotar border-t border-linea transition-colors hover:bg-papel"
                style={{ animationDelay: `${Math.min(i, 10) * 35}ms` }}
              >
                <td className="px-5 py-3 font-medium capitalize">{fechaLarga(c.inicio)}</td>
                <td className="px-5 py-3">
                  <span className="rounded-md bg-noche px-2 py-1 font-mono text-xs text-sobre-noche">{hora(c.inicio)}</span>
                </td>
                <td className="px-5 py-3">
                  <span className="rounded-md bg-luz px-2 py-1 text-xs">
                    {c.servicio}
                  </span>
                </td>
                <td className="px-5 py-3">
                  <span className="flex items-center gap-2.5">
                    <Avatar nombre={c.nombre} />
                    {c.nombre}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
