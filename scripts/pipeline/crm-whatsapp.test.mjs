import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';

const root = path.resolve(import.meta.dirname, '../..');
const source = await fs.readFile(path.join(root, 'assets/js/crm-payments.js'), 'utf8');
const course = 'Agentes de IA para hacer mi tesis y todo lo que no quiero hacer';

async function draft(lead, detail, options = {}) {
  const listeners = new Map();
  const elements = new Map();
  const tabs = [];
  const element = id => {
    if (!elements.has(id)) elements.set(id, {
      dataset: {}, handlers: new Map(), addEventListener(name, fn) { this.handlers.set(name, fn); }, replaceChildren() {}, hidden: false,
      textContent: '', disabled: false,
    });
    return elements.get(id);
  };
  const context = {
    document: { getElementById: element, createElement() { return { append() {}, addEventListener() {}, textContent: '' }; },
      addEventListener(name, listener) { listeners.set(name, listener); },
      dispatchEvent(event) { listeners.get(event.type)?.(event); } },
    CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options.detail; } },
    window: {
      CARTOGRAFUNK_SUPABASE: { url: 'https://example.invalid', publishableKey: 'public' },
      CARTOGRAFUNK_CRM: {
        async rpc(name) {
          if (name === 'crm_pagos_detalle') return detail;
          if (name === 'crm_enlace_pago') return options.noLink ? null : '00000000-0000-4000-8000-000000000001';
          if (name === 'crm_config_ia') return { cierre_at: '2026-12-07T02:00:00Z',
            bloques_confirmados: options.slots ?? ['4-19', '6-16'] };
          if (name === 'crm_contacto_estados') return [options.contacts ?? {}];
          if (name === 'crm_invitaciones_horario') return options.invitations ?? [
            { inscripcion_id: lead.id, token: '00000000-0000-4000-8000-000000000002', respondio_at: null,
              pago_habilitado: false, opciones: [] },
            { inscripcion_id: 'voter1', token: 'voter1', respondio_at: '2026-11-29T12:00:00Z',
              pago_habilitado: true, opciones: ['4-19'] },
            { inscripcion_id: 'voter2', token: 'voter2', respondio_at: '2026-11-29T12:00:00Z',
              pago_habilitado: true, opciones: ['6-16'] },
          ];
          throw new Error(name);
        },
      },
      open() {
        const tab = { location: { href: '' }, opener: null, close() { this.closed = true; } };
        tabs.push(tab);
        return tab;
      },
    },
    location: { origin: 'https://cartografunk.com' },
    navigator: { clipboard: { async writeText() {} } },
    Date: class extends Date {
      constructor(...args) { super(...(args.length ? args : [options.now ?? '2026-11-30T12:00:00Z'])); }
      static now() { return Date.parse(options.now ?? '2026-11-30T12:00:00Z'); }
    },
    async fetch(url) {
      if (url.startsWith('/templates/')) {
        const name = new URL(url, 'https://cartografunk.com').pathname.split('/').at(-1);
        return { ok: true, async text() { return fs.readFile(path.join(root, 'templates', name), 'utf8'); } };
      }
      return { ok: true, async json() { return options.payment ?? {
        costo_mxn: 1500, anticipo_sugerido_mxn: 450, declarado_mxn: 0, beca_aprobada: false,
      }; } };
    },
  };
  vm.runInNewContext(source, context);
  const button = { disabled: false };
  if (options.modal) {
    await listeners.get('crm:lead')({ detail: lead });
    await element('openPaymentWhatsapp').handlers.get('click')();
  } else await listeners.get('crm:whatsapp')({ detail: { lead, button } });
  assert.equal(tabs.length, 1);
  if (tabs[0].closed) return { error: element(options.modal ? 'paymentActionStatus' : 'dashboardStatus').textContent };
  assert.equal(button.disabled, false);
  const url = new URL(tabs[0].location.href);
  assert.equal(url.hostname, 'api.whatsapp.com');
  assert.equal(url.pathname, '/send');
  assert.equal(url.searchParams.get('phone'), '525555555555');
  return { message: url.searchParams.get('text'), error: null,
    buttonText: element('openPaymentWhatsapp').textContent,
    followupState: element('paymentFollowupState').textContent };
}

const lead = { id: 'lead', nombre: 'Ana', curso: course, curso_id: 'course',
  whatsapp: '5555555555', estatus: 'interesado', respuestas: { solicita_beca: false } };

