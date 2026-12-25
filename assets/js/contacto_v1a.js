(() => {
  const form = document.getElementById('contactForm');
  if (!form) return;
  const config = window.CARTOGRAFUNK_SUPABASE;
  const byId = id => document.getElementById(id);
  const receiver = 'cartografunk@gmail.com';
  const button = form.querySelector('[type=submit]');
  const status = byId('formStatus');
  const service = byId('servicio');
  const mode = byId('contactMode');
  const mailHint = mode.textContent;
  const hints = {
    territorio: 'Indica ubicación, superficie aproximada y tipo de estudio o levantamiento.',
    ambiente: 'Indica lugar, cultivo o cuerpo de agua y el cambio que quieres estudiar.',
    datos: 'Describe tus datos, el proceso actual y qué tarea necesitas automatizar.',
    curso: 'Indica el curso que te interesa. Para una capacitación, incluye el tamaño del grupo.',
    dj: 'Incluye fecha, hora, ciudad, lugar y duración del evento.',
  };
  const reason = new URLSearchParams(location.search).get('motivo');
  if ([...service.options].some(option => option.value === reason)) service.value = reason;
  const updateHint = () => { byId('contactHint').textContent = hints[service.value] || 'Incluye el objetivo y el plazo de tu proyecto.'; };
  const feedback = (text, state = '') => { status.dataset.state = state; status.textContent = text; };
  let busy = false, accepted = false, challenge = '', widget = null, direct = false;
  let id = null, verification = false, autoMail = false;
  const draftButton = byId('draftMessage');
  const sendLabel = () => autoMail ? 'Enviar consulta' : 'Registrar consulta';
  service.addEventListener('change', updateHint);
  updateHint();

  function mailMode(note = '') {
    direct = false;
    draftButton.hidden = true;
    byId('contactChallenge').hidden = true;
    button.textContent = 'Preparar correo ↗';
    mode.textContent = note + mailHint;
  }

  function readForm() {
    if (!form.reportValidity()) return;
    const values = Object.fromEntries(['nombre','email','servicio','mensaje','sitio'].map(key => [key, form.elements.namedItem(key).value.trim()]));
    if (values.sitio || !values.nombre || values.mensaje.length < 10) {
      feedback('Escribe tu nombre y un mensaje de al menos 10 caracteres.', 'error');
      return;
    }
    const subject = values.servicio === 'dj' ? 'Booking DJ' : 'Consulta · ' + service.selectedOptions[0].textContent;
    const text = values.nombre + ' (' + values.email + ')\n\n' + values.mensaje;
    return { values, text, subject };
  }

  byId('copyMessage').addEventListener('click', async () => {
    const draft = readForm();
    if (!draft) return;
    try {
      await navigator.clipboard.writeText(draft.subject + '\n\n' + draft.text);
      feedback('Mensaje copiado. Pégalo en tu correo y envíalo a ' + receiver + '.');
    } catch {
      byId('mensaje').focus();
      byId('mensaje').select();
      feedback('Copia el texto seleccionado y envíalo a ' + receiver + '.');
    }
  });

  function openDraft(draft) {
    if (!draft || busy) return;
    const href = 'mailto:' + receiver + '?subject=' + encodeURIComponent(draft.subject) + '&body=' + encodeURIComponent(draft.text);
    if (href.length > 1950) {
      feedback('El mensaje es largo. Usa «Copiar mensaje» para enviarlo completo a ' + receiver + '.');
      return;
    }
    feedback('Completa el envío en tu aplicación de correo. Si no se abre, usa «Copiar mensaje».');
    window.location.href = href;
  }

  draftButton.addEventListener('click', () => openDraft(readForm()));
  const deliveryNote = () => autoMail
    ? 'Registraremos tu mensaje y enviaremos un aviso a ' + receiver + '.'
    : 'Tu mensaje llegará a la bandeja privada del equipo de Cartografunk.';

  async function connect() {
    try {
      const response = await fetch(config.url + '/functions/v1/contacto-web', {
        headers: { apikey: config.publishableKey }, signal: AbortSignal.timeout(6000),
      });
      if (!response.ok) throw new Error();
      const info = await response.json();
      if (info.status !== 'disponible') throw new Error();
      autoMail = info.correo === 'automatico';
      verification = info.verificacion === 'turnstile';
      direct = true;
      button.textContent = sendLabel();
      mode.textContent = deliveryNote();
      if (!verification) { button.disabled = false; return; }
      if (!window.CARTOGRAFUNK_TURNSTILE_SITE_KEY) throw new Error();
      mode.textContent = 'Completa la verificación para registrar tu consulta.';
      const script = document.createElement('script');
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      const unavailable = () => {
        if (busy || accepted) return;
        mailMode('La verificación no está disponible. ');
        button.disabled = false;
      };
      const timer = setTimeout(unavailable, 18000);
      script.onload = () => {
        if (!direct) return;
        clearTimeout(timer);
        try {
          widget = window.turnstile.render('#contactChallenge', {
            sitekey: window.CARTOGRAFUNK_TURNSTILE_SITE_KEY, action: 'contacto_web', theme: 'light', language: 'es',
            size: byId('contactChallenge').clientWidth < 305 ? 'compact' : 'flexible',
            callback: token => { if (direct && !busy && !accepted) { challenge = token; button.disabled = false; mode.textContent = deliveryNote(); } },
            'expired-callback': () => { if (!direct || accepted) return; challenge = ''; button.disabled = true; mode.textContent = 'La verificación caducó. Vuelve a completarla para continuar.'; },
            'error-callback': () => { unavailable(); return true; },
            'timeout-callback': unavailable,
          });
        } catch { unavailable(); }
      };
      script.onerror = () => { clearTimeout(timer); unavailable(); };
      document.head.appendChild(script);
    } catch {
      mailMode('El registro directo no está disponible. ');
      button.disabled = false;
    }
  }

  form.addEventListener('input', () => {
    if (busy) return;
    id = null;
    feedback('');
    if (accepted) {
      accepted = false;
      button.disabled = verification && direct;
      button.textContent = sendLabel();
      mode.textContent = deliveryNote();
      if (widget !== null) window.turnstile?.reset(widget);
    }
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || accepted) return;
    const draft = readForm();
    if (!draft) return;
    if (!direct) { openDraft(draft); return; }
    if (verification && !challenge) { feedback('Completa la verificación para continuar.', 'error'); return; }
    busy = true;
    id ??= crypto.randomUUID();
    const fields = [...form.querySelectorAll('input,select,textarea,button')].filter(field => !field.closest('#contactChallenge'));
    fields.forEach(field => { field.disabled = true; });
    button.textContent = 'Enviando…';
    feedback('Estamos procesando tu consulta.');
    try {
      const response = await fetch(config.url + '/functions/v1/contacto-web', {
        method: 'POST', headers: { apikey: config.publishableKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...draft.values, id, turnstile_token: challenge }),
        signal: AbortSignal.timeout(18000),
      });
      const result = await response.json().catch(() => null);
      if (response.ok && ['registrado','aceptado'].includes(result?.status)) {
        accepted = true;
        button.textContent = 'Consulta registrada';
        mode.textContent = '';
        feedback(result.status === 'aceptado' ? 'Registramos tu consulta y el servicio de correo aceptó el aviso para Cartografunk.' : 'Registramos tu consulta en la bandeja privada de Cartografunk. El equipo podrá responder al correo que indicaste.', 'success');
      } else if (response.status === 400) {
        feedback('Revisa tu nombre, correo electrónico y mensaje antes de volver a enviar.', 'error');
      } else if (response.status === 403 || response.status === 429) {
        feedback('No pudimos verificar tu solicitud. Reintenta en unos minutos o escríbenos directamente.', 'error');
      } else {
        mailMode('El envío directo no está disponible. ');
        feedback('Conservamos el texto en esta página para que puedas enviarlo por correo.', 'error');
      }
    } catch {
      feedback('No pudimos confirmar el envío. Revisa la conexión antes de reintentar o copia el mensaje.', 'error');
    } finally {
      busy = false;
      fields.forEach(field => { field.disabled = false; });
      button.disabled = accepted || (verification && direct);
      if (!accepted && direct) button.textContent = sendLabel();
      challenge = '';
      if (widget !== null && !accepted && direct) window.turnstile?.reset(widget);
    }
  });

  form.hidden = false;
  if (form.dataset.delivery === 'direct' && config?.url && config?.publishableKey && crypto.randomUUID) {
    button.disabled = true;
    button.textContent = 'Conectando…';
    mode.textContent = 'Verificando la conexión con Cartografunk…';
    draftButton.hidden = false;
    connect();
  }
})();
