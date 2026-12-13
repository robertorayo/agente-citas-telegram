# Estado

## Pendientes

- [ ] **`main` (producción) sigue con las versiones de la API que tienen avisos de seguridad:** se arreglan al fusionar `develop`.

### Paquete A: canal de Telegram (hecho)

- [x] Respuesta `noDisponible` cuando falla el procesamiento.
- [x] Candado contra la doble pulsación de un mismo mensaje.
- [x] «escribiendo…» mientras responde la IA.
- [x] Comandos `/menu`, `/citas`, `/ayuda` (y `/devolver` solo para el operador).
- [x] Tests del paciente en Telegram.

### Salido de la revisión del paquete A

- [x] **Logs de Telegram sin texto del paciente:** `resumirError` (`motor/src/errores.ts`) deja en los logs nombre, código y mensaje, nunca el `payload` con el texto y el chat. Se usa en todos los logs de error del motor. De zod solo saca la ruta y el tipo de fallo, y de un fallo de red, el código de la causa (p. ej., ECONNREFUSED).
- [ ] **Logs de la API con datos:** una excepción no controlada (p. ej., `QueryException`, que lleva el SQL con sus valores) se escribe entera en el stderr de Laravel, que también va a Render. Valorar resumirla en `api/bootstrap/app.php` y comprobar en Render que `APP_DEBUG=false` no se sobrescribe.
- [x] **Error fijo al operador:** si falla por red o por un 5xx recibe un texto fijo; los 422 de la API, que son textos pensados para mostrarse, los sigue viendo. El resto de 4xx (p. ej., un 401 por un token mal puesto) también da el texto fijo.
- [ ] **Pulsación tardía de «Confirmar»** (teclado viejo o reentrega del webhook): el candado no la cubre y el paciente ve «hueco ocupado». Valorar en la API un error claro de «ya tienes esta cita».

### Paquete B: flujo y guardarraíles (hecho)

- [x] Cambiar una cita con botones: «Mis citas» → cita → «Cambiar día u hora» o «Cancelar cita».
- [x] Guardarraíles desde el inicio de palabra («porque tomo» ya no es «que tomo»).
- [ ] Los días libres al cambiar una cita no descuentan la propia cita (la API de `dias-libres` no admite `sin_cita`, a diferencia de `huecos`). Solo importa si el único hueco de un día es el de la propia cita.
- [x] **La urgencia, antes que los límites:** un mensaje largo o tras superar el límite de mensajes también recibe el aviso del 112.
- [ ] **¿Pedir una persona, también antes de los límites?** Con el límite superado o un mensaje largo, «quiero hablar con una persona» sigue recibiendo «límite» o «largo». Es decisión de producto: no hay riesgo vital, pero quien pide ayuda se queda atascado.
- [x] **Tope de mensajes guardados por chat:** 3 × `MAX_MENSAJES_POR_VENTANA` (60 cada 10 minutos por defecto), también en modo humano, y antes de pedir la conversación a la API (esa petición también actualiza la fila). Pasado el tope no se guarda ni se responde: el chat web solo muestra un aviso, sin guardarlo. Pasan además 3 urgencias por ventana: en modo bot traspasan y en modo humano las ve el operador. El límite de botones también se comprueba antes de pedir la conversación.
- [x] **Rastro del tope:** el primer mensaje que pasa el tope en cada ventana recibe «límite» más el aviso del 112 (sin guardarlo). También deja un evento `limite_superado` con `{tope: 'guardado'}`, que cuentan las métricas y la auditoría del panel, y un `console.warn` sin datos del chat. Los siguientes mensajes, nada.
- [x] **`sin_cita` en la API con dueño:** `huecos` exige `chat_id` junto a `sin_cita` y responde 422 si no es una cita pendiente de ese chat.

### Paquete C: recordatorios (hecho)

- [x] Recordatorio por Telegram cuando faltan 24 h o menos, con «Sí, allí estaré», «Cambiar día u hora» y «Cancelar cita».
- [ ] **Al fusionar a `main`, Render aplica la migración `recordatorio_pendiente` en Neon** (`arrancar.sh` ejecuta `migrate --force`). Añade una columna booleana con valor por defecto; las citas existentes quedan sin recordatorio.
- [ ] Probarlo con el bot real: reservar con más de 24 h y esperar al aviso (o adelantar la hora en local).
- [ ] **Dos instancias del motor a la vez** (p. ej., durante un despliegue) podrían mandar el mismo recordatorio dos veces: la API solo lee al listar. Si se escala a varias, «reclamar» los recordatorios en la API con un `UPDATE ... WHERE recordatorio_pendiente` atómico.
- [ ] **Cola de 20:** si las 20 primeras fallan una y otra vez por un error temporal de Telegram (429, 5xx), las siguientes esperan. Valorar paginar o saltar en cada vuelta las que acaban de fallar.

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
- **Recordatorios: los dispara el motor cada 10 minutos, no un cron de Laravel ni un endpoint público.** La API no habla con los canales y así no hay ruta pública nueva ni otro secreto. Si Render se duerme, salen al despertar mientras la cita no haya empezado.
- **Un campo `recordatorio_pendiente` (verdadero/falso) en vez de fechas:** se calcula al reservar o cambiar (más de 24 h de antelación) y la regla queda en una línea; cuándo se envió queda en la auditoría. Al marcar se comprueba la hora de la cita para no dar por enviado el aviso de una hora nueva.
- **Solo Telegram:** el chat web no puede avisar a quien no tiene la página abierta.
- **Orden de trabajo de las mejoras:** A → B → C, de menos a más riesgo; C va aparte por llevar migración.
