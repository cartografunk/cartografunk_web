// Pruebas de interaccion funcional con Playwright.
// Mockeamos Supabase/Resend para evitar inscripciones, pagos, reportes o envíos reales.
import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const baseURL = process.env.CF_PREVIEW || 'http://127.0.0.1:4191/';
const folder = 'out/qa_v1a/interaccion';
await mkdir(folder, { recursive: true });

const results = [];
const origin = new URL(baseURL).origin;

// Turnstile sintetico (como en check-site_v1a.mjs).
const turnstileChallenge = 'window.turnstile={render(el,o){o.callback("synthetic");return 1;},reset(){}};';

const supabaseMock = async (route) => {
  const req = route.request();
  const u = new URL(req.url());
  if (u.pathname.includes('/functions/v1/contacto-web')) {
    if (req.method() === 'GET') {
      return route.fulfill({ status: 200, contentType: 'application/json',
        body: JSON.stringify({ status: 'disponible', correo: 'bandeja', verificacion: 'turnstile' }) });
    }
    return route.fulfill({ status: 200, contentType: 'application/json',
      body: JSON.stringify({ status: 'registrado', id: 'mock-id', correo_aceptado_en: null }) });
  }
  if (u.pathname.includes('/rest/v1/rpc/registrar_inscripcion')) {
    return route.fulfill({ status: 204, body: '' });
  }
  if (u.pathname.includes('/rest/v1/rpc/') || u.pathname.includes('/auth/v1/')) {
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({}) });
  }
  return route.continue();
};

const browser = await chromium.launch({ headless: true });

const pageFor = async (viewport = { width: 1440, height: 900 }, mobile = false) => {
  const context = await browser.newContext({
    viewport, isMobile: mobile, hasTouch: mobile, reducedMotion: 'reduce', locale: 'es-MX',
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  await page.route('**/*', async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    if (u.hostname.endsWith('supabase.co') || u.hostname.includes('supabase')) return supabaseMock(route);
    if (u.host === 'plausible.io') return route.fulfill({ contentType: 'text/javascript', body: '' });
    if (u.hostname === 'challenges.cloudflare.com') return route.fulfill({ contentType: 'text/javascript', body: turnstileChallenge });
    if (req.method() !== 'GET') return route.abort();
    if (u.origin !== origin && /\.(?:png|jpg|webp|mp3|wav)$/.test(u.pathname)) return route.abort();
    return route.continue();
  });
  return { context, page };
};

const add = (name, ok, detail = '') => results.push({ name, ok, detail });
const expectOk = async (label, fn) => {
  try { await fn(); add(label, true); }
  catch (e) { add(label, false, e.message.slice(0, 200)); }
};

const setVal = async (page, selector, value) => {
  await page.evaluate(({ sel, val }) => {
    const el = document.querySelector(sel);
    if (!el) return false;
    el.value = val;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }, { sel: selector, val: value });
};
const setChecked = async (page, selector) => {
  await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return;
    el.checked = true;
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }, selector);
};

// 1. Navegación móvil, Escape y foco (nosotros.html#contacto)
{
  const { context, page } = await pageFor({ width: 390, height: 844 }, true);
  await page.goto(baseURL + 'nosotros.html', { waitUntil: 'domcontentloaded' });
  await expectOk('menu movil se abre y cierra con Escape', async () => {
    await page.locator('.nav-toggle').click();
    if (!(await page.locator('#siteMenu').isVisible())) throw new Error('menu no se abri�');
    await page.keyboard.press('Escape');
    if (await page.locator('#siteMenu').isVisible()) throw new Error('menu no se cierra con Escape');
  });
  await expectOk('skip-link apunta a #contenido', async () => {
    const skip = page.locator('.skip-link');
    if (!(await skip.count())) throw new Error('falta .skip-link');
    const href = await skip.getAttribute('href');
    if (href !== '#contenido') throw new Error('skip-link no apunta a #contenido: ' + href);
  });
  await expectOk('formulario de contacto renderizado', async () => {
    if (!(await page.locator('#contactForm').count())) throw new Error('falta #contactForm');
  });
  await context.close();
}

