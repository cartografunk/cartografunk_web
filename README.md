# Cartografunk Web

Sitio estatico para el portafolio y presentacion de proyectos de Cartografunk.

## Ejecutar localmente

Desde esta carpeta:

```powershell
py -m http.server 8000
```

Abrir:

```text
http://localhost:8000
```

## Ambientes

Este repositorio publica el mismo sitio estatico en dos ambientes:

```text
main
  -> staging / prueba
  -> GitHub Pages
  -> https://cartografunk.github.io/cartografunk_web/

production
  -> produccion
  -> Cloudflare Pages
  -> https://cartografunk.com/
```

El repo usa un build estatico minimo para produccion. No compila frontend: solo prepara `dist/` con los archivos publicos y excluye GeoJSON fuente demasiado pesados para Cloudflare.

Los metadatos SEO (`canonical`, Open Graph, sitemap y robots) apuntan a `https://cartografunk.com/`, porque ese es el dominio publico de produccion. GitHub Pages queda como URL de revision.

## Enlace a Batcomputer

La portada incluye un enlace a `https://batcomputer.cartografunk.com/`. La aplicación vive en el repositorio independiente `cartografunk/batcomputer` y se servirá desde Railway; este sitio estático no aloja su frontend ni su API.

El enlace se publica en `production` después de configurar `batcomputer.cartografunk.com` en Railway y Cloudflare. Compruebe la navegación de ida y vuelta y el healthcheck `https://batcomputer.cartografunk.com/health` después de cada despliegue.

## Registro del taller en Supabase

El formulario de `index.html` usa `assets/js/course-form.js` y la configuración
pública de `assets/js/supabase-config.js`. Completar `publishableKey` con la clave
ANON (JWT con role anon) o `sb_publishable_...` del proyecto. Nunca usar claves
service_role ni `sb_secret_...`. No hay variables de entorno procesadas por el build.

El envío llama a `registrar_inscripcion` mediante POST a
`/rest/v1/rpc/registrar_inscripcion`, equivalente a `supabase.rpc`, con los diez
parámetros `p_*` del formulario. La función gestiona el upsert de usuarios e
inscripciones en el backend. El frontend no consulta ni modifica las tablas
directamente y no requiere políticas públicas SELECT/UPDATE; el rol anon debe
poder ejecutar el RPC. Instagram vacío se envía como null.

## Panel privado de cursos

`/crm` muestra el embudo de inscripciones, las solicitudes de beca y la cola de
seguimiento. Entra con la cuenta de Supabase Auth `cartografunk@gmail.com` y su
contraseña. La página usa solo la clave pública; los datos personales se entregan
mediante RPC protegidas que comprueban el correo confirmado contra
`private.crm_admin_emails`. Las tablas de inscripciones y actividades no tienen
lectura pública.

La migración `supabase/migrations/20261125_crm_dashboard.sql` crea los permisos,
las RPC y el historial de actividades. El historial empieza cuando se registra
una acción desde el panel; no inventa contactos anteriores. Las cifras del
embudo son un corte por etapa actual, y las tasas indican la proporción en esa
etapa o una posterior sobre los registros filtrados. Los filtros de fecha usan
la fecha de alta en Supabase, que incluye un lote inicial importado.

La cola “Precio completo” muestra únicamente personas que aceptaron expresamente
la tarifa y siguen en una etapa abierta; los registros antiguos sin esa pregunta
no se infieren como precio completo. El prompt de revisión comercial está en
`docs/funnel_review_prompt.md`.

Desde el panel privado se pueden generar enlaces individuales de votación de
horarios para un curso. Cada persona marca bloques semanales en `/horarios`; el
enlace lleva un token en el fragmento de URL y no revela contacto ni identidad.
El panel propone primero el menor número de días distintos que cubra todas las
respuestas con bloques, y luego asigna grupos por horario dentro de esos días.
La propuesta es preliminar hasta que respondan todas las personas activas. Al
cerrar la votación, se puede copiar la agenda de tres sesiones por grupo para
crearlas en Google Calendar con un Meet distinto por sesión. El panel no envía
invitaciones automáticamente.

