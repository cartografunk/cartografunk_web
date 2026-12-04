(() => {
  const config = window.CARTOGRAFUNK_SUPABASE;
  const status = document.getElementById('agendaStatus');
  const cards = document.getElementById('sessionCards');
  const params = new URLSearchParams(location.search);
  const preview = ['localhost', '127.0.0.1'].includes(location.hostname) && params.has('preview');
  const token = location.hash.slice(1).trim();
  const duration = 120;
  const formatter = new Intl.DateTimeFormat('es-MX', {
    timeZone: 'America/Mexico_City', weekday: 'long', day: 'numeric',
    month: 'long', hour: 'numeric', minute: '2-digit', hour12: true,
  });

  function setStatus(message, state = '') {
    status.textContent = message;
    status.dataset.state = state;
  }

  function dateInMexico(date = new Date()) {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Mexico_City',
      year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
    const part = name => parts.find(item => item.type === name).value;
    return `${part('year')}-${part('month')}-${part('day')}`;
  }

  function timeOptions(dateValue) {
    if (!dateValue) return [];
    const day = new Date(`${dateValue}T12:00:00Z`).getUTCDay();
    const start = day === 0 || day === 6 ? 11 * 60 : 18 * 60;
    const end = day === 0 || day === 6 ? 23 * 60 : 21 * 60;
    const values = [];
    for (let minute = start; minute + duration <= end; minute += 30) {
      const hh = String(Math.floor(minute / 60)).padStart(2, '0');
      const mm = String(minute % 60).padStart(2, '0');
      values.push(`${hh}:${mm}`);
    }
    return values;
  }

  async function rpc(name, body) {
    const response = await fetch(`${config.url}/rest/v1/rpc/${name}`, {
      method: 'POST', cache: 'no-store',
      headers: { apikey: config.publishableKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new Error(data?.message || 'No se pudo guardar. Intenta de nuevo.');
    return data;
  }

  function drawSession(number, reservation) {
    const card = document.createElement('section');
    card.className = 'individual-session';
    const title = document.createElement('h2');
    title.textContent = `Sesión ${number} de 3`;
    const description = document.createElement('p');
    description.textContent = reservation
      ? `${formatter.format(new Date(reservation.inicio))} · ${reservation.estado === 'confirmada' ? 'Confirmada' : 'Solicitud recibida'}`
      : 'Elige el día y la hora que te sirvan.';
    if (reservation) description.className = 'session-state';
    const form = document.createElement('form');
    const dateLabel = document.createElement('label');
    dateLabel.textContent = 'Día';
    const date = document.createElement('input');
    date.type = 'date'; date.required = true; date.min = dateInMexico();
    const max = new Date(Date.now() + 45 * 86400000);
    date.max = dateInMexico(max);
    dateLabel.append(date);
    const timeLabel = document.createElement('label');
    timeLabel.textContent = 'Hora de inicio';
    const time = document.createElement('select');
    time.required = true;
    timeLabel.append(time);
    const button = document.createElement('button');
    button.type = 'submit';
    button.textContent = reservation ? 'Cambiar mi solicitud' : 'Solicitar este horario';
    const feedback = document.createElement('p');
    feedback.setAttribute('role', 'status');
    function updateTimes() {
      time.replaceChildren(new Option('Elige una hora', ''));
      for (const value of timeOptions(date.value)) time.add(new Option(value, value));
    }
    date.addEventListener('change', updateTimes);
    updateTimes();
    form.append(dateLabel, timeLabel, button, feedback);
    if (reservation?.estado === 'confirmada') form.hidden = true;
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      const start = new Date(`${date.value}T${time.value}:00-06:00`);
      if (start.getTime() < Date.now() + 4 * 3600000) {
        feedback.textContent = 'Elige un horario con al menos 4 horas de anticipación.';
        feedback.className = 'error';
        return;
      }
      button.disabled = true;
      feedback.textContent = 'Guardando solicitud…';
      feedback.className = '';
      try {
        const result = preview ? { inicio: start.toISOString(), estado: 'solicitada' }
          : await rpc('solicitar_sesion_individual', {
            p_token: token, p_numero: number, p_inicio: start.toISOString(),
          });
        description.textContent = `${formatter.format(new Date(result.inicio))} · Solicitud recibida`;
        description.className = 'session-state';
        button.textContent = 'Cambiar mi solicitud';
        feedback.textContent = 'Recibimos tu horario. Te confirmaremos la cita y el enlace.';
      } catch (error) {
        feedback.textContent = error.message;
        feedback.className = 'error';
      } finally { button.disabled = false; }
    });
    card.append(title, description, form);
    return card;
  }

  async function load() {
    if (preview) {
      setStatus('Vista previa local: puedes probar la agenda sin enviar solicitudes.', 'success');
      cards.replaceChildren(drawSession(2), drawSession(3));
      cards.hidden = false;
      return;
    }
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(token)) {
      setStatus('Este enlace no es válido. Solicita uno nuevo a Cartografunk.', 'error');
      return;
    }
    try {
      const data = await rpc('ver_agenda_individual', { p_token: token });
      if (!data.habilitada || data.duracion_min !== duration) {
        setStatus('Tu agenda está por habilitarse. Te avisaremos cuando puedas elegir horarios.');
        return;
      }
      setStatus('Selecciona tus sesiones 2 y 3. Puedes modificar una solicitud antes de que se confirme.');
      cards.replaceChildren(...[2, 3].map(number => drawSession(number,
        (data.reservas || []).find(item => item.numero === number))));
      cards.hidden = false;
    } catch {
      setStatus('No pudimos abrir tu agenda. Comprueba el enlace o escríbenos.', 'error');
    }
  }
  load();
})();
