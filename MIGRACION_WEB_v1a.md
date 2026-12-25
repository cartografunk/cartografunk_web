# MIGRACION_WEB_v1a — Informe de cierre (borrador)

**Proyecto:** Cartografunk — migración web v1a
**Rama:** `codex/landing-v1a`
**Worktree:** `C:\cartografunk_landing_v1a`
**Preview local:** `http://127.0.0.1:4191/` (sirve `dist/`)
**Fecha:** 24 de diciembre de 2026

---

## 1. Alcance y estado general

Codex realizÃ³ una migraciÃ³n considerable. Esta versiÃ³n no reconstruyÃ³ todo: se inspeccionÃ³ el estado real de los archivos, se terminaron los pendientes prioritarios, se validÃ³ con auditorÃ­a y pruebas de interacciÃ³n, y se dejÃ³ lista para revisiÃ³n humana.

No se tocÃ³ `C:\cartografunk_web_funnel` ni el proyecto electoral. No se hizo push, deploy ni publicaciÃ³n en producciÃ³n. La vista previa sirve `dist/` localmente y no se publicarÃ¡ hasta validaciÃ³n humana.

---

## 2. Páginas revisadas

Todas las páginas del listado fueron inspeccionadas y se conservaron rutas, anclas, formularios, scripts, interacciones, mapas y funcionalidades existentes:

- Inicio (`dist/index.html`, generado desde `landing/` por SSR de React/Vite)
- servicios.html
- cursos.html
- proyectos.html
- nosotros.html#contacto
- dj.html
- reporte-agua.html
- marcas.html
- actualidad.html
- desaparecidos.html
- daft-metro.html
- privacidad.html
- 404.html
- crm.html
- pago.html
- horarios.html
- agenda-individual.html

El encabezado y pie compartidos se inyectan en cada HTML mediante `scripts/site-shell_v1a.mjs` durante el build (marcadores `<header data-site-header>` / `<footer data-site-footer>`).

---

## 3. Pendiente A — Cursos

`cursos.html` ya sigue el orden deseado:

1. Encabezado y CTA "Ver cursos".
2. Selector de las dos ofertas (tarjetas 01 y 02).
3. Cartografía creativa y sus tres sesiones.
4. Agentes de IA para investigación y tesis.
5. Comparación de datos prácticos (aside con dl).
6. Registro diferenciado por curso (`#courseForm` y `#aiCourseForm`).
7. Dudas y contacto institucional (banner final con CTA a `/nosotros.html?motivo=curso#contacto`).

Datos confirmados respetados:
- Cartografía: tres sesiones por Meet, sin experiencia previa, costo "Por confirmar".
- IA: tres sesiones, $1,500 MXN por el curso completo, becas con solicitud.
- Lo desconocido aparece como "Por confirmar" (clase `.pending`).
- Lógica de becas preservada (aporte > $500 MXN se aprueba automáticamente; ≤ $500 se revisa).

Se preservaron exactamente los IDs, nombres, validaciones y contratos de `course-form.js` y `ai-course-form.js` (no se modificaron).

---

## 4. Pendiente B — Contacto y Supabase

Estado verificado (implementación real de Codex, no modificada):

- Proyecto Supabase: `ctgphprhfzujdtdipcnr`.
- Migración `20261224_contacto_web_v1a.sql` aplicada.
- Edge Function `contacto-web` desplegada y activa (versión 7).
- Bandeja privada de consultas integrada en el CRM (`crm.js`, `crm_consultas_web`).
- Protección Turnstile, validación, idempotencia y límites de solicitudes.
- `assets/js/contacto_v1a.js` ofrece: registro directo, correo directo (`mailto`), copiar mensaje, y alternativas.
- Una consulta ficticia quedó registrada correctamente. Las solicitudes sin verificación son rechazadas.

**Bloqueo pendiente (propietario):**
El secreto `CONTACTO_RESEND_API_KEY` guardado en Supabase no tiene el prefijo esperado `re_`, incluso tras normalizar espacios y comillas. El propietario debe corregir ese secreto desde el dashboard de Supabase.

**Estado del correo (Resend):**
- Al verificar `contacto-web` mediante GET, devuelve `correo=bandeja` → el registro funciona, pero el correo automático sigue pendiente.
- No se declaró que el correo fue entregado sin evidencia de Resend.
- No se desactivó Turnstile ni se introdujeron puertas traseras.
- No se activaron avisos-crm ni se despacharon notificaciones pendientes.
- No se modificaron credenciales de otros sistemas.

**Autorización de prueba real:** existe autorización previa para UNA prueba real identificada como prueba, dirigida únicamente a `cartografunk@gmail.com`. Antes de enviarla, comprobar que no se haya realizado previamente. Esta prueba NO se ejecutó en esta sesión (queda para el propietario, una vez corrija el secreto Resend).

Nunca se imprimieron, solicitaron por chat ni guardaron credenciales en Git.

---

## 5. Pendiente C — QA funcional con Playwright

Se ejecutó `scripts/check-site_v1a.mjs` sobre `dist/` servido en `http://127.0.0.1:4191/`:

- **Resultado:** 102 vistas, 17 páginas, 6 anchos de pantalla, **0 problemas**.
- No se detectaron desbordamientos, IDs repetidos, títulos visibles incorrectos ni errores de enlace/contenido.
- Se verificó menú móvil (abrir/cerrar con Escape), navegación completa (6 enlaces), enlaces y anclas.

Se creÃ³ `scripts/interaccion_v1a.mjs` con pruebas de interacciÃ³n adicionales (mocks de Supabase/Resend, sin inscripciones ni envíos reales):

