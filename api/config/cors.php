<?php

// Sin CORS: la web, el chat y el panel llaman a /api desde el mismo origen, a través del motor. Con la configuración
// por defecto de Laravel (cualquier origen), otra web podría leer desde el navegador de sus visitantes las respuestas
// de la API, como el token de una sesión de chat recién creada.
return [

    'paths' => [],

    'allowed_methods' => [],

    'allowed_origins' => [],

    'allowed_origins_patterns' => [],

    'allowed_headers' => [],

    'exposed_headers' => [],

    'max_age' => 0,

    'supports_credentials' => false,

];