La misma página `/horarios` muestra un formulario de preparación técnica a las
personas con anticipo registrado: sistema operativo, suscripciones, calidad de
internet y uso principal de los agentes de IA. Las
respuestas se guardan mediante las RPC de
`supabase/migrations/20261203_preparacion_curso_ia.sql`; no hay acceso directo
público a la tabla. El panel privado muestra las respuestas en «Preparación para
la clase». Después de guardar el diagnóstico, la suite del mismo enlace muestra
los checks de Python, VS Code, GitHub y OpenCode y permite actualizarlos. En
Windows, el módulo genera líneas de PowerShell para
copiar y pegar directamente en la terminal. Incluye solo las instalaciones
pendientes: Python y VS Code con winget, y el ZIP oficial del CLI de OpenCode
cuando corresponda. El enlace del video de guía se
coloca en `data-video-url` de `#installVideoLink` en `horarios.html`; se muestra
debajo del comando cuando haya un URL HTTPS. Nada se ejecuta al abrir la página.
En el CRM, cada invitación con acceso permite copiar el mensaje personal de
preparación o abrirlo listo para enviar por WhatsApp; el panel no lo envía solo.

El mismo enlace privado acepta solicitudes para cambiar una sesión o el grupo
completo. La solicitud guarda los horarios alternativos en
`crm_cambios_ia` y aparece en el CRM. Un administrador revisa cupos, acuerda
el cambio y marca la solicitud como gestionada con una nota. La solicitud no
mueve a nadie automáticamente de grupo.

## Insights de Instagram para Media kit

Se dejó preparado `supabase/functions/instagram-insights/index.ts` para obtener
insights de la cuenta profesional y de sus últimas publicaciones. Configura los
secretos `META_INSTAGRAM_ACCESS_TOKEN`, `META_INSTAGRAM_ACCOUNT_ID` y
`MEDIA_KIT_ORIGIN` en Supabase; nunca los pongas en HTML o JavaScript público.
Después de desplegar la función, define `window.CARTOGRAFUNK_INSIGHTS_ENDPOINT`
antes de `media-kit-insights.js` en `marcas.html`. La cuenta debe ser Business o
Creator y la app de Meta debe tener `instagram_business_basic` y
`instagram_business_manage_insights`.

## Estructura de archivos

```text
cartografunk_web/
|-- index.html
|-- assets/
|   |-- img/
|   |-- css/
|   `-- js/
`-- README.md
```

## GitHub Pages para staging

1. En GitHub: Settings -> Pages.
4. En "Build and deployment", elegir:
   - Source: Deploy from a branch
   - Branch: main
   - Folder: /root
5. Guardar y esperar a que GitHub publique la URL de prueba.

No agregar `CNAME` en esta rama. GitHub Pages debe conservarse como staging en `cartografunk.github.io/cartografunk_web`.

## Cloudflare Pages para produccion

Crear un proyecto en Cloudflare Pages conectado a GitHub:

```text
Repository: cartografunk/cartografunk_web
Production branch: production
Framework preset: None
Build command: npm run build
Build output directory: dist
Root directory: leave empty
```

Para el mapa de reportes de agua, agrega `GOOGLE_MAPS_BROWSER_KEY` a las variables
del entorno de build de Cloudflare. Debe ser una clave de navegador con Maps
JavaScript API habilitada y restringida por referencias HTTP a
`https://cartografunk.com/*` y `https://www.cartografunk.com/*`. El build la
inserta en `dist/assets/js/reporte-agua-config.js`; no uses aquí la clave
privada de Geocoding guardada en Supabase.

If Cloudflare shows a Workers-style setup instead of Pages, keep:

```text
Build command: npm run build
Deploy command: npx wrangler versions upload
Root directory: leave empty
```

Do not set Root directory to `dist`, because Cloudflare checks the root directory before running the build. The `dist/` folder is generated by `npm run build` and Wrangler reads it from `wrangler.jsonc`.

Agregar los custom domains:

```text
cartografunk.com
www.cartografunk.com
```

Cuando Cloudflare pida activar el dominio, cambiar en Akky los nameservers del dominio por los dos nameservers que entregue Cloudflare. Akky queda solo como registrador; Cloudflare queda como DNS y hosting de produccion.

## Promover a produccion

Trabajar y probar en `main`. Cuando este listo para publicar:

```powershell
.\scripts\deploy-production.ps1
```

El script hace `fetch`, actualiza `main`, cambia a `production`, exige fast-forward desde `main`, empuja `production` y vuelve a la rama original. Cloudflare Pages despliega automaticamente desde `production` y corre `npm run build`.

## Pitch tecnico

"Lo estoy manejando como un sitio estatico versionado en Git. Ahorita lo corro localmente para iterar rapido y el siguiente paso es conectarlo a GitHub Pages para convertirlo en un portafolio vivo con deploy continuo."
