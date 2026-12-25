(() => {
  'use strict';

  const config = window.CARTOGRAFUNK_SUPABASE;
  const aiCourseId = 'a77e51c2-441a-4bac-9a25-922aa99ab323';
  const sessionKey = 'cartografunk-crm-session';
  const $ = id => document.getElementById(id);
  const stages = [
    ['interesado', 'Interesado'], ['contactado', 'Contactado'],
    ['inscrito', 'Inscrito'], ['pagado', 'Pagado'],
    ['completado', 'Completado'], ['perdido', 'Perdido'],
  ];
  const stageNames = Object.fromEntries(stages);
  const state = { session: null, summary: null, rows: [], totalRows: 0, offset: 0,
    limit: 50, queue: null, selected: null, listRequest: 0, contactStates: {},
    contactDrafts: new Map(), contactDraftKinds: new Map(), savingContacts: new Set(), funnelFacts: new Map(),
    scheduleConfig: null };

  const operationalSteps = [
    ['sin_contacto', 'Primer contacto pendiente', 'Enviar primer WhatsApp'],
    ['beca_pendiente', 'Beca por decidir', 'Resolver solicitud de beca'],
    ['espera_pago', 'Esperando pago', 'Dar seguimiento al pago'],
    ['comprobante_pendiente', 'Comprobante nuevo', 'Revisar comprobante y saldo'],
    ['apartado', 'Lugar apartado', 'Enviar votación de horarios'],
    ['voto_recibido', 'Votó horarios', 'Armar propuesta de grupo'],
    ['grupo_confirmado', 'Grupo confirmado', 'Preparar sesiones y Meet'],
    ['cerrado', 'Cerrado', 'Sin siguiente acción'],
  ];

  function operationalStep(fact) {
    if (!fact) return null;
    const received = Number(fact.monto_recibido_mxn) || 0;
    const minimum = Number(fact.anticipo_minimo_mxn) || 450;
    const key = ['perdido', 'completado'].includes(fact.estatus) ? 'cerrado'
      : fact.grupo_confirmado || fact.confirmado_at ? 'grupo_confirmado'
      : fact.voto_respondido_at ? 'voto_recibido'
      : received >= minimum ? 'apartado'
      : Number(fact.comprobantes_pendientes) > 0 ? 'comprobante_pendiente'
      : fact.beca_pendiente ? 'beca_pendiente'
      : fact.contactado ? 'espera_pago' : 'sin_contacto';
    const index = operationalSteps.findIndex(([name]) => name === key);
    const [, label, next] = operationalSteps[index];
    return { key, number: index + 1, label, next };
  }

  function renderOperationalFunnel() {
    if ($('courseFilter').value !== aiCourseId) return;
    const facts = [...state.funnelFacts.values()];
    const counts = new Map(operationalSteps.map(([key]) => [key, 0]));
    for (const fact of facts) {
      const step = operationalStep(fact);
      counts.set(step.key, counts.get(step.key) + 1);
    }
    $('funnelTitle').textContent = 'Paso actual del curso de IA';
    $('funnelNote').textContent = 'Totales del curso en el periodo elegido. Cada persona se cuenta una sola vez; el anticipo declarado con comprobante habilita la votación.';
    const container = $('funnelRows');
    container.dataset.mode = 'operativo';
    container.replaceChildren();
    const max = Math.max(1, ...counts.values());
    for (const [index, [key, label]] of operationalSteps.entries()) {
      const row = node('div', 'funnel-row');
      row.dataset.stage = key;
      row.append(node('span', '', `${index + 1}. ${label}`));
      const track = node('div', 'funnel-track');
      const fill = node('div', 'funnel-fill');
      fill.style.width = `${counts.get(key) / max * 100}%`;
      track.append(fill);
      row.append(track, node('strong', '', number(counts.get(key))));
      container.append(row);
    }
    const apartados = facts.filter(fact => Number(fact.monto_recibido_mxn) >= Number(fact.anticipo_minimo_mxn)).length;
    const liquidados = facts.filter(fact => Number(fact.monto_recibido_mxn) >= Number(fact.costo_mxn)).length;
    const votaron = facts.filter(fact => fact.voto_respondido_at).length;
    const rates = $('conversionRates');
    rates.replaceChildren();
    for (const [label, value] of [['Lugares apartados', apartados], ['Votaron horarios', votaron], ['Liquidados', liquidados]]) {
      const item = node('span');
      item.append(node('strong', '', number(value)), document.createTextNode(` ${label.toLowerCase()}`));
      rates.append(item);
    }
  }

  function message(id, text, kind = '') {
    const node = $(id);
    node.textContent = text;
    node.dataset.state = kind;
  }

  function showDashboard(visible) {
    if (!visible) resetWebRequests();
    $('loginView').hidden = visible;
    $('dashboardView').hidden = !visible;
    $('logoutButton').hidden = !visible;
  }

  function saveSession(value) {
    state.session = value;
    if (value) sessionStorage.setItem(sessionKey, JSON.stringify(value));
    else sessionStorage.removeItem(sessionKey);
  }

  async function authRequest(path, body, token) {
    const response = await fetch(`${config.url}/auth/v1/${path}`, {
      method: 'POST',
      headers: {
        apikey: config.publishableKey,
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
      cache: 'no-store',
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.msg || data.error_description || data.message || 'No se pudo iniciar sesión.');
    return data;
  }

  async function accessToken() {
    if (!state.session) throw new Error('Inicia sesión para continuar.');
    if (Date.now() < state.session.expiresAt - 60_000) return state.session.accessToken;
    const data = await authRequest('token?grant_type=refresh_token', {
      refresh_token: state.session.refreshToken,
    });
    saveSession({ accessToken: data.access_token, refreshToken: data.refresh_token,
      expiresAt: Date.now() + data.expires_in * 1000 });
    return state.session.accessToken;
  }

  async function rpc(name, body) {
    const response = await fetch(`${config.url}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: {
        apikey: config.publishableKey,
        Authorization: `Bearer ${await accessToken()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      cache: 'no-store',
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        throw new Error('Esta cuenta no tiene acceso al panel.');
      }
      throw new Error(data?.message || 'No se pudieron cargar los datos.');
    }
    return data;
  }

  const number = value => new Intl.NumberFormat('es-MX').format(Number(value) || 0);
  const whatsappDigits = value => {
    const digits = String(value || '').replace(/\D/g, '');
    return digits.length === 10 ? `52${digits}` : digits;
  };
  const formatDateTime = value => value ? new Intl.DateTimeFormat('es-MX', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Mexico_City',
  }).format(new Date(value)) : 'Sin programar';

  function node(tag, className, value) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (value != null) element.textContent = String(value);
    return element;
  }

  function filters() {
    return {
      p_curso_id: $('courseFilter').value || null,
      p_desde: $('dateFrom').value || null,
      p_hasta: $('dateTo').value || null,
    };
  }

  function renderSummary(data) {
    state.summary = data;
    const summary = data.resumen;
    $('metricTotal').textContent = number(summary.total);
    $('metricUncontacted').textContent = number(summary.sin_primer_contacto);
    $('metricOverdue').textContent = number(summary.vencidos);
    $('metricScholarships').textContent = number(summary.becas);
    $('priorityUncontacted').textContent = number(summary.sin_primer_contacto);
    $('priorityOverdue').textContent = number(summary.vencidos);
    $('priorityUnscheduled').textContent = number(summary.sin_programar);

    const courseSelect = $('courseFilter');
    const current = courseSelect.value;
    courseSelect.replaceChildren(new Option('Todos los cursos', ''));
    for (const course of data.cursos) courseSelect.add(new Option(course.nombre, course.id));
    courseSelect.value = current;
    $('statusFilterLabel').hidden = courseSelect.value === aiCourseId;
    $('funnelTitle').textContent = 'Embudo actual';
    $('funnelNote').textContent = 'Las tasas describen el estado interno. En el curso de IA el paso operativo se calcula con contacto, monto recibido y votación.';

    const scheduleSelect = $('scheduleCourse');
    const scheduleCurrent = scheduleSelect.value;
    scheduleSelect.replaceChildren(new Option('Selecciona un curso', ''));
    for (const course of data.cursos) scheduleSelect.add(new Option(course.nombre, course.id));
    scheduleSelect.value = scheduleCurrent || data.cursos.find(course => course.nombre.startsWith('Agentes de IA'))?.id || '';

    const container = $('funnelRows');
    delete container.dataset.mode;
    container.replaceChildren();
    const max = Math.max(1, ...stages.map(([key]) => Number(summary[key]) || 0));
    for (const [key, label] of stages) {
      const row = node('div', 'funnel-row');
      row.dataset.stage = key;
      row.append(node('span', '', label));
      const track = node('div', 'funnel-track');
      const fill = node('div', 'funnel-fill');
      fill.style.width = `${Math.max(0, Number(summary[key]) || 0) / max * 100}%`;
      track.append(fill);
      row.append(track, node('strong', '', number(summary[key])));
      container.append(row);
    }

    const total = Number(summary.total) || 0;
    const rates = [
      ['Contactados', Number(summary.contactado) + Number(summary.inscrito) + Number(summary.pagado) + Number(summary.completado)],
      ['Inscritos', Number(summary.inscrito) + Number(summary.pagado) + Number(summary.completado)],
      ['Pagados', Number(summary.pagado) + Number(summary.completado)],
    ];
    const rateBox = $('conversionRates');
    rateBox.replaceChildren();
    for (const [label, reached] of rates) {
      const item = node('span');
      item.append(node('strong', '', `${total ? Math.round(reached / total * 100) : 0}%`),
        document.createTextNode(` ${label.toLowerCase()} o en etapa posterior`));
      rateBox.append(item);
    }

    const daily = new Map((data.tendencia_30d || []).map(item => [item.dia, Number(item.total) || 0]));
    const dayKey = new Intl.DateTimeFormat('sv-SE', { year: 'numeric', month: '2-digit',
      day: '2-digit', timeZone: 'America/Mexico_City' });
    const weeks = Array.from({ length: 4 }, (_, week) => {
      let count = 0;
      for (let day = 0; day < 7; day++) {
        const date = new Date(Date.now() - (27 - week * 7 - day) * 86_400_000);
        count += daily.get(dayKey.format(date)) || 0;
      }
      return count;
    });
    const trend = $('trendBars');
    trend.replaceChildren();
    const trendMax = Math.max(1, ...weeks);
    for (let index = 0; index < weeks.length; index++) {
      const column = node('div', 'trend-week');
      const bar = node('span', 'bar');
      bar.style.height = `${Math.max(3, weeks[index] / trendMax * 100)}px`;
      column.append(node('strong', '', number(weeks[index])), bar,
        node('span', '', index === 3 ? 'Últimos 7 días' : `Hace ${4 - index} sem.`));
      trend.append(column);
    }
  }

  function renderHours(rows) {
    const totals = Array.from({ length: 24 }, () => 0);
    for (const row of rows || []) {
      const hour = Number(row.hora);
      if (Number.isInteger(hour) && hour >= 0 && hour < 24) totals[hour] = Math.max(0, Number(row.total) || 0);
    }
    const peak = Math.max(...totals);
    const peakHours = totals.flatMap((count, hour) => count === peak && peak > 0 ? [hour] : []);
    const hourLabel = hour => `${String(hour).padStart(2, '0')}:00`;
    $('hourPeak').textContent = peak
      ? `Horas con más registros: ${peakHours.slice(0, 3).map(hourLabel).join(', ')}${peakHours.length > 3 ? ' y otras horas' : ''} · ${number(peak)} por hora · ${number(totals.reduce((sum, count) => sum + count, 0))} en el periodo`
      : 'Aún no hay inscripciones en este periodo.';
    const chart = $('hourChart');
    chart.replaceChildren();
    totals.forEach((count, hour) => {
      const item = node('li', 'hour-slot');
      item.setAttribute('aria-label', `${hourLabel(hour)} a ${String(hour).padStart(2, '0')}:59: ${count} inscripciones`);
      if (count === peak && peak > 0) item.classList.add('hour-slot-peak');
      const bar = node('span', 'hour-bar');
      bar.style.height = `${count ? Math.max(8, count / peak * 112) : 2}px`;
      item.append(node('strong', '', count ? number(count) : ''), bar,
        node('span', 'hour-label', hourLabel(hour)));
      chart.append(item);
    });
  }

  async function loadSummary() {
    const [data, hours] = await Promise.all([
      rpc('crm_resumen', filters()), rpc('crm_horas_inscripcion', filters()),
    ]);
    renderSummary(data);
    renderHours(hours);
  }

  function renderRows(data) {
    state.rows = data.filas;
    state.totalRows = Number(data.total) || 0;
    const body = $('leadsBody');
    body.replaceChildren();
    if (!state.rows.length) {
      const row = node('tr');
      const cell = node('td', '', 'No hay inscripciones con estos filtros.');
      cell.colSpan = 8;
      row.append(cell);
      body.append(row);
    }
    for (const lead of state.rows) {
      const row = node('tr');
      row.dataset.leadId = lead.id;
      const paymentChoice = lead.respuestas?.solicita_beca;
      if (paymentChoice === false) row.className = 'lead-priority';
      const person = node('td');
      person.append(node('strong', '', lead.nombre), node('small', '', lead.email));
      const fact = state.funnelFacts.get(lead.id);
      const step = lead.curso_id === aiCourseId ? operationalStep(fact) : null;
      const status = node('span', 'status-pill', step
        ? `${step.number}. ${step.label}` : stageNames[lead.estatus] || lead.estatus);
      status.dataset.status = lead.estatus;
      const statusCell = node('td');
      statusCell.append(status);
      if (step) statusCell.append(
        node('small', 'step-next', `Estado CRM: ${stageNames[lead.estatus] || lead.estatus}`),
        node('small', 'step-next', `Sigue: ${step.next}`));
      const contactCell = node('td', 'contact-status');
      const contacts = state.contactStates[lead.id] || {};
      contactCell.append(node('span', '', contacts.whatsapp_at
        ? `WhatsApp: ${formatDateTime(contacts.whatsapp_at)}` : 'WhatsApp: sin registrar'));
      contactCell.append(node('span', '', contacts.correo_at
        ? `Correo: ${formatDateTime(contacts.correo_at)}` : 'Correo: sin registrar'));
      if (contacts.toque_1_at || contacts.toque_2_at || contacts.toque_3_at)
        contactCell.append(node('span', '', `Seguimiento IA: ${
          contacts.toque_3_at ? 'toque 3' : contacts.toque_2_at ? 'toque 2' : 'toque 1'}`));
      const closed = lead.estatus === 'completado' || lead.estatus === 'perdido';
      const due = node('td', !closed && lead.proximo_contacto_at && new Date(lead.proximo_contacto_at) < new Date()
        ? 'due-overdue' : 'due-unscheduled', closed ? 'Cerrado' : formatDateTime(lead.proximo_contacto_at));
      const actionCell = node('td');
      actionCell.className = 'lead-actions';
      const action = node('button', 'text-button', 'Abrir ficha');
      action.type = 'button';
      action.addEventListener('click', () => openLead(lead));
      actionCell.append(action);
      const digits = whatsappDigits(lead.whatsapp);
      if (/^\d{10,15}$/.test(digits)) {
        const whatsapp = node('button', 'text-button', 'WhatsApp con mensaje ↗');
        whatsapp.type = 'button';
        whatsapp.setAttribute('aria-label', `Preparar mensaje de WhatsApp para ${lead.nombre}`);
        if (lead.curso_id === aiCourseId && fact &&
          Number(fact.monto_recibido_mxn) < Number(fact.anticipo_minimo_mxn) &&
          !fact.beca_pendiente && contacts.toque_1_at && state.scheduleConfig) {
          const close = Date.parse(state.scheduleConfig.cierre_at);
          const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Mexico_City',
            year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
          const lastDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Mexico_City',
            year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(close - 86400000));
          const firstDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Mexico_City',
            year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(contacts.toque_1_at));
          const due = !contacts.toque_3_at && Date.now() < close &&
            ((today === lastDay && firstDay < today) || (!contacts.toque_2_at &&
              Date.now() >= Date.parse(contacts.toque_1_at) + 48 * 3600000));
          if (!due) { whatsapp.disabled = true; whatsapp.textContent = 'Seguimiento al día'; }
          else whatsapp.textContent = today === lastDay ? 'Enviar último aviso ↗' : 'Insistir por WhatsApp ↗';
        }
        whatsapp.addEventListener('click', () => document.dispatchEvent(new CustomEvent('crm:whatsapp', {
          detail: { lead, button: whatsapp },
        })));
        actionCell.append(whatsapp);
        const draft = node('div', 'whatsapp-confirm');
        draft.hidden = !state.contactDrafts.has(lead.id);
        const label = node('label', 'check-label');
        const checkbox = node('input');
        checkbox.type = 'checkbox';
        checkbox.checked = state.contactDrafts.get(lead.id) === true;
        checkbox.addEventListener('change', () => state.contactDrafts.set(lead.id, checkbox.checked));
        label.append(checkbox, document.createTextNode(' Sí lo envié'));
        const save = node('button', 'secondary-button', 'Guardar estado');
        save.type = 'button';
        save.addEventListener('click', () => saveWhatsappConfirmation(lead, checkbox, save, draft));
        draft.append(label, save);
        actionCell.append(draft);
      }
      const payment = node('span', 'payment-label', paymentChoice === false ? 'Precio completo' :
        paymentChoice === true ? 'Solicita beca' : 'Sin dato');
      payment.dataset.choice = paymentChoice === false ? 'full' : paymentChoice === true ? 'beca' : 'unknown';
      const paymentCell = node('td');
      paymentCell.append(payment);
      if (fact) paymentCell.append(node('small', 'payment-detail',
        fact.beca_pendiente ? 'Aporte por acordar' :
          `Declarado: $${number(fact.monto_recibido_mxn)} / $${number(fact.costo_mxn)} MXN`));
      row.append(person, node('td', '', lead.curso), paymentCell, statusCell, contactCell, due,
        node('td', '', formatDateTime(lead.created_at)), actionCell);
      body.append(row);
    }
    const first = state.totalRows ? state.offset + 1 : 0;
    const last = Math.min(state.offset + state.limit, state.totalRows);
    const queueNames = { precio_completo: 'precio completo', sin_contacto: 'sin primer contacto', vencidos: 'vencidos', sin_programar: 'sin programar' };
    $('resultCount').textContent = `${number(state.totalRows)} resultados${state.queue ? ` · ${queueNames[state.queue]}` : ''}`;
    $('pageLabel').textContent = `${first}–${last} de ${number(state.totalRows)}`;
    $('prevPage').disabled = state.offset === 0;
    $('nextPage').disabled = state.offset + state.limit >= state.totalRows;
  }

  async function loadRows() {
    const request = ++state.listRequest;
    const base = {
      ...filters(),
      p_estatus: $('statusFilter').value || null,
      p_busqueda: $('searchInput').value.trim() || null,
      p_limit: state.limit,
      p_offset: state.offset,
    };
    const data = state.queue === 'precio_completo'
      ? await rpc('crm_prioridad_precio', base)
      : await rpc('crm_listar_inscripciones', {
        ...base, p_cola: state.queue || ($('pendingOnly').checked ? 'pendientes' : null),
      });
    if (request !== state.listRequest) return;
    const ids = data.filas.map(lead => lead.id);
    const [contacts, facts, scheduleConfig] = await Promise.all([
      ids.length ? rpc('crm_contacto_estados', { p_inscripcion_ids: ids }) : Promise.resolve([]),
      rpc('crm_embudo_ia', { p_desde: base.p_desde, p_hasta: base.p_hasta }),
      rpc('crm_config_ia', {}),
    ]);
    if (request !== state.listRequest) return;
    state.contactStates = Object.fromEntries(contacts.map(item => [item.inscripcion_id, item]));
    state.funnelFacts = new Map(facts.map(item => [item.id, item]));
    state.scheduleConfig = scheduleConfig;
    renderRows(data);
    renderOperationalFunnel();
  }

  async function saveWhatsappConfirmation(lead, checkbox, button, draft) {
    if (state.savingContacts.has(lead.id)) return;
    if (!checkbox.checked) {
      state.contactDrafts.delete(lead.id);
      state.contactDraftKinds.delete(lead.id);
      draft.hidden = true;
      message('dashboardStatus', `No se registró un WhatsApp enviado a ${lead.nombre}.`);
      if (state.selected?.id === lead.id) message('paymentActionStatus', 'No se registró el envío.');
      return;
    }
    state.savingContacts.add(lead.id);
    button.disabled = true;
    message('dashboardStatus', `Guardando el envío a ${lead.nombre}…`);
    try {
      const nextContact = lead.proximo_contacto_at || null;
      await rpc('crm_guardar_seguimiento', {
        p_inscripcion_id: lead.id,
        p_estatus: lead.estatus === 'interesado' ? 'contactado' : lead.estatus,
        p_tipo: 'whatsapp',
        p_nota: state.contactDraftKinds.has(lead.id)
          ? `Seguimiento IA: ${state.contactDraftKinds.get(lead.id).replace('_', ' ')}`
          : 'WhatsApp enviado desde el panel de inscripciones.',
        p_proximo_contacto_at: nextContact,
      });
      if (lead.estatus === 'interesado') lead.estatus = 'contactado';
      state.contactDrafts.delete(lead.id);
      state.contactDraftKinds.delete(lead.id);
      await refreshAll();
      document.dispatchEvent(new CustomEvent('crm:whatsapp-saved', { detail: { id: lead.id } }));
      if (state.selected?.id === lead.id) await loadHistory(lead.id);
      $('paymentWhatsappConfirm').hidden = true;
      message('dashboardStatus', `WhatsApp enviado a ${lead.nombre} registrado en el historial.`, 'success');
      message('paymentActionStatus', 'WhatsApp enviado registrado en el historial.', 'success');
    } catch (error) {
      message('dashboardStatus', error.message, 'error');
      button.disabled = false;
    } finally { state.savingContacts.delete(lead.id); }
  }

  async function loadPriorityCount() {
    const data = await rpc('crm_prioridad_precio', {
      ...filters(), p_estatus: null, p_busqueda: null, p_limit: 1, p_offset: 0,
    });
    $('priorityFullPrice').textContent = number(data.total);
  }

  async function loadPendingPayments() {
    const pending = await rpc('crm_pagos_pendientes', {});
    const panel = $('paymentAlerts');
    const list = $('paymentAlertList');
    panel.hidden = pending.length === 0;
    $('paymentAlertCount').textContent = `${number(pending.length)} pendiente${pending.length === 1 ? '' : 's'}`;
    list.replaceChildren();
    for (const payment of pending) {
      const item = node('div', 'payment-alert-item');
      const detail = node('div');
      detail.append(node('strong', '', payment.nombre), node('span', '',
        ` · $${number(payment.monto_mxn)} MXN · ${formatDateTime(payment.recibido_at)}`));
      const button = node('button', 'secondary-button', 'Ver ficha y registrar monto');
      button.type = 'button';
      button.addEventListener('click', () => openLead(payment));
      item.append(detail, button);
      list.append(item);
    }
  }

  // Bandeja de solo lectura, sin crear leads del curso ni despachar sus avisos.
  const serviceNames = {
    territorio: 'Territorio, GIS y drones', ambiente: 'Monitoreo ambiental', datos: 'Datos, IA y automatización',
    curso: 'Cursos y capacitación', dj: 'DJ y eventos', otro: 'Otra consulta',
  };
  let webPage = 0, webVersion = 0;
  function resetWebRequests() {
    webVersion += 1;
    webPage = 0;
    $('webRequests').replaceChildren();
    $('webTotal').textContent = '—';
    $('webStatus').textContent = '';
    $('webPager').hidden = true;
  }

  async function loadWebRequests(page = 0) {
    const version = ++webVersion;
    const list = $('webRequests');
    list.replaceChildren();
    $('webPager').hidden = true;
    $('webStatus').textContent = 'Cargando consultas…';
    try {
      const data = await rpc('crm_consultas_web', { p_pagina: page });
      if (version !== webVersion || !state.session) return;
      const rows = data.consultas;
      if (!Array.isArray(rows)) throw new Error();
      webPage = page;
      $('webTotal').textContent = number(data.total);
      $('webStatus').textContent = rows.length
        ? 'Abre cada consulta para leer el mensaje y responder por correo. No se envían respuestas automáticas.'
        : 'Aún no se han registrado solicitudes de la web.';
      for (const row of rows) {
        const wrapper = document.createElement('details');
        const summary = document.createElement('summary');
        const service = serviceNames[row.servicio] || 'Consulta';
        summary.textContent = service + ' · ' + row.nombre + ' · ' + formatDateTime(row.creado_en);
        const delivery = document.createElement('p');
        delivery.className = 'panel-note';
        delivery.textContent = row.correo_aceptado_en
          ? 'Resend aceptó el aviso el ' + formatDateTime(row.correo_aceptado_en) + '.'
          : 'Guardada en el CRM. Sin confirmación de aviso por correo.';
        const text = document.createElement('p');
        text.className = 'web-message';
        text.textContent = row.mensaje;
        const link = document.createElement('a');
        link.textContent = 'Responder a ' + row.email;
        link.href = 'mailto:' + encodeURIComponent(row.email).replace('%40', '@') +
          '?subject=' + encodeURIComponent('Cartografunk · ' + service);
        wrapper.append(summary, delivery, text, link);
        list.appendChild(wrapper);
      }
      $('webPager').hidden = data.total <= 20;
      $('webPrev').disabled = page === 0;
      $('webNext').disabled = (page + 1) * 20 >= data.total;
      $('webPage').textContent = 'Página ' + (page + 1) + ' de ' + Math.ceil(data.total / 20);
    } catch {
      if (version !== webVersion) return;
      $('webTotal').textContent = '—';
      $('webStatus').textContent = 'No se pudo consultar la bandeja web. Vuelve a actualizar los datos.';
    }
  }
  $('webPrev').addEventListener('click', () => loadWebRequests(Math.max(webPage - 1, 0)));
  $('webNext').addEventListener('click', () => loadWebRequests(webPage + 1));

  async function loadEmailAlerts() {
    const data = await rpc('crm_avisos_estado', {});
    const pending = Number(data.pendientes) || 0;
    const failed = Number(data.con_error) || 0;
    $('emailAlertCount').textContent = `${number(pending)} pendiente${pending === 1 ? '' : 's'}`;
    $('emailAlertStatus').textContent = pending
      ? `${number(data.enviados)} enviados desde que se activó el registro. ${number(pending)} en cola${failed ? `; ${number(failed)} con error de envío` : ''}. Los avisos quedan guardados para reintentar.`
      : `${number(data.enviados)} enviados desde que se activó el registro. No hay avisos en cola.`;
  }

  async function refreshAll() {
    message('dashboardStatus', 'Cargando datos…');
    try {
      await Promise.all([loadSummary(), loadRows(), loadPriorityCount(), loadPendingPayments(), loadEmailAlerts(), loadWebRequests(webPage)]);
      renderOperationalFunnel();
      message('dashboardStatus', 'Datos actualizados.', 'success');
    } catch (error) {
      message('dashboardStatus', error.message, 'error');
    }
  }

  function setLink(id, text, href) {
    const link = $(id);
    link.textContent = text || '—';
    link.removeAttribute('href');
    if (href) link.href = href;
  }

  function renderAnswers(answers) {
    const box = $('leadAnswers');
    box.replaceChildren();
    if (!answers || typeof answers !== 'object') return;
    const labels = {
      edad: 'Edad', residencia: 'Residencia', solicita_beca: 'Solicita beca',
      aporte_mxn: 'Puede pagar', propuesta_intercambio: 'Propuesta de colaboración',
      experiencia_qgis: 'Experiencia con QGIS', horario_preferido: 'Horario preferido',
      que_descubrir: 'Qué quiere descubrir', primera_palabra: 'Palabra sobre mapas',
      creencia_a_probar: 'Creencia a poner a prueba',
    };
    const list = node('dl');
    for (const [key, label] of Object.entries(labels)) {
      const raw = answers[key];
      if (raw == null || raw === '') continue;
      const value = key === 'solicita_beca' ? (raw ? 'Sí' : 'No') :
        key === 'aporte_mxn' ? `$${number(raw)} MXN` : raw;
      list.append(node('dt', '', label), node('dd', '', value));
    }
    if (list.childElementCount) box.append(node('h3', '', 'Datos del registro'), list);
  }

  async function loadHistory(id) {
    const history = await rpc('crm_historial', { p_inscripcion_id: id });
    const list = $('historyList');
    list.replaceChildren();
    if (!history.length) {
      list.append(node('li', '', 'Aún no hay actividades registradas en este panel.'));
      return;
    }
    for (const item of history) {
      const entry = node('li');
      entry.append(node('strong', '', item.tipo === 'nota' ? 'Nota interna' : item.tipo),
        node('time', '', formatDateTime(item.created_at)));
      if (item.estatus_anterior !== item.estatus_nuevo) {
        entry.append(node('span', '', `${stageNames[item.estatus_anterior]} → ${stageNames[item.estatus_nuevo]}`));
      }
      entry.append(node('p', '', item.nota));
      if (item.proximo_contacto_at) entry.append(node('small', '', `Próximo: ${formatDateTime(item.proximo_contacto_at)}`));
      list.append(entry);
    }
  }

  async function openLead(lead) {
    state.selected = lead;
    $('leadTitle').textContent = lead.nombre;
    $('leadCourse').textContent = lead.curso;
    $('leadCreated').textContent = formatDateTime(lead.created_at);
    const step = lead.curso_id === aiCourseId ? operationalStep(state.funnelFacts.get(lead.id)) : null;
    $('leadStep').textContent = step
      ? `${step.number}. ${step.label}` : stageNames[lead.estatus] || lead.estatus;
    $('leadNextAction').textContent = step
      ? `Estado CRM: ${stageNames[lead.estatus] || lead.estatus} · Sigue: ${step.next}`
      : 'Registrar el siguiente contacto';
    $('leadInstagram').textContent = lead.instagram || '—';
    $('leadLastContact').textContent = lead.ultimo_contacto || 'No registrado';
    setLink('leadEmail', lead.email, `mailto:${lead.email}`);
    const digits = whatsappDigits(lead.whatsapp);
    setLink('leadWhatsapp', lead.whatsapp, /^\d{10,15}$/.test(digits) ? `https://wa.me/${digits}` : null);
    renderAnswers(lead.respuestas);
    $('followupStatus').value = lead.estatus;
    $('followupType').value = 'nota';
    $('followupNext').value = lead.proximo_contacto_at ? localDateTime(lead.proximo_contacto_at) : '';
    updateNextContactField();
    $('followupNote').value = '';
    message('followupMessage', '');
    $('paymentWhatsappConfirm').hidden = !state.contactDrafts.has(lead.id);
    $('paymentWhatsappSent').checked = state.contactDrafts.get(lead.id) === true;
    $('historyList').replaceChildren(node('li', '', 'Cargando historial…'));
    $('leadDialog').showModal();
    document.dispatchEvent(new CustomEvent('crm:lead', { detail: { id: lead.id, curso: lead.curso,
      curso_id: lead.curso_id, estatus: lead.estatus, nombre: lead.nombre, whatsapp: lead.whatsapp,
      solicitaBeca: lead.respuestas?.solicita_beca === true,
      aporteMxn: Number(lead.respuestas?.aporte_mxn) } }));
    try { await loadHistory(lead.id); }
    catch (error) { $('historyList').replaceChildren(node('li', '', error.message)); }
  }

  function localDateTime(value) {
    const date = new Date(value);
    const pad = part => String(part).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  function updateNextContactField() {
    const closed = ['completado', 'perdido'].includes($('followupStatus').value);
    $('followupNext').disabled = closed;
    if (closed) $('followupNext').value = '';
  }

  async function saveFollowup(event) {
    event.preventDefault();
    if (!state.selected || !$('followupForm').reportValidity()) return;
    if (!$('followupNote').value.trim()) {
      message('followupMessage', 'Escribe una nota sobre el seguimiento.', 'error');
      return;
    }
    const button = $('followupForm').querySelector('button[type="submit"]');
    button.disabled = true;
    message('followupMessage', 'Guardando…');
    try {
      const nextContact = $('followupNext').disabled || !$('followupNext').value
        ? null : new Date($('followupNext').value).toISOString();
      await rpc('crm_guardar_seguimiento', {
        p_inscripcion_id: state.selected.id,
        p_estatus: $('followupStatus').value,
        p_tipo: $('followupType').value,
        p_nota: $('followupNote').value.trim(),
        p_proximo_contacto_at: nextContact,
      });
      state.selected.estatus = $('followupStatus').value;
      state.selected.proximo_contacto_at = nextContact;
      $('followupNote').value = '';
      message('followupMessage', 'Seguimiento guardado.', 'success');
      await Promise.all([loadHistory(state.selected.id), refreshAll()]);
    } catch (error) {
      message('followupMessage', error.message, 'error');
    } finally { button.disabled = false; }
  }

  function debounce(fn, delay) {
    let timer;
    return (...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), delay); };
  }

  async function signIn(event) {
    event.preventDefault();
    const button = $('loginForm').querySelector('button[type="submit"]');
    button.disabled = true;
    message('loginStatus', 'Verificando cuenta…');
    try {
      const data = await authRequest('token?grant_type=password', {
        email: $('loginEmail').value.trim().toLowerCase(),
        password: $('loginPassword').value,
      });
      saveSession({ accessToken: data.access_token, refreshToken: data.refresh_token,
        expiresAt: Date.now() + data.expires_in * 1000 });
      await rpc('crm_resumen', { p_curso_id: null, p_desde: null, p_hasta: null });
      $('loginPassword').value = '';
      showDashboard(true);
      await refreshAll();
    } catch (error) {
      saveSession(null);
      message('loginStatus', error.message, 'error');
    } finally { button.disabled = false; }
  }

  async function signOut() {
    const token = state.session?.accessToken;
    saveSession(null);
    state.contactDrafts.clear();
    showDashboard(false);
    if (token) authRequest('logout', {}, token).catch(() => {});
  }

  $('loginForm').addEventListener('submit', signIn);
  $('logoutButton').addEventListener('click', signOut);
  $('refreshButton').addEventListener('click', refreshAll);
  $('applyFilters').addEventListener('click', () => {
    if ($('courseFilter').value === aiCourseId) $('statusFilter').value = '';
    state.queue = null;
    state.offset = 0;
    refreshAll();
  });
  $('statusFilter').addEventListener('change', () => { state.queue = null; state.offset = 0; loadRows().catch(error => message('dashboardStatus', error.message, 'error')); });
  $('pendingOnly').addEventListener('change', () => { state.queue = null; state.offset = 0; loadRows().catch(error => message('dashboardStatus', error.message, 'error')); });
  $('searchInput').addEventListener('input', debounce(() => { state.offset = 0; loadRows().catch(error => message('dashboardStatus', error.message, 'error')); }, 300));
  $('prevPage').addEventListener('click', () => { state.offset = Math.max(0, state.offset - state.limit); loadRows().catch(error => message('dashboardStatus', error.message, 'error')); });
  $('nextPage').addEventListener('click', () => { state.offset += state.limit; loadRows().catch(error => message('dashboardStatus', error.message, 'error')); });
  document.querySelectorAll('[data-queue]').forEach(button => button.addEventListener('click', () => {
    state.queue = button.dataset.queue === 'fullprice' ? 'precio_completo' :
      button.dataset.queue === 'uncontacted' ? 'sin_contacto' :
      button.dataset.queue === 'overdue' ? 'vencidos' : 'sin_programar';
    $('pendingOnly').checked = false;
    $('statusFilter').value = '';
    state.offset = 0;
    $('leadsTitle').scrollIntoView({ behavior: 'smooth' });
    loadRows().catch(error => message('dashboardStatus', error.message, 'error'));
  }));
  document.addEventListener('crm:whatsapp-opened', event => {
    const id = event.detail.id;
    state.contactDrafts.set(id, true);
    if (event.detail.kind) state.contactDraftKinds.set(id, event.detail.kind);
    const row = [...$('leadsBody').querySelectorAll('tr')].find(item => item.dataset.leadId === id);
    if (row) {
      const draft = row.querySelector('.whatsapp-confirm');
      draft.hidden = false;
      draft.querySelector('input').checked = true;
    }
    if (state.selected?.id === id) {
      $('paymentWhatsappConfirm').hidden = false;
      $('paymentWhatsappSent').checked = true;
    }
  });
  $('paymentWhatsappSent').addEventListener('change', () => {
    if (state.selected) state.contactDrafts.set(state.selected.id, $('paymentWhatsappSent').checked);
  });
  $('savePaymentWhatsapp').addEventListener('click', () => {
    if (state.selected) saveWhatsappConfirmation(state.selected, $('paymentWhatsappSent'),
      $('savePaymentWhatsapp'), $('paymentWhatsappConfirm'));
  });
  $('closeDialog').addEventListener('click', () => $('leadDialog').close());
  $('leadWhatsapp').addEventListener('click', event => {
    if (!state.selected || !$('leadWhatsapp').getAttribute('href')) return;
    event.preventDefault();
    document.dispatchEvent(new CustomEvent('crm:whatsapp', {
      detail: { lead: state.selected, button: $('leadWhatsapp') },
    }));
  });
  $('followupStatus').addEventListener('change', updateNextContactField);
  $('followupForm').addEventListener('submit', saveFollowup);

  document.addEventListener('crm:payment-updated', () => {
    if (state.selected) loadHistory(state.selected.id).catch(() => {});
    refreshAll();
  });

  setInterval(() => {
    if (state.session && !document.hidden) loadPendingPayments().catch(error =>
      message('dashboardStatus', error.message, 'error'));
  }, 60_000);

  window.CARTOGRAFUNK_CRM = Object.freeze({ rpc, accessToken });

  try {
    const stored = JSON.parse(sessionStorage.getItem(sessionKey) || 'null');
    if (stored?.accessToken && stored?.refreshToken) {
      state.session = stored;
      accessToken().then(() => rpc('crm_resumen', { p_curso_id: null, p_desde: null, p_hasta: null }))
        .then(() => { showDashboard(true); return refreshAll(); })
        .catch(() => { saveSession(null); showDashboard(false); });
    }
  } catch { sessionStorage.removeItem(sessionKey); }
})();
