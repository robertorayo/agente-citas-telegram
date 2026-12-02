---
version: alpha
name: "Clínica Alba · web y chat"
description: "Web de demostración de un asistente de citas para una clínica ficticia: serena, cercana y puntual, contada como un día en la clínica, de antes de abrir al atardecer."
colors:
  night: "#1d1915"
  first-light: "#f3e6d6"
  morning: "#f8f3ea"
  card: "#fffdf9"
  text: "#1f1b16"
  text-secondary: "#5e554a"
  text-muted: "#6f665a"
  on-dark: "#f3ede4"
  on-dark-secondary: "#c9c0b3"
  accent: "#c4432b"
  accent-hover: "#a8361f"
  sun: "#f6b66c"
  positive: "#16a34a"
typography:
  display:
    fontFamily: "Georgia, Times New Roman, serif"
    fontSize: 68px
    fontWeight: 400
    lineHeight: 1.02
    letterSpacing: -0.02em
  section-title:
    fontFamily: "Georgia, Times New Roman, serif"
    fontSize: 52px
    fontWeight: 400
    lineHeight: 1.06
  body:
    fontFamily: "Segoe UI Variable Text, Segoe UI, system-ui, sans-serif"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 1.5
  hours:
    fontFamily: "Cascadia Mono, Consolas, ui-monospace, monospace"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.6
rounded:
  tag: 6px
  control: 10px
  card: 16px
  panel: 20px
spacing:
  control: 12px
  card: 32px
  section: 128px
  section-mobile: 80px
motion:
  base:
    duration: 150ms
    timingFunction: cubic-bezier(.22, 1, .36, 1)
  entrance:
    duration: 500ms
    timingFunction: cubic-bezier(.22, 1, .36, 1)
components:
  button-primary-dark:
    backgroundColor: "{colors.on-dark}"
    textColor: "{colors.night}"
    rounded: "{rounded.control}"
  button-accent:
    backgroundColor: "{colors.accent}"
    textColor: "#ffffff"
    rounded: "{rounded.control}"
  hour-slot:
    typography: "{typography.hours}"
    rounded: "{rounded.tag}"
  appointment-card:
    backgroundColor: "{colors.card}"
    rounded: "{rounded.card}"
---

## Overview

Web de demostración (`web/clinica.html`) y chat de citas (`web/widget.js`) de Clínica Alba, centro ficticio. La
página cuenta un día en la clínica al bajar: antes de abrir (inicio oscuro, con la luz del amanecer entrando por la
ventana), primera luz (servicios), media mañana (cómo probarlo) y atardecer (Telegram y pie). Sale del boceto 2 «Luz
por la ventana», elegido el 2 de diciembre de 2026, tras una pasada de `unslop` y referencias de webs sanitarias
premiadas en Awwwards (Namaha Healthcare, Institute of Health).

## Colors

- Neutros cálidos: `night` para el inicio, la cabecera y el atardecer; `first-light` y `morning` para las secciones
  claras; `card` para tarjetas y ventanas.
- Un solo acento, `accent` (terracota): el botón del chat, la hora elegida, los números de los pasos y la franja de la
  tarjeta de cita. `sun` solo sobre `night`: la palabra destacada del titular, el sol del logo y el usuario de Telegram.
- Los cambios de tono entre secciones nunca son un corte: amanecer (marrón → ámbar → crema) al salir del inicio,
  fundido de `first-light` a `morning` y atardecer (crema → ámbar → marrón) antes del pie. Son el único sitio donde
  hay degradados de varios tonos, y lo que cuentan es el paso del día.
- Contraste medido (WCAG 2): `on-dark` sobre `night` 15:1, `on-dark-secondary` 9,7:1, `sun` 9,8:1; `text-secondary`
  sobre `first-light` 6:1 y sobre `morning` 6,6:1; `text-muted` 4,6:1 y 5,1:1; blanco sobre `accent` 5:1; `accent`
  sobre `morning` 4,5:1; el sello «Confirmada» de la tarjeta de cita, `#166534` sobre `#e8f5ec`, 6,4:1.

## Typography

Fuentes del sistema, sin descargar ninguna: Georgia para titulares y títulos de sección, Segoe UI para el texto y
Cascadia Mono o Consolas para las horas. Pesos 400 y 500, y 600 solo en el nombre de la clínica. La palabra destacada del titular va en cursiva y en `sun`:
es la única cursiva de la página.

## Layout

Ancho máximo 1200 px con 32 px de margen (20 en móvil). Inicio en dos columnas (texto y conversación de ejemplo), a
una columna en móvil. Servicios: título a la izquierda y lista a la derecha. Cómo probarlo: tarjetas de 880 px como
máximo que se quedan pegadas arriba al bajar.

## Elevation & Depth

Sombras neutras y suaves: `0 8px 24px rgba(31,27,22,.06)` en tarjetas, más profunda en la ventana del inicio y en la
caja del chat, que flotan sobre fondo oscuro. Líneas finas al 9 % del color del texto.

## Shapes

Radios: 6 px en las horas, 10 px en botones y campos, 16 px en tarjetas, 20 px en ventanas y paneles. El botón
flotante del chat es una píldora. La tarjeta de cita lleva una franja de 4 px en `accent` y un corte punteado.

## Motion

Una entrada al cargar (el texto y la conversación suben 8 px, la luz del inicio se aclara). Con el scroll, donde el
navegador lo soporta (`animation-timeline: view()`): el rayo de la primera luz cae un poco y cada tarjeta de los pasos
se encoge cuando llega la siguiente. El amanecer y el atardecer son el fondo de su propia sección y no se mueven: como
capa encima dejaban ver una línea en el borde de la sección. Nada se mueve en bucle salvo el aviso de «escribiendo»
del chat. Con `prefers-reduced-motion: reduce` todo queda quieto.

## Voice & Content Strategy

Tuteo, frases cortas y sin punto final en titulares, botones y entradillas de una frase. Sin exclamaciones. Siempre
visible que el centro es ficticio.

## Components

- **Ventana del chat de ejemplo:** cabecera con el punto verde de en línea, mensajes del paciente en `text` sobre
  `card`, horas en mono con la elegida en `accent` y la tarjeta de cita.
- **Tarjeta de cita (widget):** fecha en serifa, horas en mono, sello «Confirmada» y botón «Añadir al calendario» en
  superficie clara con borde fino.
- **Atajos del chat:** botones de 8 px de radio con borde terracota; se rellenan de `accent` al pasar el ratón.
- **Pasos:** número grande en serifa y `accent`, título en serifa y texto en `text-secondary`.

## Do's and Don'ts

- Sí: el producto real (conversación, horas, tarjeta de cita) como imagen del inicio.
- Sí: transiciones de tono entre secciones; nunca un corte de color brusco.
- No: el degradado coral → rosa → violeta, las manchas difuminadas, los brillos y los iconos con degradado de la
  versión anterior.
- No: emojis en la interfaz ni movimiento en bucle (el botón flotante ya no late ni brilla).
- No: el boceto 1 «Sol en el horizonte» (claro) ni el boceto B «Mostrador de la clínica» (frío, verde azulado).
- Sí: el panel de recepción (`panel/`) usa la misma paleta, fuentes, logo y favicon, sin cambiar su estructura. Las
  cifras grandes van en Segoe UI y no en Georgia, porque Georgia dibuja el 0 como una o.