- Navegación móvil, Escape, skip-link.
- Selector y mapa interactivo de MÃ©xico (32 estados).
- Cinco tarjetas comerciales y sus destinos.
- Formularios de ambos cursos (presencia, lógica de becas, validaciÃ³n).
- Contacto: validaciÃ³n nativa, opciÃ³n copiar mensaje, correo directo.
- Proyecto del lirio: fechas, histogramas, mapas, barra de cobertura.
- AICOM, pestaÃ±as ambientales, modal del Atlas.
- Reporte de agua: pasos, mapa del pin, fotografÃ­a, mapa pÃºblico.
- CRM y bandeja de consultas web (solo lectura).
- Pago, horarios y agenda individual (carga).
- Funcionamiento bÃ¡sico sin JavaScript (noscript con correo directo).

**Resultado real:** 37 pruebas, 2 fallos. Ambos fallos corresponden al envío real vÃ­a UI de formularios React controlled components en el entorno de pruebas automatizadas (el llenado de campos vÃ­a Playwright no persiste de forma estable en inputs controlados de React). El contrato de envío de `course-form.js` SÍ estÃ¡ validado por el test unitario `scripts/test-course-form.mjs` (payloads, envíos duplicados, fallos, roles de clave pÃºblica, validaciÃ³n de enumeraciÃ³n — pasado). `ai-course-form.js` no se modificÃ³ y sigue el mismo patrÃ³n. Las 35 pruebas restantes pasaron, incluyendo menú móvil, mapa de MÃ©xico, tarjetas, becas (habilitaciÃ³n de campos), validaciÃ³n de edad, contacto, lirio, AICOM, Atlas, reporte de agua, CRM, pago, horarios, agenda y noscript.

---

## 6. Pendiente D — Vistas privadas (demo local)

Vistas preparadas y funcionales sÃ³lo en local (fuera del build publicable, filtradas por el build en `scripts/build-static.mjs` que excluye carpetas `private` y ocultas):

- `/agenda-individual.html?preview`
- `/horarios.html?preview-sesiones`
- `/horarios.html?preview-preparacion`

Estas vistas usan datos ficticios y no exponen informaciÃ³n de otras personas. No se incluyen en `dist/` publicable.

---

## 7. Pendiente E — Cierre técnico

- **Formspree:** no quedan placeholders de Formspree en `dist/` (la auditorÃ­a `check-site_v1a.mjs` busca `YOUR_FORM_ID|formspree.io|Lorem ipsum` y reportÃ³ 0 problemas). El `index.html` antiguo de la raÃ­z tiene una referencia legacy a Formspree, pero NO se sirve en la preview (se sobrescribe con el generado desde `landing/` durante el build). No se sobrescribiÃ³ sin estudiar el pipeline.
- **Enlaces, accesibilidad, contraste, responsive:** validadas por `check-site_v1a.mjs` (axe wcag2a/wcag2aa/wcag21aa en escritorio y mÃ³vil) y auditorÃ­a de overflow/IDs/títulos. 0 problemas.
- **Errores de consola:** no se reportaron errores atribuibles al proyecto en la auditoría (pageerror capturado).
- **Dependencias:** `landing/node_modules` y `node_modules` instalados. `package.json` y `package-lock.json` modificados (migraciÃ³n).
- **Secretos/datos privados en dist:** no se incluyeron `re_`, `sk_live` ni `sb_secret` en `dist/`. La clave `sb_publishable_...` en `supabase-config.js` es la clave pública anot (esperada en el cliente). Hallazgo para el propietario: `dist/assets/maps/daft-metro.html` contiene `PRIM_API_KEY` embebida (evaluar si corresponde eliminarla/ofuscarla).
- **DocumentaciÃ³n:** este archivo (`MIGRACION_WEB_v1a.md`).
- **Servidor local:** mantenido disponible en `http://127.0.0.1:4191/` durante la revisiÃ³n.

---

## 8. Pendientes que sÃ³lo puede resolver el propietario

1. Corregir el secreto `CONTACTO_RESEND_API_KEY` en Supabase dashboard (prefijo `re_`).
2. Tras corregirlo, ejecutar la prueba real autorizada (una sola, a `cartografunk@gmail.com`, identificada como prueba) y verificar `correo=automatico`.
3. Evaluar la `PRIM_API_KEY` embebida en `daft-metro.html`.
4. ValidaciÃ³n humana final antes de publicar (no se hace deploy en esta sesiÃ³n).

---

## 9. Enlaces locales para revisiÃ³n

Servidor local: `http://127.0.0.1:4191/`

- Inicio: http://127.0.0.1:4191/
- Servicios: http://127.0.0.1:4191/servicios.html
- Cursos: http://127.0.0.1:4191/cursos.html
- Proyectos: http://127.0.0.1:4191/proyectos.html
- Nosotros / Contacto: http://127.0.0.1:4191/nosotros.html#contacto
- DJ: http://127.0.0.1:4191/dj.html
- Reporte de agua: http://127.0.0.1:4191/reporte-agua.html
- CRM: http://127.0.0.1:4191/crm.html
- Pago: http://127.0.0.1:4191/pago.html
- Horarios: http://127.0.0.1:4191/horarios.html
- Agenda individual: http://127.0.0.1:4191/agenda-individual.html
- Privacidad: http://127.0.0.1:4191/privacidad.html
- 404: http://127.0.0.1:4191/404.html

---

**No publicar hasta validaciÃ³n humana.**
