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

### Paquete B: flujo y guardarraíles

- [ ] **Cambiar una cita con botones.** «Mis citas» solo ofrece «Cancelar»; cambiar solo es posible con la IA, así que sin clave o con la IA caída no se puede. El paso `confirmar_cambio` ya existe: faltan los pasos de elegir día y hora a partir de la cita.
- [ ] **Guardarraíles por palabra completa.** `contiene` busca subcadenas (`motor/src/guardarrailes.ts`): «cooperador» dispara el traspaso y «no es ninguna urgencia», el aviso del 112. Comparar por palabras sin perder las urgencias reales, con tests de ambos lados.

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
- **Orden de trabajo de las mejoras:** A → B → C, de menos a más riesgo; C va aparte por llevar migración.