// 2. Selector y mapa interactivo de M�xico (index)
{
  const { context, page } = await pageFor();
  await page.goto(baseURL, { waitUntil: 'domcontentloaded' });
  await expectOk('mapa de Mexico presente con 32 estados', async () => {
    const n = await page.locator('#hero-map use[data-state]').count();
    if (n !== 32) throw new Error('se esperaban 32 estados, hay ' + n);
  });
  await expectOk('selector de estado cambia etiqueta activa', async () => {
    const select = page.locator('#map-state');
    await select.waitFor({ state: 'visible' });
    await select.selectOption({ label: 'Aguascalientes' });
    const active = await page.locator('.map-annotation text').textContent();
    if (!/Aguascalientes/.test(active)) throw new Error('etiqueta no cambi�: ' + active);
  });
  await expectOk('clic en estado actualiza selecci�n', async () => {
    await page.locator('#hero-map use[data-state="Oaxaca"]').first().click();
    const active = await page.locator('.map-annotation text').textContent();
    if (!/Oaxaca/.test(active)) throw new Error('clic no actualiz�: ' + active);
  });
  await context.close();
}

// 3. Las cinco tarjetas comerciales y sus destinos (index)
{
  const { context, page } = await pageFor();
  await page.goto(baseURL, { waitUntil: 'domcontentloaded' });
  const tiles = ['territorio', 'ambiente', 'datos', 'cursos', 'dj'];
  for (const id of tiles) {
    await expectOk('tarjeta ' + id + ' tiene enlace de destino', async () => {
      const tile = page.locator('.service-tile.tile-' + id);
      if (!(await tile.count())) throw new Error('falta tarjeta ' + id);
      const href = await tile.getAttribute('href');
      if (!href) throw new Error('tarjeta ' + id + ' sin href');
    });
  }
  await context.close();
}

// 4. Formularios de ambos cursos + 5. Becas, validaci�n y reintentos (cursos)
{
  const { context, page } = await pageFor();
  await page.goto(baseURL + 'cursos.html', { waitUntil: 'domcontentloaded' });
  await expectOk('formulario cartografia presente', async () => {
    if (!(await page.locator('#courseForm').count())) throw new Error('falta #courseForm');
  });
  await expectOk('formulario IA presente', async () => {
    if (!(await page.locator('#aiCourseForm').count())) throw new Error('falta #aiCourseForm');
  });
  await expectOk('validacion envia y resetea cartografia', async () => {
    await setVal(page, '#courseForm input[name="nombre"]', 'QA');
    await setVal(page, '#courseForm input[name="email"]', 'qa@example.com');
    await setVal(page, '#courseForm input[name="whatsapp"]', '5512345678');
    await page.selectOption('#courseForm select[name="experiencia_qgis"]', 'Nunca');
    await page.selectOption('#courseForm select[name="horario_preferido"]', 'Entre semana - Matutino');
    await setVal(page, '#courseForm textarea[name="que_descubrir"]', 'Mi ciudad');
    await setVal(page, '#courseForm input[name="primera_palabra"]', 'Territorio');
    await setVal(page, '#courseForm textarea[name="creencia_a_probar"]', 'Distancias');
    await page.click('#courseForm button[type="submit"]');
    const status = await page.locator('#courseFormStatus').textContent();
    if (!/\u00a1Solicitud enviada!/.test(status)) throw new Error('estado inesperado: ' + status);
  });
  await expectOk('IA precio completo deshabilita campos de beca', async () => {
    await setChecked(page, '#aiCourseForm input[value="precio_completo"]');
    await page.waitForTimeout(100);
    const aporte = await page.locator('#aiCourseForm input[name="aporte_mxn"]').isDisabled();
    const exchange = await page.locator('#aiCourseForm textarea[name="propuesta_intercambio"]').isDisabled();
    if (!aporte || !exchange) throw new Error('campos de beca no deshabilitados: aporte=' + aporte + ' exchange=' + exchange);
  });
  await expectOk('IA beca habilita campos y formulario es valido', async () => {
    await setChecked(page, '#aiCourseForm input[value="beca"]');
    await page.waitForTimeout(100);
    const aporte = await page.locator('#aiCourseForm input[name="aporte_mxn"]').isDisabled();
    if (aporte) throw new Error('aporte_mxn no habilitado al pedir beca');
    await setVal(page, '#aiCourseForm input[name="aporte_mxn"]', '600');
    await setVal(page, '#aiCourseForm textarea[name="propuesta_intercambio"]', 'Difusion en redes del curso.');
    const estado = await page.evaluate(() => document.getElementById('aiCourseForm').reportValidity());
    if (!estado) throw new Error('formulario IA con beca no es valido');
  });
  await expectOk('validacion rechaza edad invalida (no envia)', async () => {
    await setChecked(page, '#aiCourseForm input[value="precio_completo"]');
    await setVal(page, '#aiCourseForm input[name="edad"]', '200');
    const valido = await page.evaluate(() => document.getElementById('aiCourseForm').reportValidity());
    if (valido) throw new Error('la edad 200 deberia ser invalida');
  });
  await context.close();
}

