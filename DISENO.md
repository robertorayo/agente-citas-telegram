---
version: alpha
name: "Clínica Alba · chat web"
description: "Widget de chat de citas de una clínica ficticia: cercano, luminoso y claro, con el degradado de amanecer de la marca."
colors:
  primary: "#ff3d8b"
  secondary: "#7c4dff"
  neutral: "#6b6585"
  background: "#fbf9ff"
  text: "#1a1433"
  gradient-start: "#ff6b5b"
  accent-text: "#5b2fd6"
  success: "#0b7a55"
  success-bg: "#e6f8f1"
  border: "#ecdfff"
typography:
  title:
    fontFamily: "Segoe UI Variable Text, Segoe UI, system-ui, sans-serif"
    fontSize: 16px
    fontWeight: 700
    lineHeight: 1.3
  body:
    fontFamily: "Segoe UI Variable Text, Segoe UI, system-ui, sans-serif"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "Segoe UI Variable Text, Segoe UI, system-ui, sans-serif"
    fontSize: 12.5px
    fontWeight: 600
    lineHeight: 1.3
rounded:
  sm: 14px
  md: 18px
  lg: 20px
  xl: 26px
  pill: 999px
spacing:
  sm: 8px
  md: 14px
  lg: 18px
motion:
  base:
    duration: 380ms
    timingFunction: cubic-bezier(.22,1,.36,1)
components:
  button-primary:
    backgroundColor: "linear-gradient(120deg, {colors.gradient-start}, {colors.primary} 45%, {colors.secondary})"
    textColor: "#ffffff"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "10px"
  appointment-card:
    backgroundColor: "#ffffff"
    textColor: "{colors.text}"
    rounded: "{rounded.lg}"
    padding: "{spacing.md}"
---

## Overview

Chat de citas flotante (`web/widget.js`) de Clínica Alba, centro ficticio de demostración. Debe sentirse cercano y
fiable, no clínico ni frío. La tarjeta de cita confirmada sale del boceto A («tarjeta tipo billete»), elegido el
1 de diciembre de 2026.

## Colors

- Degradado de marca (`gradient-start` → `primary` → `secondary`): cabecera, burbujas del paciente y botones principales.
- `background`: fondo de la conversación. Las burbujas del asistente y las tarjetas, en blanco.
- `text` para el texto principal y `neutral` para los datos secundarios.
- `success` sobre `success-bg`: el sello «Confirmada».
- `accent-text`: texto de los botones de opciones.
- Contraste medido (WCAG 2), el 1 de diciembre de 2026:
  - `text` sobre blanco: 17,6:1. `neutral` sobre blanco: 5,5:1. `success` sobre `success-bg`: 4,9:1.
  - Día de la semana de la tarjeta (#e0256f) sobre blanco: 4,5:1, justo en el mínimo AA.
  - `accent-text` sobre el fondo de los botones de opciones (#faf7ff): 7,0:1.
  - Blanco sobre el degradado: 2,8:1 en el coral, 3,3:1 en el rosa y 4,8:1 en el violeta. El texto blanco de
    cabecera, burbujas del paciente y botones con degradado no llega a AA (4,5:1) en su parte coral y rosa.
    [pendiente: decidir cómo corregirlo sin perder el degradado de la marca].

## Typography

Fuentes del sistema (Segoe UI en Windows, la del sistema en el resto): no se descarga ninguna. `title` para el servicio
de la tarjeta, `body` para los mensajes y `label` para botones y etiquetas.

## Layout

Caja de 380 px de ancho como máximo (`calc(100vw - 32px)` en móvil), anclada abajo a la derecha. La tarjeta ocupa el
92 % del ancho de la conversación: 78 px para el bloque de fecha y el resto para los datos.

## Elevation & Depth

Sombras suaves teñidas de violeta en las burbujas y en la tarjeta. La caja del chat, con una sombra más profunda.

## Shapes

Esquinas grandes: 26 px en la caja, 18 px en las burbujas, 20 px en la tarjeta, 14 px en botones y campos, y píldora en
los botones de opciones. La tarjeta lleva una franja de 6 px del degradado arriba y un corte punteado entre fecha y datos.

## Motion

Las burbujas y la tarjeta aparecen subiendo y creciendo un poco (`ca-brotar`, 380 ms). La marca ✓ del sello se dibuja
una vez. Con `prefers-reduced-motion: reduce` no hay animaciones ni desplazamientos al pasar el ratón.

## Voice & Content Strategy

Tuteo, frases cortas, sin tecnicismos. Botones con el verbo de lo que hacen («Añadir al calendario», «Pedir cita»).
Siempre visible que el centro es ficticio.

## Components

- **Tarjeta de cita confirmada:** a la izquierda, el bloque de fecha (día de la semana, número y mes); a la derecha,
  el sello «Confirmada», el servicio, las horas de inicio y fin con la duración, y el lugar. Debajo, el botón
  «Añadir al calendario», que descarga el `.ics`. Foco visible con un contorno violeta.
- **Botones de opciones:** píldoras con borde violeta claro; al pasar el ratón se llenan con el degradado.

## Do's and Don'ts

- Sí: la tarjeta va además del mensaje de texto de confirmación, que es lo que guarda el historial y lee el panel.
- Sí: las horas en la zona de la clínica (Europe/Madrid).
- No: la burbuja de confirmación con degradado e iconos emoji (boceto B), descartada.
- No: tarjeta guardada en el historial; al recargar la página queda solo el texto.
