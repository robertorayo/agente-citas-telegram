/* Widget de chat web de Clínica Alba.
   Se incluye con <script src="/widget.js" defer></script>. Pide la sesión en /api/web/sesion y conversa con el motor por
   websocket (/ws/chat): los mensajes del asistente y del equipo llegan al momento, sin preguntar cada pocos segundos.
   Todo el texto se pinta con textContent: nada de lo que escribe el usuario o el servidor se interpreta como HTML. */
(function () {
  'use strict';

  var CLAVE = 'clinica-alba-chat';
  var SVG = 'http://www.w3.org/2000/svg';
  var token = leerToken();
  var ultimoId = 0;
  var abierto = false;

  function leerToken() {
    try { return localStorage.getItem(CLAVE) || ''; } catch (e) { return ''; }
  }
  function guardarToken(t) {
    token = t;
    try { localStorage.setItem(CLAVE, t); } catch (e) { /* sin almacenamiento: dura lo que la pestaña */ }
  }

  // Paleta de la web (DISENO.md): marrón de antes de abrir, papel cálido, un solo acento terracota.
  var NOCHE = '#1d1915';
  var PAPEL = '#f8f3ea';
  var TARJETA = '#fffdf9';
  var TEXTO = '#1f1b16';
  var TEXTO_2 = '#5e554a';
  var TEXTO_3 = '#6f665a';
  var LINEA = 'rgba(31,27,22,.09)';
  var ACENTO = '#c4432b';
  var SOL = '#f6b66c';
  var CURVA = 'cubic-bezier(.22,1,.36,1)';
  var FUENTE = '"Segoe UI Variable Text","Segoe UI",system-ui,-apple-system,sans-serif';
  var SERIF = 'Georgia,"Times New Roman",serif';
  var MONO = '"Cascadia Mono",Consolas,ui-monospace,monospace';
  var estilos = document.createElement('style');
  estilos.textContent = [
    // Botón flotante
    '.ca-boton{position:fixed;right:24px;bottom:24px;z-index:9999;display:flex;align-items:center;gap:8px;',
    'border:0;border-radius:999px;background:' + ACENTO + ';color:#fff;padding:12px 20px 12px 12px;',
    'font:500 15px ' + FUENTE + ';box-shadow:0 8px 24px rgba(31,27,22,.25);cursor:pointer;',
    'transition:background-color .15s ' + CURVA + '}',
    '.ca-boton:hover{background:#a8361f}',
    '.ca-boton:active{transform:scale(.98)}',
    '.ca-boton:focus-visible{outline:2px solid ' + TEXTO + ';outline-offset:3px}',
    '.ca-boton svg{width:20px;height:20px;flex:none}',
    '.ca-boton .ca-ico{display:grid;place-items:center;width:32px;height:32px;border-radius:50%;background:rgba(255,255,255,.16)}',
    '.ca-boton[aria-expanded="true"] .ca-texto{display:none}',
    '.ca-boton[aria-expanded="true"]{padding:12px}',
    // Caja
    '.ca-caja{position:fixed;right:24px;bottom:92px;z-index:9999;width:min(380px,calc(100vw - 32px));',
    'height:min(580px,calc(100vh - 128px));display:none;margin:0;padding:0;flex-direction:column;overflow:hidden;border-radius:20px;',
    'background:' + TARJETA + ';box-shadow:0 24px 60px rgba(31,27,22,.28),0 0 0 1px ' + LINEA + ';',
    'font:14px/1.45 ' + FUENTE + ';color:' + TEXTO + ';transform-origin:bottom right}',
    '.ca-caja.ca-abierta{display:flex}',
    '.ca-cab{background:' + NOCHE + ';color:#f3ede4;padding:16px;display:flex;gap:12px;align-items:center}',
    '.ca-avatar{position:relative;flex:none;width:40px;height:40px;border-radius:12px;background:' + TARJETA + ';display:grid;place-items:center}',
    '.ca-avatar img{width:28px;height:28px}',
    '.ca-avatar::after{content:"";position:absolute;right:-2px;bottom:-2px;width:10px;height:10px;border-radius:50%;background:#16a34a;border:2px solid ' + NOCHE + '}',
    '.ca-titulo{flex:1;min-width:0}',
    '.ca-cab b{display:block;font-size:15px;font-weight:500}.ca-cab small{color:#c9c0b3;font-size:13px}',
    '.ca-cerrar{flex:none;display:grid;place-items:center;width:32px;height:32px;background:transparent;',
    'border:1px solid rgba(243,237,228,.18);border-radius:8px;color:#f3ede4;cursor:pointer;transition:border-color .15s ' + CURVA + '}',
    '.ca-cerrar:hover{border-color:rgba(243,237,228,.5)}',
    '.ca-cerrar:focus-visible{outline:2px solid ' + SOL + ';outline-offset:2px}',
    '.ca-cerrar svg{width:16px;height:16px}',
    // Mensajes
    '.ca-lista{flex:1;overflow-y:auto;padding:16px;display:flex;flex-direction:column;gap:8px;background:' + PAPEL + '}',
    '.ca-msj{max-width:84%;padding:8px 12px;border-radius:14px;white-space:pre-wrap;word-wrap:break-word}',
    '.ca-usuario{align-self:flex-end;background:' + TEXTO + ';color:' + TARJETA + ';border-bottom-right-radius:4px}',
    '.ca-bot{align-self:flex-start;background:' + TARJETA + ';border:1px solid ' + LINEA + ';border-bottom-left-radius:4px}',
    '.ca-operador{align-self:flex-start;background:#fbeee9;border:1px solid rgba(196,67,43,.2);border-bottom-left-radius:4px}',
    // Más oscuro que el acento: sobre el fondo rosado del mensaje del equipo, el acento no llega a 4,5:1.
    '.ca-autor{display:block;font-size:12px;font-weight:500;color:#a8361f;margin-bottom:2px}',
    '.ca-escribiendo{align-self:flex-start;display:flex;gap:4px;padding:12px 14px;border-radius:14px;background:' + TARJETA + ';border:1px solid ' + LINEA + '}',
    '.ca-escribiendo i{width:6px;height:6px;border-radius:50%;background:' + TEXTO_3 + ';opacity:.5}',
    // Tarjeta de cita confirmada: bloque de fecha, corte punteado y datos, con el botón del calendario debajo.
    // flex:none: con overflow:hidden, la lista (flex en columna) la encogería hasta cero al llenarse.
    '.ca-tarjeta{flex:none;align-self:flex-start;width:92%;margin:0;background:' + TARJETA + ';border:1px solid ' + LINEA + ';border-radius:16px;overflow:hidden;',
    'box-shadow:0 8px 24px rgba(31,27,22,.06)}',
    '.ca-tarjeta::before{content:"";display:block;height:4px;background:' + ACENTO + '}',
    '.ca-tarjeta-cuerpo{display:grid;grid-template-columns:76px 1fr}',
    '.ca-tarjeta-fecha{display:grid;place-content:center;text-align:center;padding:12px 4px;border-right:1px dashed rgba(31,27,22,.18)}',
    '.ca-tarjeta-fecha small{font-size:12px;color:' + ACENTO + '}',
    '.ca-tarjeta-fecha strong{font:400 30px/1 ' + SERIF + '}',
    '.ca-tarjeta-fecha span{font-size:12px;color:' + TEXTO_3 + '}',
    '.ca-tarjeta-datos{padding:12px 16px;min-width:0}',
    '.ca-tarjeta-estado{display:inline-flex;align-items:center;gap:4px;font-size:12px;font-weight:500;color:#166534;background:#e8f5ec;border-radius:6px;padding:2px 8px}',
    '.ca-tarjeta-estado svg{width:12px;height:12px}',
    '.ca-tarjeta-datos b{display:block;margin:8px 0 2px;font:400 18px/1.2 ' + SERIF + '}',
    '.ca-tarjeta-datos p{margin:0;color:' + TEXTO_2 + ';font-size:13px}',
    '.ca-tarjeta-datos p:first-of-type{font-family:' + MONO + '}',
    '.ca-calendario{display:flex;align-items:center;justify-content:center;gap:8px;width:calc(100% - 24px);margin:0 12px 12px;',
    'border:1px solid ' + LINEA + ';border-radius:10px;padding:8px;background:' + PAPEL + ';color:' + TEXTO + ';font:500 14px ' + FUENTE + ';cursor:pointer;',
    'transition:border-color .15s ' + CURVA + '}',
    '.ca-calendario:hover{border-color:rgba(31,27,22,.3)}',
    '.ca-calendario:active{transform:scale(.98)}',
    '.ca-calendario:focus-visible{outline:2px solid ' + ACENTO + ';outline-offset:2px}',
    '.ca-calendario svg{width:16px;height:16px;color:' + TEXTO_3 + '}',
    '.ca-oculto{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}',
    // Atajos y formulario
    '.ca-atajos{display:flex;flex-wrap:wrap;gap:8px;padding:12px 12px 0;background:' + TARJETA + ';border-top:1px solid ' + LINEA + '}',
    '.ca-atajo{border:1px solid rgba(196,67,43,.35);background:' + TARJETA + ';color:' + ACENTO + ';border-radius:8px;padding:6px 12px;',
    'font:500 13px ' + FUENTE + ';cursor:pointer;transition:background-color .15s ' + CURVA + ',color .15s ' + CURVA + '}',
    '.ca-atajo:hover{background:' + ACENTO + ';color:#fff}',
    '.ca-atajo:active{transform:scale(.98)}',
    '.ca-atajo:focus-visible{outline:2px solid ' + ACENTO + ';outline-offset:2px}',
    '.ca-atajos:empty{display:none}',
    // Botón pulsado (se guarda como «[Fisioterapia (45 min)]») y mensaje propio aún sin confirmar.
    '.ca-pulsado{font-size:13px;padding:6px 12px;opacity:.85}',
    '.ca-temporal{opacity:.6}',
    '.ca-form{display:flex;gap:8px;padding:12px;background:' + TARJETA + '}',
    '.ca-form input{flex:1;min-width:0;border:1px solid rgba(31,27,22,.16);background:' + PAPEL + ';border-radius:10px;padding:10px 12px;',
    'font:14px ' + FUENTE + ';color:' + TEXTO + ';transition:border-color .15s ' + CURVA + '}',
    '.ca-form input::placeholder{color:' + TEXTO_3 + '}',
    '.ca-form input:focus{outline:2px solid ' + ACENTO + ';outline-offset:-1px;border-color:transparent;background:' + TARJETA + '}',
    '.ca-form button{flex:none;display:grid;place-items:center;width:44px;border:0;border-radius:10px;background:' + ACENTO + ';color:#fff;',
    'cursor:pointer;transition:background-color .15s ' + CURVA + ',opacity .15s ' + CURVA + '}',
    '.ca-form button:hover:not(:disabled){background:#a8361f}',
    '.ca-form button:active:not(:disabled){transform:scale(.97)}',
    '.ca-form button:focus-visible{outline:2px solid ' + TEXTO + ';outline-offset:2px}',
    '.ca-form button svg{width:18px;height:18px}',
    '.ca-form button:disabled{opacity:.45;cursor:default}',
    '.ca-error{color:#b91c1c;font-size:12px;padding:0 16px;margin:0;background:' + TARJETA + '}',
    '.ca-error:not(:empty){padding-top:8px}',
    // Animaciones: entradas cortas y el aviso de «escribiendo», que sí indica algo vivo. Nada más se mueve solo.
    '@media (prefers-reduced-motion:no-preference){',
    '.ca-caja.ca-abierta{animation:ca-entrar .3s ' + CURVA + '}',
    '.ca-msj,.ca-escribiendo,.ca-tarjeta{animation:ca-brotar .3s ' + CURVA + ' both}',
    '.ca-tarjeta-estado path{stroke-dasharray:24;stroke-dashoffset:24;animation:ca-trazo .45s .3s ease-out forwards}',
    '.ca-escribiendo i{animation:ca-saltar 1.1s ease-in-out infinite}',
    '.ca-escribiendo i:nth-child(2){animation-delay:.15s}.ca-escribiendo i:nth-child(3){animation-delay:.3s}}',
    '@media (prefers-reduced-motion:reduce){.ca-boton:active,.ca-atajo:active,.ca-calendario:active,.ca-form button:active:not(:disabled){transform:none}}',
    '@keyframes ca-entrar{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}',
    '@keyframes ca-brotar{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}',
    '@keyframes ca-saltar{0%,60%,100%{transform:translateY(0);opacity:.45}30%{transform:translateY(-4px);opacity:1}}',
    '@keyframes ca-trazo{to{stroke-dashoffset:0}}',
    '@media (max-width:480px){.ca-boton{right:16px;bottom:16px}.ca-caja{right:16px;bottom:80px;height:calc(100vh - 108px)}}'
  ].join('');
  document.head.appendChild(estilos);

  function el(etiqueta, clase, texto) {
    var n = document.createElement(etiqueta);
    if (clase) n.className = clase;
    if (texto) n.textContent = texto;
    return n;
  }

  // Icono SVG construido con la API del DOM (sin innerHTML). `trazos` es una lista de atributos "d".
  function icono(trazos, relleno) {
    var s = document.createElementNS(SVG, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('aria-hidden', 'true');
    s.setAttribute('fill', relleno ? 'currentColor' : 'none');
    if (!relleno) {
      s.setAttribute('stroke', 'currentColor');
      s.setAttribute('stroke-width', '1.75');
      s.setAttribute('stroke-linecap', 'round');
      s.setAttribute('stroke-linejoin', 'round');
    }
    trazos.forEach(function (d) {
      var p = document.createElementNS(SVG, 'path');
      p.setAttribute('d', d);
      s.appendChild(p);
    });
    return s;
  }
  var ICONO_CHAT = ['M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z'];
  var ICONO_CERRAR = ['M6 6l12 12M18 6 6 18'];
  // Logo de la clínica: el sol saliendo por el horizonte, con la cruz.
  var LOGO = 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 28 28%22%3E%3Cpath d=%22M4 20a10 10 0 0 1 20 0Z%22 fill=%22%23c4432b%22/%3E%3Cpath d=%22M2 22.5h24%22 stroke=%22%231f1b16%22 stroke-width=%221.5%22 stroke-linecap=%22round%22/%3E%3Cpath d=%22M13 11h2v3h3v2h-3v3h-2v-3h-3v-2h3z%22 fill=%22%23fffdf9%22/%3E%3C/svg%3E';
  var ICONO_CALENDARIO = ['M6.5 5h11a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-11a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3Z', 'M3.5 10h17M8 3v4M16 3v4M12 13v5M9.5 15.5h5'];
  var ICONO_HECHO = ['M5 12.5l4.5 4.5L19 7.5'];
  var ICONO_ENVIAR = ['M3.4 20.4 21 12 3.4 3.6l2.2 7.2L14 12l-8.4 1.2Z'];

  var boton = el('button', 'ca-boton');
  boton.type = 'button';
  boton.setAttribute('aria-expanded', 'false');
  var botonIco = el('span', 'ca-ico');
  botonIco.appendChild(icono(ICONO_CHAT));
  boton.appendChild(botonIco);
  boton.appendChild(el('span', 'ca-texto', 'Pedir cita por chat'));

  var caja = el('div', 'ca-caja');
  caja.setAttribute('role', 'region');
  caja.setAttribute('aria-label', 'Chat de citas');
  var cab = el('div', 'ca-cab');
  var avatar = el('span', 'ca-avatar');
  var logo = el('img');
  logo.src = LOGO;
  logo.alt = '';
  avatar.appendChild(logo);
  var titulo = el('div', 'ca-titulo');
  titulo.appendChild(el('b', '', 'Asistente de Clínica Alba'));
  titulo.appendChild(el('small', '', 'Citas · respuesta automática'));
  var cerrar = el('button', 'ca-cerrar');
  cerrar.type = 'button';
  cerrar.setAttribute('aria-label', 'Cerrar chat');
  cerrar.appendChild(icono(ICONO_CERRAR));
  cab.appendChild(avatar);
  cab.appendChild(titulo);
  cab.appendChild(cerrar);

  var lista = el('div', 'ca-lista');
  lista.setAttribute('role', 'log');
  lista.setAttribute('aria-live', 'polite');
  var escribiendo = el('div', 'ca-escribiendo');
  escribiendo.appendChild(el('i'));
  escribiendo.appendChild(el('i'));
  escribiendo.appendChild(el('i'));
  escribiendo.appendChild(el('span', 'ca-oculto', 'Escribiendo…'));

  // Botones que manda el asistente (menú, servicios, días, horas...). Cambian con cada respuesta.
  var atajos = el('div', 'ca-atajos');
  atajos.setAttribute('role', 'group');
  atajos.setAttribute('aria-label', 'Opciones');

  var error = el('p', 'ca-error');
  error.setAttribute('role', 'status');
  var form = el('form', 'ca-form');
  var entrada = el('input');
  entrada.maxLength = 500;
  entrada.placeholder = 'Escribe tu mensaje…';
  entrada.setAttribute('aria-label', 'Mensaje');
  var enviarBtn = el('button');
  enviarBtn.type = 'submit';
  enviarBtn.setAttribute('aria-label', 'Enviar');
  enviarBtn.appendChild(icono(ICONO_ENVIAR, true));
  form.appendChild(entrada);
  form.appendChild(enviarBtn);

  caja.appendChild(cab);
  caja.appendChild(lista);
  caja.appendChild(atajos);
  caja.appendChild(error);
  caja.appendChild(form);
  document.body.appendChild(caja);
  document.body.appendChild(boton);

  // ---- Conexión en tiempo real con el motor (websocket /ws/chat, contrato/ws.schema.json) ----
  var ws = null;
  var conectando = null;
  var reintento = 0;
  var pendientes = []; // mensajes escritos mientras se conecta
  var temporales = []; // burbujas propias a la espera de que el servidor las confirme

  function pintar(mensajes) {
    mensajes.forEach(function (m) {
      if (m.id <= ultimoId) return;
      ultimoId = m.id;
      if (m.autor === 'usuario') {
        // Si es la burbuja que ya se pintó al enviar, se confirma en vez de repetirla.
        var i = temporales.findIndex(function (t) { return t.texto === m.texto; });
        if (i >= 0) { temporales.splice(i, 1)[0].nodo.classList.remove('ca-temporal'); return; }
      }
      var pulsado = m.autor === 'usuario' && /^\[.*\]$/.test(m.texto);
      var burbuja = el('div', 'ca-msj ca-' + m.autor + (pulsado ? ' ca-pulsado' : ''));
      if (m.autor === 'operador') burbuja.appendChild(el('span', 'ca-autor', 'Equipo de la clínica'));
      burbuja.appendChild(document.createTextNode(pulsado ? m.texto.slice(1, -1) : m.texto));
      lista.appendChild(burbuja);
    });
    lista.scrollTop = lista.scrollHeight;
  }

  function pintarBotones(filas) {
    atajos.replaceChildren();
    (filas || []).forEach(function (fila) {
      fila.forEach(function (b) {
        var a = el('button', 'ca-atajo', b.texto);
        a.type = 'button';
        a.addEventListener('click', function () { mandar({ tipo: 'accion', accion: b.accion, etiqueta: b.texto }); });
        atajos.appendChild(a);
      });
    });
  }

  // Fechas en la zona de la clínica (la manda el motor), aunque el visitante esté en otra.
  function formato(fecha, zona, opciones) {
    opciones.timeZone = zona;
    return new Intl.DateTimeFormat('es-ES', opciones).format(fecha).replace('.', '');
  }

  function descargarIcs(contenido) {
    var url = URL.createObjectURL(new Blob([contenido], { type: 'text/calendar;charset=utf-8' }));
    var enlace = el('a');
    enlace.href = url;
    enlace.download = 'cita-clinica-alba.ics';
    document.body.appendChild(enlace);
    enlace.click();
    enlace.remove();
    // Se libera después: algunos navegadores aún están leyendo el archivo cuando vuelve click().
    setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
  }

  function pintarCita(c) {
    var inicio = new Date(c.inicio);
    var fin = new Date(c.fin);
    if (isNaN(inicio.getTime()) || isNaN(fin.getTime())) return;
    if ([c.servicio, c.zona, c.lugar, c.ics].some(function (v) { return typeof v !== 'string'; })) return;
    var f = function (fecha, opciones) { return formato(fecha, c.zona, opciones); };
    try { f(inicio, {}); } catch (e) { return; } // zona que el navegador no conoce
    var hora = { hour: '2-digit', minute: '2-digit' };
    var horas = f(inicio, hora) + ' – ' + f(fin, hora);
    var minutos = Math.round((fin - inicio) / 60000);

    var tarjeta = el('article', 'ca-tarjeta');
    tarjeta.setAttribute('aria-label', 'Cita confirmada');
    var cuerpo = el('div', 'ca-tarjeta-cuerpo');
    // El bloque de fecha es decorativo: la fecha completa se lee en los datos.
    var bloque = el('div', 'ca-tarjeta-fecha');
    bloque.setAttribute('aria-hidden', 'true');
    bloque.appendChild(el('small', '', f(inicio, { weekday: 'short' })));
    bloque.appendChild(el('strong', '', f(inicio, { day: 'numeric' })));
    bloque.appendChild(el('span', '', f(inicio, { month: 'short' })));
    var datos = el('div', 'ca-tarjeta-datos');
    var estado = el('span', 'ca-tarjeta-estado');
    estado.appendChild(icono(ICONO_HECHO));
    estado.appendChild(document.createTextNode('Confirmada'));
    datos.appendChild(estado);
    datos.appendChild(el('b', '', c.servicio));
    datos.appendChild(el('span', 'ca-oculto', f(inicio, { weekday: 'long', day: 'numeric', month: 'long' })));
    datos.appendChild(el('p', '', horas + ' · ' + minutos + ' min'));
    datos.appendChild(el('p', '', c.lugar));
    cuerpo.appendChild(bloque);
    cuerpo.appendChild(datos);
    var guardar = el('button', 'ca-calendario');
    guardar.type = 'button';
    guardar.appendChild(icono(ICONO_CALENDARIO));
    guardar.appendChild(document.createTextNode('Añadir al calendario'));
    guardar.addEventListener('click', function () { descargarIcs(c.ics); });
    tarjeta.appendChild(cuerpo);
    tarjeta.appendChild(guardar);
    lista.appendChild(tarjeta);
    lista.scrollTop = lista.scrollHeight;
  }

  function crearSesion() {
    return fetch('/api/web/sesion', { method: 'POST' }).then(function (r) {
      if (r.status === 429) throw new Error('Demasiadas conexiones nuevas. Inténtalo en unos minutos.');
      if (!r.ok) throw new Error('No se ha podido conectar. Inténtalo de nuevo.');
      return r.json();
    }).then(function (d) { guardarToken(d.token); });
  }

  function conectar() {
    if (conectando) return conectando;
    conectando = new Promise(function (listo, fallo) {
      // El panel de demo (en otra pestaña) puede haber creado ya la sesión: se reutiliza en vez de crear otra.
      if (!token) token = leerToken();
      (token ? Promise.resolve() : crearSesion()).then(function () {
        var url = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws/chat';
        ws = new WebSocket(url);
        ws.onopen = function () {
          reintento = 0;
          ws.send(JSON.stringify({ tipo: 'hola', token: token, desde: ultimoId }));
          listo();
          pendientes.splice(0).forEach(function (m) { ws.send(JSON.stringify(m)); });
        };
        ws.onmessage = function (e) { recibir(JSON.parse(e.data)); };
        ws.onclose = function () {
          ws = null;
          conectando = null;
          // Se reconecta solo mientras el chat esté abierto, cada vez esperando un poco más (hasta 15 s).
          if (abierto) setTimeout(function () { conectar().catch(function () {}); }, Math.min(15000, 1000 * Math.pow(2, reintento++)));
        };
      }).catch(function (e) { conectando = null; error.textContent = e.message; fallo(e); });
    });
    return conectando;
  }

  function recibir(m) {
    if (m.tipo === 'escribiendo') {
      lista.appendChild(escribiendo);
      lista.scrollTop = lista.scrollHeight;
      return;
    }
    escribiendo.remove();
    if (m.tipo === 'mensajes') {
      error.textContent = '';
      pintar(m.mensajes);
      if (m.cita) pintarCita(m.cita);
      // Cada respuesta trae sus botones; si no trae ninguno (habla una persona), se quitan los anteriores.
      if (Array.isArray(m.botones)) pintarBotones(m.botones);
    } else if (m.tipo === 'error') {
      // La sesión ya no existe en el servidor: se olvida, y al reconectar se pide otra.
      if (m.sesion) { guardarToken(''); ultimoId = 0; }
      error.textContent = m.mensaje;
      temporales.splice(0).forEach(function (t) { t.nodo.remove(); });
    }
  }

  function mandar(mensaje) {
    error.textContent = '';
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(mensaje));
    else { pendientes.push(mensaje); conectar().catch(function () {}); }
  }

  function enviar(texto) {
    texto = (texto || '').trim();
    if (!texto) return;
    // Se pinta al momento; cuando el servidor lo guarda, se confirma (ver pintar).
    var propia = el('div', 'ca-msj ca-usuario ca-temporal', texto);
    temporales.push({ texto: texto, nodo: propia });
    lista.appendChild(propia);
    lista.scrollTop = lista.scrollHeight;
    entrada.value = '';
    mandar({ tipo: 'texto', texto: texto });
  }

  function alternar(abrir) {
    abierto = abrir;
    caja.classList.toggle('ca-abierta', abrir);
    boton.setAttribute('aria-expanded', String(abrir));
    botonIco.replaceChildren(icono(abrir ? ICONO_CERRAR : ICONO_CHAT));
    // Cerrado, el nombre accesible es el texto visible; abierto solo se ve la ✕.
    if (abrir) boton.setAttribute('aria-label', 'Cerrar chat');
    else boton.removeAttribute('aria-label');
    if (abrir) {
      if (!lista.childElementCount) {
        lista.appendChild(el('div', 'ca-msj ca-bot',
          'Hola, soy el asistente de citas de Clínica Alba (centro ficticio de demostración). Usa los botones o escríbeme.'));
      }
      conectar().catch(function () {});
      entrada.focus();
    } else if (ws) {
      ws.close();
    }
  }

  boton.addEventListener('click', function () { alternar(!abierto); });
  cerrar.addEventListener('click', function () { alternar(false); boton.focus(); });
  form.addEventListener('submit', function (e) { e.preventDefault(); enviar(entrada.value); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && abierto) alternar(false); });
  // Sin script en línea en la página: la política de seguridad (CSP) solo deja ejecutar archivos del propio servidor.
  document.addEventListener('click', function (e) {
    if (!abierto && e.target instanceof Element && e.target.closest('[data-abrir-chat]')) alternar(true);
  });
})();
