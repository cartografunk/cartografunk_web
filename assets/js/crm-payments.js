(() => {
  'use strict';
  const config = window.CARTOGRAFUNK_SUPABASE;
  const crm = window.CARTOGRAFUNK_CRM;
  const $ = id => document.getElementById(id);
  const money = value => `$${new Intl.NumberFormat('es-MX').format(Number(value) || 0)} MXN`;
  let selected = null;
  const preparedKinds = new Map();

  function status(text, kind = '') {
    $('paymentActionStatus').textContent = text;
    $('paymentActionStatus').dataset.state = kind;
  }

  function node(tag, text) {
    const element = document.createElement(tag);
    if (text != null) element.textContent = String(text);
    return element;
  }

  async function template(name, values) {
    const response = await fetch(`/templates/${name}.txt?v=5`, { cache: 'no-store' });
    if (!response.ok) throw new Error('No se pudo cargar la plantilla de mensaje.');
    return (await response.text()).replace(/{{([a-z_]+)}}/g, (_, key) => {
      if (values[key] == null) throw new Error(`Falta ${key} en la plantilla.`);
      return values[key];
    }).trim();
  }

  function tentativeSlots(invitations) {
    const voters = invitations.filter(person => person.pago_habilitado && person.respondio_at && person.opciones?.length);
    if (!voters.length) return [];
    let best = null;
    for (let mask = 1; mask < 128; mask++) {
      const days = Array.from({ length: 7 }, (_, index) => index + 1)
        .filter(day => mask & (1 << (day - 1)));
      if (best && days.length > best.days.length) continue;
      if (!voters.every(person => person.opciones.some(option => days.includes(Number(option[0]))))) continue;
      const remaining = new Set(voters.map(person => person.inscripcion_id));
      const slots = [];
      while (remaining.size) {
        const candidates = [...new Set(voters.flatMap(person => person.opciones))]
          .filter(option => days.includes(Number(option[0])))
          .map(option => ({ option, people: voters.filter(person =>
            remaining.has(person.inscripcion_id) && person.opciones.includes(option)) }))
          .filter(candidate => candidate.people.length)
          .sort((a, b) => b.people.length - a.people.length ||
            b.people.filter(person => person.precio_completo).length -
              a.people.filter(person => person.precio_completo).length ||
            a.option.localeCompare(b.option));
        if (!candidates.length) break;
        slots.push(candidates[0].option);
        candidates[0].people.forEach(person => remaining.delete(person.inscripcion_id));
      }
      if (remaining.size) continue;
      if (!best || days.length < best.days.length ||
        (days.length === best.days.length && slots.length < best.slots.length)) best = { days, slots };
    }
    return best?.slots || [];
  }

  async function preview(id) {
    const tab = window.open('about:blank', '_blank');
    if (tab) tab.opener = null;
    try {
      const response = await fetch(`${config.url}/functions/v1/comprobante-curso`, {
        method: 'POST', headers: { apikey: config.publishableKey,
          Authorization: `Bearer ${await crm.accessToken()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'preview', pago_id: id }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'No se pudo abrir el comprobante.');
      if (tab) tab.location.href = data.url;
      else throw new Error('Permite ventanas emergentes para abrir el comprobante.');
    } catch (error) { if (tab) tab.close(); throw error; }
  }

  function render(data, contact = {}, scheduleConfig = {}) {
    const paid = Number(data.recibido_mxn) || 0;
    const cost = Number(data.costo_mxn);
    const minimum = Number(data.anticipo_minimo_mxn);
    const pendingScholarship = data.solicita_beca && !data.beca_aprobada;
    if (selected) selected.paymentReady = paid >= minimum;
    $('paymentSummary').textContent = pendingScholarship
      ? `Beca pendiente · Aporte propuesto: ${money(data.aporte_mxn)}`
      : `Costo acordado: ${money(cost)} · Declarado: ${money(paid)} · Saldo: ${money(Math.max(0, cost - paid))}` +
        (paid >= cost ? ' · Liquidado' : paid >= minimum ? ' · Lugar apartado' : ' · Anticipo pendiente');
    $('receivedAmountBox').hidden = pendingScholarship;
    $('receivedAmount').max = cost;
    $('receivedAmount').value = paid;
    $('scholarshipApproval').hidden = !pendingScholarship;
    $('scholarshipAmount').textContent = pendingScholarship
      ? `La persona propuso pagar ${money(data.aporte_mxn)}. Aprueba la beca antes de enviar el enlace de pago.` : '';
    $('copyPaymentLink').hidden = pendingScholarship || paid >= minimum || Boolean(contact.toque_3_at);
    $('openPaymentWhatsapp').hidden = pendingScholarship;
    const close = Date.parse(scheduleConfig.cierre_at);
    const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Mexico_City',
      year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const lastDay = Number.isFinite(close) && new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Mexico_City',
      year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(close - 86400000));
    if (contact.toque_2_at && today !== lastDay) $('copyPaymentLink').hidden = true;
    const dueSecond = contact.toque_1_at && Date.now() >= Date.parse(contact.toque_1_at) + 48 * 3600000;
    let followupLabel;
    if (pendingScholarship) followupLabel = 'Beca pendiente de decisión';
    else if (paid >= minimum) followupLabel = 'Anticipo registrado · siguiente paso: votación de horarios';
    else if (contact.toque_3_at) followupLabel = 'Toque 3 de 3 enviado · seguimiento cerrado';
    else if (contact.toque_2_at) followupLabel = `Toque 2 de 3 enviado · último aviso el ${
      new Intl.DateTimeFormat('es-MX', { timeZone: 'America/Mexico_City',
        day: 'numeric', month: 'long' }).format(new Date(close - 86400000))}`;
    else if (contact.toque_1_at) followupLabel = `Toque 1 de 3 enviado · recordatorio ${
      dueSecond ? 'disponible' : 'programado 48 horas después del envío'}`;
    else followupLabel = 'Toque 1 de 3 pendiente';
    $('paymentFollowupState').textContent = followupLabel;
    $('openPaymentWhatsapp').textContent = paid >= minimum ? 'Abrir WhatsApp con votación de horarios'
      : contact.toque_3_at ? 'Último aviso enviado'
      : contact.toque_2_at ? today === lastDay ? 'Enviar último aviso · toque 3' : 'Último aviso pendiente'
      : contact.toque_1_at ? dueSecond ? 'Enviar recordatorio · toque 2' : 'Insistir ahora · toque 2'
      : 'Enviar primer mensaje · toque 1';
    $('openPaymentWhatsapp').disabled = !pendingScholarship && paid < minimum &&
      (Boolean(contact.toque_3_at) || Boolean(contact.toque_2_at && today !== lastDay));
    $('copyPaymentLink').textContent = contact.toque_1_at && paid < minimum
      ? 'Copiar recordatorio de pago'
      : data.solicita_beca ? 'Copiar mensaje de beca aprobada' : 'Copiar mensaje de anticipo';
    const container = $('paymentEntries');
    container.replaceChildren();
    if (!data.pagos.length) { container.append(node('p', 'Aún no hay comprobantes.')); return; }
    for (const payment of data.pagos) {
      const card = node('article');
      card.className = 'payment-entry';
      card.append(node('strong', `${money(payment.monto_mxn)} · ${payment.estado}`),
        node('small', new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short',
          timeZone: 'America/Mexico_City' }).format(new Date(payment.recibido_at))));
      const actions = node('div');
      actions.className = 'payment-actions';
      const view = node('button', 'Ver comprobante');
      view.type = 'button';
      view.className = 'secondary-button';
      view.addEventListener('click', () => preview(payment.id).catch(error => status(error.message, 'error')));
      actions.append(view);
      if (payment.estado === 'pendiente') card.append(node('p',
        'Comprobante recibido. El monto declarado ya cuenta para el anticipo; revisa el banco y corrige el saldo si hace falta.'));
      else if (payment.nota_revision) card.append(node('p', payment.nota_revision));
      card.append(actions);
      container.append(card);
    }
  }

  async function load(id) {
    const [data, contacts, scheduleConfig] = await Promise.all([
      crm.rpc('crm_pagos_detalle', { p_inscripcion_id: id }),
      crm.rpc('crm_contacto_estados', { p_inscripcion_ids: [id] }),
      crm.rpc('crm_config_ia', {}),
    ]);
    if (selected?.id === id) render(data, contacts[0], scheduleConfig);
  }

  document.addEventListener('crm:lead', async event => {
    selected = event.detail;
    $('paymentSummary').textContent = 'Cargando pagos…';
    $('paymentEntries').replaceChildren();
    status('');
    if (!selected.curso.startsWith('Agentes de IA')) {
      $('paymentSummary').textContent = 'El registro de anticipos está disponible para el curso de agentes de IA.';
      $('copyPaymentLink').hidden = true;
      $('openPaymentWhatsapp').hidden = true;
      $('scholarshipApproval').hidden = true;
      $('receivedAmountBox').hidden = true;
      return;
    }
    $('copyPaymentLink').hidden = true;
    $('openPaymentWhatsapp').hidden = true;
    $('scholarshipApproval').hidden = true;
    $('receivedAmountBox').hidden = true;
    try { await load(selected.id); }
    catch (error) { status(error.message, 'error'); }
  });
  document.addEventListener('crm:whatsapp-saved', event => {
    if (selected?.id === event.detail.id) load(selected.id).catch(error => status(error.message, 'error'));
  });

  $('saveReceivedAmount').addEventListener('click', async () => {
    if (!selected) return;
    const amount = Number($('receivedAmount').value);
    if (!Number.isInteger(amount) || amount < 0 || amount > Number($('receivedAmount').max)) {
      status('Escribe un total válido en pesos.', 'error'); return;
    }
    const button = $('saveReceivedAmount');
    button.disabled = true;
    status('Corrigiendo el total…');
    try {
      await crm.rpc('crm_registrar_total_recibido', {
        p_inscripcion_id: selected.id, p_total_mxn: amount, p_nota: null,
      });
      await load(selected.id);
      document.dispatchEvent(new Event('crm:payment-updated'));
      status('Total corregido. Los comprobantes quedaron como respaldo.', 'success');
    } catch (error) { status(error.message, 'error'); }
    finally { button.disabled = false; }
  });

  $('approveScholarship').addEventListener('click', async () => {
    if (!selected || !selected.solicitaBeca || !Number.isInteger(selected.aporteMxn)
      || selected.aporteMxn < 1 || selected.aporteMxn >= 1500) {
      status('Revisa el monto propuesto antes de aprobar.', 'error'); return;
    }
    const note = $('scholarshipNote').value.trim();
    if (!note) { status('Escribe una nota para registrar el acuerdo.', 'error'); return; }
    const button = $('approveScholarship');
    button.disabled = true;
    try {
      await crm.rpc('crm_marcar_pago_beca', { p_inscripcion_id: selected.id,
        p_pago_comprobado: null, p_beca_aprobada: true, p_nota: note });
      await load(selected.id);
      status('Beca aprobada. Ya puedes abrir WhatsApp con el mensaje de pago.', 'success');
      document.dispatchEvent(new Event('crm:payment-updated'));
    } catch (error) { status(error.message, 'error'); }
    finally { button.disabled = false; }
  });

  async function preparePaymentMessage(person, data, { allowEarlyReminder = false } = {}) {
    const token = await crm.rpc('crm_enlace_pago', { p_inscripcion_id: person.id });
    if (!token) throw new Error('Esta persona no tiene enlace individual de pago. Revisa su inscripción.');
    const link = `${location.origin}/pago#${token}`;
    const response = await fetch(`${config.url}/functions/v1/comprobante-curso`, {
      method: 'POST', headers: { apikey: config.publishableKey,
        'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'status', token }),
    });
    const payment = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payment.error || 'No se pudo preparar el mensaje.');
    const cost = Number(payment.costo_mxn);
    const minimum = Number(payment.anticipo_sugerido_mxn);
    if (!Number.isInteger(cost) || cost < 1 || !Number.isInteger(minimum) || minimum !== Math.ceil(cost * 0.3))
      throw new Error('No hay un precio final y anticipo claros. El mensaje de cobro está bloqueado.');
    if (Number(payment.declarado_mxn) >= minimum)
      throw new Error('Esta persona ya tiene el anticipo registrado. No corresponde un mensaje de cobro.');

    const scheduleConfig = await crm.rpc('crm_config_ia', {});
    const close = new Date(scheduleConfig.cierre_at);
    if (!Number.isFinite(close.getTime())) throw new Error('No está configurado el cierre de la votación.');
    if (Date.now() >= close.getTime()) throw new Error('Ya cerró la elección de horarios.');
    const invitations = await crm.rpc('crm_invitaciones_horario', {
      p_curso_id: person.curso_id, p_generar: false,
    });
    const blocks = { '09': '9–11 am', '12': '12–2 pm', '16': '4–6 pm', '19': '7–9 pm' };
    const days = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
    const slots = (scheduleConfig.bloques_confirmados || []).filter(option =>
      invitations.some(voter => voter.pago_habilitado && voter.respondio_at && voter.opciones.includes(option)));
    const proposedSlots = slots.length ? slots : tentativeSlots(invitations);
    const slotLabel = option => {
      const [day, hour] = option.split('-');
      return `${days[Number(day) - 1]} ${blocks[hour]}`;
    };
    const groupLines = slots.map(slotLabel);
    const proposedLines = proposedSlots.map(slotLabel);
    if (proposedLines.some(line => line.includes('undefined')))
      throw new Error('Hay un horario confirmado inválido. Revísalo en «Votación y grupos».');
    const contacts = await crm.rpc('crm_contacto_estados', { p_inscripcion_ids: [person.id] });
    const history = contacts[0] || {};
    const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Mexico_City',
      year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const closeDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Mexico_City',
      year: 'numeric', month: '2-digit', day: '2-digit' }).format(close);
    const previousDay = new Date(close.getTime() - 24 * 60 * 60 * 1000);
    const lastCallDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Mexico_City',
      year: 'numeric', month: '2-digit', day: '2-digit' }).format(previousDay);
    let kind;
    if (history.toque_3_at) throw new Error('El último aviso ya quedó registrado para esta persona.');
    const firstDay = history.toque_1_at && new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Mexico_City',
      year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(history.toque_1_at));
    if (today === lastCallDay && history.toque_1_at && firstDay < today) kind = 'toque_3';
    else if (!history.toque_1_at) kind = 'toque_1';
    else if (!history.toque_2_at && (allowEarlyReminder ||
      Date.now() >= new Date(history.toque_1_at).getTime() + 48 * 60 * 60 * 1000)) kind = 'toque_2';
    else throw new Error('Aún no corresponde otro mensaje de cobro para esta persona.');
    if (kind === 'toque_1' && !slots.length)
      throw new Error('Confirma al menos un horario con una persona elegible en «Votación y grupos» antes de enviar el primer mensaje.');
    if (today >= closeDay) throw new Error('Ya cerró la elección de horarios.');
    const month = new Intl.DateTimeFormat('es-MX', { timeZone: 'America/Mexico_City', month: 'long' }).format(close);
    const closeDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City', day: 'numeric' }).format(close);
    const closeHour = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City', hour: 'numeric', hour12: true }).format(close).toLowerCase().replace(':00', '').replaceAll('.', '');
    const values = { nombre: person.nombre, anticipo: `$${new Intl.NumberFormat('es-MX').format(minimum)}`,
      enlace: link, n_horarios: slots.length === 1 ? 'un horario' : slots.length === 2 ? 'dos horarios' : `${slots.length} horarios`,
      grupos: groupLines.join('\n'), cierre_texto: `${closeDate} de ${month} a las ${closeHour}`,
      linea_grupos: proposedSlots.length ? `${slots.length ? 'Los horarios disponibles son' : 'Horarios tentativos que estamos armando'}:\n${proposedLines.join('\n')}\n\n` : '',
      linea_apuntados: invitations.some(voter => voter.pago_habilitado && (voter.respondio_at || voter.token))
        ? 'Ya hay gente apuntada, así que se va armando bien\n\n' : '' };
    preparedKinds.set(person.id, kind);
    return template(kind === 'toque_1' && payment.beca_aprobada ? 'toque_1_beca' : kind, values);
  }

  async function prepareStageMessage(lead, options = {}) {
    preparedKinds.delete(lead.id);
    const values = { nombre: lead.nombre, curso: lead.curso };
    if (!lead.curso.startsWith('Agentes de IA') || ['completado', 'perdido'].includes(lead.estatus))
      return template('seguimiento_curso', values);

    const data = await crm.rpc('crm_pagos_detalle', { p_inscripcion_id: lead.id });
    const paid = Number(data.verificado_mxn) || 0;
    const minimum = Number(data.anticipo_minimo_mxn);
    if (paid >= minimum) {
      const config = await crm.rpc('crm_config_ia', {});
      if (Date.now() >= Date.parse(config.cierre_at))
        return template('seguimiento_curso', values);
      const invitations = await crm.rpc('crm_invitaciones_horario', {
        p_curso_id: lead.curso_id, p_generar: true,
      });
      const invitation = invitations.find(row => row.inscripcion_id === lead.id);
      if (invitation?.respondio_at) return template('voto_recibido', values);
      if (!invitation?.token) throw new Error('No se pudo preparar el enlace de votación.');
      return template('votacion_horarios', {
        ...values, enlace_personal: `${location.origin}/horarios#${invitation.token}`,
        cierre_texto: (() => {
          const date = new Date(config.cierre_at);
          const day = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Mexico_City', day: 'numeric' }).format(date);
          const month = new Intl.DateTimeFormat('es-MX', { timeZone: 'America/Mexico_City', month: 'long' }).format(date);
          const hour = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Mexico_City', hour: 'numeric', hour12: true }).format(date).toLowerCase().replaceAll('.', '');
          return `${day} de ${month} a las ${hour}`;
        })(),
      });
    }
    if (data.solicita_beca && !data.beca_aprobada)
      return template('acuse_beca', values);
    if (data.pagos[0]?.estado === 'rechazado') {
      const token = await crm.rpc('crm_enlace_pago', { p_inscripcion_id: lead.id });
      return template('comprobante_rechazado', {
        ...values, enlace_pago: `${location.origin}/pago#${token}`,
      });
    }
    return preparePaymentMessage({ ...values, id: lead.id, curso_id: lead.curso_id }, data, options);
  }

  function tableStatus(text, kind = '') {
    $('dashboardStatus').textContent = text;
    $('dashboardStatus').dataset.state = kind;
  }

  document.addEventListener('crm:whatsapp', async event => {
    const { lead, button } = event.detail;
    const rawDigits = String(lead.whatsapp || '').replace(/\D/g, '');
    const digits = rawDigits.length === 10 ? `52${rawDigits}` : rawDigits;
    if (!/^\d{10,15}$/.test(digits)) {
      tableStatus('Esta persona no tiene un WhatsApp válido.', 'error'); return;
    }
    const tab = window.open('about:blank', '_blank');
    if (!tab) { tableStatus('Permite ventanas emergentes para abrir WhatsApp.', 'error'); return; }
    tab.opener = null;
    button.disabled = true;
    tableStatus(`Preparando el mensaje para ${lead.nombre}…`);
    try {
      const message = await prepareStageMessage(lead);
      tab.location.href = `https://api.whatsapp.com/send?phone=${digits}&text=${encodeURIComponent(message)}`;
      document.dispatchEvent(new CustomEvent('crm:whatsapp-opened', { detail: { id: lead.id,
        kind: preparedKinds.get(lead.id) || null } }));
      tableStatus(`Borrador abierto para ${lead.nombre}. Si lo enviaste, deja la palomita y pulsa «Guardar estado».`, 'success');
    } catch (error) {
      tab.close();
      tableStatus(error.message, 'error');
    } finally { button.disabled = false; }
  });

  async function usePaymentMessage(openWhatsapp) {
    if (!selected) return;
    const person = { ...selected };
    const rawDigits = String(person.whatsapp || '').replace(/\D/g, '');
    const digits = rawDigits.length === 10 ? `52${rawDigits}` : rawDigits;
    if (openWhatsapp && !/^\d{10,15}$/.test(digits)) {
      status('Esta persona no tiene un WhatsApp válido.', 'error'); return;
    }
    const tab = openWhatsapp ? window.open('about:blank', '_blank') : null;
    if (openWhatsapp && !tab) {
      status('Permite ventanas emergentes para abrir WhatsApp.', 'error'); return;
    }
    if (tab) tab.opener = null;
    const buttons = [$('copyPaymentLink'), $('openPaymentWhatsapp')];
    buttons.forEach(button => { button.disabled = true; });
    status('Preparando mensaje…');
    try {
      const text = await prepareStageMessage(person, { allowEarlyReminder: true });
      if (tab) {
        tab.location.href = `https://api.whatsapp.com/send?phone=${digits}&text=${encodeURIComponent(text)}`;
        document.dispatchEvent(new CustomEvent('crm:whatsapp-opened', { detail: { id: person.id,
          kind: preparedKinds.get(person.id) || null } }));
        status('WhatsApp abierto con el mensaje listo. Si lo enviaste, guarda el estado.', 'success');
      } else {
        await navigator.clipboard.writeText(text);
        status('Mensaje personalizado copiado. Revísalo antes de enviarlo.', 'success');
      }
    } catch (error) {
      if (tab) tab.close();
      status(error.message, 'error');
    } finally { buttons.forEach(button => { button.disabled = false; }); }
  }

  $('copyPaymentLink').addEventListener('click', () => usePaymentMessage(false));
  $('openPaymentWhatsapp').addEventListener('click', () => usePaymentMessage(true));
})();
