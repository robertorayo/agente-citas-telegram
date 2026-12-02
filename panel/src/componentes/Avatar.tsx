// Avatar con las iniciales y un tono cálido elegido a partir del nombre (siempre el mismo para la misma persona).
const tonos = ['bg-luz', 'bg-[#ead9c4]', 'bg-[#e4d3c0]', 'bg-[#efe3d3]']

function iniciales(nombre: string) {
  // Array.from separa por caracteres reales, así un emoji al principio del nombre no se parte por la mitad.
  const partes = nombre.trim().split(/\s+/).filter(Boolean).map((p) => Array.from(p))
  const letras = partes.length > 1 ? partes[0][0] + partes[1][0] : (partes[0] ?? ['?']).slice(0, 2).join('')
  return letras.toUpperCase()
}

function indice(nombre: string) {
  let h = 0
  for (const c of nombre) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return h % tonos.length
}

export function Avatar({ nombre, enEspera = false }: { nombre: string; enEspera?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`relative grid size-10 shrink-0 place-items-center rounded-[10px] text-sm font-medium text-tinta ${tonos[indice(nombre)]}`}
    >
      {iniciales(nombre)}
      {enEspera && (
        <span className="absolute -top-0.5 -right-0.5 size-3 rounded-full border-2 border-tarjeta bg-acento" />
      )}
    </span>
  )
}