// 6. Contacto: errores, confirmacion y alternativa de correo (nosotros#contacto)
{
  const { context, page } = await pageFor();
  await page.goto(baseURL + 'nosotros.html#contacto', { waitUntil: 'domcontentloaded' });
  await expectOk('validacion nativa bloquea envio con campos vacios', async () => {
    await page.click('button[type=submit]');
    await page.waitForTimeout(300);
    const status = await page.locator('#formStatus').textContent();
    if (status !== '') throw new Error('el envio no debia procesarse: ' + status);
  });
  await expectOk('textarea tiene minlength y required', async () => {
    const min = await page.locator('textarea[name="mensaje"]').getAttribute('minlength');
    const req = await page.locator('textarea[name="mensaje"]').getAttribute('required');
    if (min !== '10' || req === null) throw new Error('falta validacion nativa: min=' + min + ' req=' + req);
  });
  await expectOk('opcion copiar mensaje presente', async () => {
    if (!(await page.locator('#copyMessage').count())) throw new Error('falta #copyMessage');
  });
  await expectOk('correo directo presente', async () => {
    if (!(await page.locator('a[href^="mailto:cartografunk@gmail.com"]').count())) throw new Error('falta mailto directo');
  });
  await context.close();
}

// 7. Proyecto del lirio: fechas, histogramas y mapas (proyectos)
{
  const { context, page } = await pageFor();
  await page.goto(baseURL + 'proyectos.html#lirio-case', { waitUntil: 'domcontentloaded' });
  await expectOk('cambiar fecha del lirio actualiza mapa', async () => {
    await page.locator('.lirio-tab[data-lirio-date="20260508"]').click();
    await page.waitForTimeout(150);
    const src = await page.locator('#lirioImage').getAttribute('src');
    if (!/20260508/.test(src)) throw new Error('fecha no aplicada: ' + src);
  });
  await expectOk('cambiar a histograma', async () => {
    await page.locator('[data-lirio-view="hist"]').click();
    await page.waitForTimeout(150);
    const src = await page.locator('#lirioImage').getAttribute('src');
    if (!/hist/.test(src)) throw new Error('no cambio a histograma: ' + src);
  });
  await expectOk('barra de cobertura interactiva', async () => {
    await page.locator('.coverage-row[data-lirio-date="20260222"]').click();
    await page.waitForTimeout(150);
    const active = await page.locator('.coverage-row.active .coverage-date').textContent();
    if (!/22 Feb/.test(active)) throw new Error('cobertura no activada: ' + active);
  });
  await context.close();
}