test('WhatsApp de la lista prepara pago completo con enlace personal', async () => {
  const { message } = await draft(lead, { verificado_mxn: 0, anticipo_minimo_mxn: 450,
    solicita_beca: false, beca_aprobada: false, pagos: [] });
  assert.match(message, /anticipo de \$450/);
  assert.match(message, /🤠/);
  assert.match(message, /dos horarios:\n\njueves 7–9 pm\nsábado 4–6 pm/);
  assert.match(message, /\/pago#00000000-0000-4000-8000-000000000001/);
  assert.doesNotMatch(message, /\.(?:\s|$)/);
});

test('WhatsApp de la lista usa acuse cuando la beca sigue pendiente', async () => {
  const { message } = await draft({ ...lead, respuestas: { solicita_beca: true, aporte_mxn: 600 } },
    { verificado_mxn: 0, anticipo_minimo_mxn: 450,
      solicita_beca: true, beca_aprobada: false, pagos: [] });
  assert.match(message, /Recibí tu solicitud de beca/);
  assert.doesNotMatch(message, /transferencia a/);
});

test('WhatsApp de la lista usa votación después del pago verificado', async () => {
  const { message } = await draft(lead, { verificado_mxn: 450, anticipo_minimo_mxn: 450,
    solicita_beca: false, beca_aprobada: false, pagos: [] });
  assert.match(message, /\/horarios#00000000-0000-4000-8000-000000000002/);
  assert.doesNotMatch(message, /transferencia a/);
});

test('beca aprobada ofrece 30% y opción de completar el total en el formulario', async () => {
  const { message } = await draft({ ...lead, respuestas: { solicita_beca: true, aporte_mxn: 600 } },
    { verificado_mxn: 0, anticipo_minimo_mxn: 180, solicita_beca: true, beca_aprobada: true, pagos: [] },
    { payment: { costo_mxn: 600, anticipo_sugerido_mxn: 180, declarado_mxn: 0, beca_aprobada: true } });
  assert.match(message, /aprobada tu beca/);
  assert.match(message, /anticipo de \$180/);
});

test('sin horarios confirmados no prepara cobro', async () => {
  const result = await draft(lead, { verificado_mxn: 0, anticipo_minimo_mxn: 450,
    solicita_beca: false, beca_aprobada: false, pagos: [] }, { slots: [] });
  assert.match(result.error, /Confirma al menos un horario/);
});

test('un grupo se anuncia como un horario', async () => {
  const { message } = await draft(lead, { verificado_mxn: 0, anticipo_minimo_mxn: 450,
    solicita_beca: false, beca_aprobada: false, pagos: [] }, { slots: ['4-19'] });
  assert.match(message, /un horario:\n\njueves 7–9 pm/);
  assert.doesNotMatch(message, /sábado 4–6 pm/);
});

test('sin enlace individual muestra error visible', async () => {
  const { error } = await draft(lead, { verificado_mxn: 0, anticipo_minimo_mxn: 450,
    solicita_beca: false, beca_aprobada: false, pagos: [] }, { noLink: true });
  assert.match(error, /no tiene enlace individual/);
});

test('después de 48 horas ofrece toque 2 sólo una vez', async () => {
  const { message } = await draft(lead, { verificado_mxn: 0, anticipo_minimo_mxn: 450,
    solicita_beca: false, beca_aprobada: false, pagos: [] },
  { contacts: { toque_1_at: '2026-11-27T12:00:00Z' } });
  assert.match(message, /por si se te pasó/);
  assert.match(message, /🤠/);
  assert.match(message, /Los horarios disponibles son:\njueves 7–9 pm\nsábado 4–6 pm/);
});

test('el recordatorio anuncia grupos tentativos si todavía no se confirmaron', async () => {
  const { message, error } = await draft(lead, { verificado_mxn: 0, anticipo_minimo_mxn: 450,
    solicita_beca: false, beca_aprobada: false, pagos: [] },
    { slots: [], contacts: { toque_1_at: '2026-11-27T12:00:00Z' } });
  assert.equal(error, null, error);
  assert.match(message, /por si se te pasó/);
  assert.doesNotMatch(message, /Los horarios disponibles son:/);
  assert.match(message, /Horarios tentativos que estamos armando:\njueves 7–9 pm\nsábado 4–6 pm/);
});

test('la propuesta tentativa minimiza días distintos', async () => {
  const { message } = await draft(lead, { verificado_mxn: 0, anticipo_minimo_mxn: 450,
    solicita_beca: false, beca_aprobada: false, pagos: [] },
    { slots: [], contacts: { toque_1_at: '2026-11-27T12:00:00Z' }, invitations: [
      { inscripcion_id: 'voter1', pago_habilitado: true, respondio_at: '2026-11-29T12:00:00Z',
        opciones: ['4-19', '5-19'] },
      { inscripcion_id: 'voter2', pago_habilitado: true, respondio_at: '2026-11-29T12:00:00Z',
        opciones: ['6-16'] },
    ] });
  assert.match(message, /Horarios tentativos que estamos armando:\njueves 7–9 pm\nsábado 4–6 pm/);
  assert.doesNotMatch(message, /viernes 7–9 pm/);
});

test('la ficha permite insistir antes de 48 horas sin horarios confirmados', async () => {
  const { message, error, buttonText, followupState } = await draft(lead, { verificado_mxn: 0, recibido_mxn: 0,
    costo_mxn: 900, anticipo_minimo_mxn: 270, solicita_beca: true,
    beca_aprobada: true, aporte_mxn: 900, pagos: [] },
    { modal: true, slots: [], contacts: { toque_1_at: '2026-11-30T11:00:00Z' },
      payment: { costo_mxn: 900, anticipo_sugerido_mxn: 270, declarado_mxn: 0, beca_aprobada: true } });
  assert.equal(error, null, error);
  assert.match(message, /por si se te pasó/);
  assert.match(message, /anticipo de \$270/);
  assert.match(buttonText, /Insistir ahora · toque 2/);
  assert.match(followupState, /Toque 1 de 3 enviado/);
});

test('el 5 de diciembre ofrece el último aviso una sola vez', async () => {
  const { message, error } = await draft(lead, { verificado_mxn: 0, anticipo_minimo_mxn: 450,
    solicita_beca: false, beca_aprobada: false, pagos: [] },
    { now: '2026-12-05T12:00:00Z', contacts: { toque_1_at: '2026-11-30T12:00:00Z',
      toque_2_at: '2026-12-02T12:00:00Z' } });
  assert.equal(error, null, error);
  assert.match(message, /mañana a las 8 pm cierro/);
});

test('el anticipo registrado bloquea mensajes de cobro', async () => {
  const { message } = await draft(lead, { verificado_mxn: 450, anticipo_minimo_mxn: 450,
    solicita_beca: false, beca_aprobada: false, pagos: [] });
  assert.doesNotMatch(message, /anticipo de/);
});
