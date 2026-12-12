# Estado

## Pendientes

### Paquete A: canal de Telegram (hecho, pendiente de commit)

- [x] Respuesta `noDisponible` cuando falla el procesamiento.
- [x] Candado contra la doble pulsación de un mismo mensaje.
- [x] «escribiendo…» mientras responde la IA.
- [x] Comandos `/menu`, `/citas`, `/ayuda` (y `/devolver` solo para el operador).
- [x] Tests del paciente en Telegram.

### Salido de la revisión del paquete A

- [ ] **Logs de Telegram sin texto del paciente:** registrar solo `message` y `error_code` de los errores, no el objeto entero.
- [ ] **Error fijo al operador:** al fallar su respuesta desde Telegram recibe `e.message` tal cual; mejor un texto fijo.
- [ ] **Pulsación tardía de «Confirmar»** (teclado viejo o reentrega del webhook): el candado no la cubre y el paciente ve «hueco ocupado». Valorar en la API un error claro de «ya tienes esta cita».

### Paquete B: flujo y guardarraíles (hecho, pendiente de commit)

- [x] Cambiar una cita con botones: «Mis citas» → cita → «Cambiar día u hora» o «Cancelar cita».
- [x] Guardarraíles desde el inicio de palabra («porque tomo» ya no es «que tomo»).
- [ ] Los días libres al cambiar una cita no descuentan la propia cita (la API de `dias-libres` no admite `sin_cita`, a diferencia de `huecos`). Solo importa si el único hueco de un día es el de la propia cita.
- [ ] **La urgencia, antes que los límites:** en `nucleo.ts` el limitador y la longitud se comprueban antes que la urgencia, así que un mensaje largo o tras superar el límite recibe «largo» o «límite» en vez del aviso del 112.
- [ ] **`sin_cita` en la API sin comprobar el dueño:** `huecos` acepta cualquier id; el motor siempre pasa uno propio, pero la API podría exigir que la cita sea de ese chat (defensa en profundidad).

### Paquete C: recordatorios (API + motor, riesgo alto por migración)

- [ ] **Recordatorio 24 h antes por Telegram** con botones «Mantener», «Cambiar» y «Cancelar». Necesita una columna `recordatorio_enviado` (migración), un endpoint interno y un disparo periódico externo (Render gratuito se duerme; p. ej., cron-job.org, como ya propone el README).

## Decisiones

- **Reservar, cambiar y cancelar los confirma el paciente con un botón, no la IA.** La herramienta solo comprueba y propone; así un mensaje que engañe al modelo no puede tocar citas.
- **Quién es el paciente lo pone el motor, nunca el modelo**, para que la IA no pueda actuar sobre citas ajenas.
- **Los botones no guardan estado en el servidor:** llevan el paso y los datos codificados en su acción, así que funcionan igual en Telegram y en la web y sobreviven a un reinicio.
- **La API de Laravel es la única dueña de los datos**; el motor no tiene base de datos y la API no habla con ningún canal.
- **Flujos, textos y palabras de los guardarraíles en `motor/flujos/clinica.json`**, validado al arrancar, para cambiarlos sin tocar código.
- **El bot funciona sin IA** (solo botones) y, si la IA falla, responde con el menú y avisa al operador como mucho cada 15 minutos.
- **Errores de Telegram con `errorBoundary`, no con `bot.catch`:** `bot.catch` solo actúa con long polling; con webhook (`handleUpdate`, como en Render) los errores se perdían y el paciente no recibía nada.
- **El candado de botones es por mensaje y en memoria:** basta porque el servicio corre en un solo proceso; con varias instancias haría falta llevarlo a la API.
- **Guardarraíles por inicio de palabra, no por palabra completa ni con negaciones:** la clave puede seguir («urgencia» → «urgencias», «suicid» → «suicidarme») y «no es una urgencia» sigue avisando del 112. En una urgencia es mejor avisar de más que callar, y «no puedo respirar» empieza por «no».
- **«Mis citas» lleva a la cita y ahí se elige cambiar o cancelar**, en vez de dos botones por cita: con dos citas pendientes serían cuatro botones largos.
- **Orden de trabajo de las mejoras:** A → B → C, de menos a más riesgo; C va aparte por llevar migración.