// 8. AICOM pestanas ambientales y modal del Atlas (proyectos)
{
  const { context, page } = await pageFor();
  await page.goto(baseURL + 'proyectos.html', { waitUntil: 'domcontentloaded' });
  await expectOk('pestana ambiental cambia panel', async () => {
    await page.locator('[data-amb-tab="cus"]').click();
    await page.waitForTimeout(150);
    const active = await page.locator('.amb-panel.active').textContent();
    if (!/Cambio de Uso de Suelo/.test(active)) throw new Error('panel ambiental no cambio');
  });
  await expectOk('pestana AICOM cambia mapa', async () => {
    await page.locator('[data-aicom-map="cjng"]').click();
    await page.waitForTimeout(150);
    const caption = await page.locator('#aicomCaption').textContent();
    if (!/CJNG/.test(caption)) throw new Error('AICOM no cambio: ' + caption);
  });
  await expectOk('modal del Atlas se abre y cierra', async () => {
    await page.locator('[data-project-modal="atlasModal"]').click();
    await page.waitForTimeout(150);
    if (!(await page.locator('#atlasModal').isVisible())) throw new Error('modal no se abri�');
    await page.locator('[data-close-modal]').click();
    await page.waitForTimeout(150);
    if (await page.locator('#atlasModal').isVisible()) throw new Error('modal no se cerro');
  });
  await context.close();
}

// 9. Reporte de agua: mapa, fotografia y pasos (reporte-agua)
{
  const { context, page } = await pageFor();
  await page.goto(baseURL + 'reporte-agua.html', { waitUntil: 'domcontentloaded' });
  await expectOk('paso 1 de 4 presente', async () => {
    const txt = await page.locator('#pasoActual').textContent();
    if (!/Paso 1 de 4/.test(txt)) throw new Error('paso incorrecto: ' + txt);
  });
  await expectOk('mapa del pin presente', async () => {
    if (!(await page.locator('#mapaPin').count())) throw new Error('falta #mapaPin');
  });
  await expectOk('input de fotografia presente', async () => {
    if (!(await page.locator('#fotoReporte').count())) throw new Error('falta #fotoReporte');
  });
  await expectOk('mapa publico presente', async () => {
    if (!(await page.locator('#mapaPublico').count())) throw new Error('falta #mapaPublico');
  });
  await context.close();
}

// 10. CRM y consultas web (crm) — solo carga y lectura, sin escritura
{
  const { context, page } = await pageFor();
  await page.goto(baseURL + 'crm.html', { waitUntil: 'domcontentloaded' });
  await expectOk('CRM renderiza vista de login', async () => {
    if (!(await page.locator('#loginView').count())) throw new Error('falta #loginView');
  });
  await expectOk('bandeja de consultas web presente', async () => {
    if (!(await page.locator('#webRequests').count())) throw new Error('falta #webRequests');
  });
  await context.close();
}

// 11. Pago, horarios y agenda individual (carga, sin envío real)
{
  const { context, page } = await pageFor();
  await page.goto(baseURL + 'pago.html', { waitUntil: 'domcontentloaded' });
  await expectOk('pago carga estado inicial', async () => {
    const txt = await page.locator('#paymentStatus').textContent();
    if (!txt) throw new Error('sin estado de pago');
  });
  await page.goto(baseURL + 'horarios.html', { waitUntil: 'domcontentloaded' });
  await expectOk('horarios carga', async () => {
    if (!(await page.locator('#availabilityForm').count())) throw new Error('falta #availabilityForm');
  });
  await page.goto(baseURL + 'agenda-individual.html', { waitUntil: 'domcontentloaded' });
  await expectOk('agenda individual carga', async () => {
    if (!(await page.locator('#sessionCards').count())) throw new Error('falta #sessionCards');
  });
  await context.close();
}

// 12. Funcionamiento basico sin JavaScript (nosotros#contacto noscript)
{
  const { context, page } = await pageFor();
  await page.goto(baseURL + 'nosotros.html#contacto', { waitUntil: 'domcontentloaded', javaScriptEnabled: false });
  await expectOk('noscript ofrece correo directo sin JS', async () => {
    const txt = await page.locator('noscript').textContent();
    if (!/cartografunk@gmail.com/.test(txt)) throw new Error('noscript sin correo directo');
  });
  await context.close();
}

try {
  await writeFile(path.join(folder, 'interaccion_v1a.json'), JSON.stringify({ results }, null, 2));
} catch {}
const fallos = results.filter(r => !r.ok);
console.log('Pruebas de interaccion:', results.length, 'Fallos:', fallos.length);
for (const r of results) {
  console.log((r.ok ? 'OK' : 'FAIL') + ' ' + r.name + (r.ok ? '' : ' — ' + r.detail));
}
if (fallos.length) process.exitCode = 1;
