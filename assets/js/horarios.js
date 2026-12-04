(() => {
  const config = window.CARTOGRAFUNK_SUPABASE;
  const form = document.getElementById('availabilityForm');
  const status = document.getElementById('availabilityStatus');
  const preparationForm = document.getElementById('preparationForm');
  const preparationStatus = document.getElementById('preparationStatus');
  const downloadsCard = document.getElementById('downloadsCard');
  const downloadsList = document.getElementById('downloadsList');
  const downloadsStatus = document.getElementById('downloadsStatus');
  const quickInstall = document.getElementById('quickInstall');
  const quickInstallCommand = document.getElementById('quickInstallCommand');
  const copyInstallCommand = document.getElementById('copyInstallCommand');
  const copyInstallStatus = document.getElementById('copyInstallStatus');
  const installVideoLink = document.getElementById('installVideoLink');
  const token = location.hash.slice(1).trim();
  const localPreview = ['localhost', '127.0.0.1'].includes(location.hostname)
    && new URLSearchParams(location.search).has('preview-preparacion');
  const downloads = [
    { key: 'python', title: 'Python', action: 'Descargar Python', url: 'https://www.python.org/downloads/',
      hint: 'Instálalo y comprueba que abre desde la terminal.' },
    { key: 'vscode', title: 'VS Code', action: 'Descargar VS Code', url: 'https://code.visualstudio.com/download',
      hint: 'Instálalo y abre el editor al menos una vez.' },
    { key: 'github', title: 'Cuenta de GitHub', action: 'Crear cuenta gratis', url: 'https://github.com/signup',
      hint: 'Verifica tu correo y comprueba que puedes iniciar sesión.' },
    { key: 'opencode', title: 'OpenCode', action: 'Ver descarga e instalación', url: 'https://opencode.ai/docs/',
      hint: 'Sigue las instrucciones para tu sistema y comprueba que responde.' },
  ];
  const days = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
  const blocks = [
    ['09', '09:00–11:00'], ['12', '12:00–14:00'],
    ['16', '16:00–18:00'], ['19', '19:00–21:00'],
  ];
  const noSlots = document.getElementById('noSlots');
  const recommended = (day, hour) => day <= 5 ? hour === '19' : ['09', '12', '16'].includes(hour);
  let closingTime;

  function setStatus(text, state = '') {
    status.textContent = text;
    status.dataset.state = state;
  }

  function setPreparationStatus(text, state = '') {
    preparationStatus.textContent = text;
    preparationStatus.dataset.state = state;
  }

  function renderDownloads() {
    const pending = downloads.filter(item => !preparationForm.querySelector(`[name="herramienta"][value="${item.key}"]`).checked);
    const windows = preparationForm.querySelector('[name="sistema"][value="windows"]').checked;
    quickInstall.hidden = !windows || !pending.some(item => item.key !== 'github');
    const pendingFlags = { python: '-Python', vscode: '-VSCode', opencode: '-OpenCode' };
    const installerUrl = `${location.origin}/assets/downloads/preparar_curso_windows.ps1`;
    const flags = pending.map(item => pendingFlags[item.key]).filter(Boolean).join(' ');
    quickInstallCommand.textContent = `$p=Join-Path $env:TEMP 'cartografunk-preparar.ps1'; try { Invoke-WebRequest '${installerUrl}' -UseBasicParsing -OutFile $p -ErrorAction Stop; powershell -NoProfile -ExecutionPolicy Bypass -File $p ${flags} } catch { Write-Error $_ }`;
    downloadsList.replaceChildren();
    downloadsCard.hidden = false;
    if (!pending.length) {
      const complete = document.createElement('p');
      complete.className = 'downloads-complete';
      complete.textContent = '¡Todo listo! Ya tienes las cuatro herramientas preparadas.';
      downloadsList.append(complete);
      return;
    }
    for (const item of pending) {
      const row = document.createElement('div');
      row.className = 'download-row';
      const info = document.createElement('div');
      const title = document.createElement('h3');
      title.textContent = item.title;
      const hint = document.createElement('p');
      hint.textContent = item.hint;
      const link = document.createElement('a');
      link.href = item.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = item.action;
      info.append(title, hint, link);
      const done = document.createElement('label');
      done.className = 'download-done';
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.dataset.tool = item.key;
      done.append(checkbox, document.createTextNode(item.key === 'github' ? 'Ya tengo mi cuenta' : 'Ya lo tengo'));
      row.append(info, done);
      downloadsList.append(row);
    }
  }

  async function savePreparation() {
    const data = new FormData(preparationForm);
    await rpc('guardar_preparacion_ia_v2', {
      p_token: token,
      p_sistema: data.get('sistema'),
      p_python: data.getAll('herramienta').includes('python') ? 'listo' : 'ayuda',
      p_opencode: data.getAll('herramienta').includes('opencode') ? 'listo' : 'ayuda',
      p_vscode: data.getAll('herramienta').includes('vscode') ? 'listo' : 'ayuda',
      p_github: data.getAll('herramienta').includes('github') ? 'listo' : 'ayuda',
      p_suscripciones: data.getAll('suscripcion'),
      p_internet: data.get('internet'),
      p_descarga_previa: false,
      p_uso_principal: data.get('uso_principal'),
      p_tarea_concreta: String(data.get('tarea_concreta') || '').trim() || null,
    });
  }

  async function rpc(name, payload) {
    let response;
    try {
      response = await fetch(`${config.url}/rest/v1/rpc/${name}`, {
        method: 'POST',
        headers: { apikey: config.publishableKey, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        cache: 'no-store',
      });
    } catch {
      throw new Error('Sin conexión. Revisa tu internet e intenta de nuevo.');
    }
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      if (data?.message === 'La votación está cerrada')
        throw new Error('La votación ya cerró. Te escribiremos con tu grupo.');
      if (data?.message === 'Enlace inválido o vencido' || name === 'ver_horarios')
        throw new Error('Este enlace no está disponible. Solicita uno nuevo a Cartografunk.');
      throw new Error('No se pudo completar la solicitud. Intenta de nuevo.');
    }
    return data;
  }

  function drawGroup(container, saved, showRecommended) {
    for (let index = 0; index < days.length; index++) {
      const dayBlocks = blocks.filter(([hour]) => recommended(index + 1, hour) === showRecommended);
      if (!dayBlocks.length) continue;
      const fieldset = document.createElement('fieldset');
      const legend = document.createElement('legend');
      legend.textContent = days[index];
      fieldset.append(legend);
      const grid = document.createElement('div');
      grid.className = 'slot-grid';
      for (const [hour, label] of dayBlocks) {
        const option = document.createElement('label');
        option.className = 'slot';
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.name = 'horario';
        checkbox.value = `${index + 1}-${hour}`;
        checkbox.checked = saved.includes(checkbox.value);
        option.append(checkbox, document.createTextNode(label));
        grid.append(option);
      }
      fieldset.append(grid);
      container.append(fieldset);
    }
  }

  function draw(saved) {
    const container = document.getElementById('days');
    const intro = document.createElement('p');
    intro.className = 'schedule-section-title';
    intro.textContent = 'Horarios sugeridos';
    container.append(intro);
    drawGroup(container, saved, true);
    const more = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = 'Ver más horarios';
    more.append(summary);
    drawGroup(more, saved, false);
    more.open = saved.some(value => {
      const [day, hour] = value.split('-');
      return !recommended(Number(day), hour);
    });
    container.append(more);
  }

  async function loadPreparation() {
    const card = preparationForm.closest('.preparation-card');
    try {
      const saved = await rpc('ver_preparacion_ia', { p_token: token });
      card.hidden = false;
      if (saved.sistema) {
        const system = preparationForm.querySelector(`[name="sistema"][value="${saved.sistema}"]`);
        if (system) system.checked = true;
      }
      if (saved.internet) {
        const internet = preparationForm.querySelector(`[name="internet"][value="${saved.internet}"]`);
        if (internet) internet.checked = true;
      }
      for (const input of preparationForm.querySelectorAll('[name="herramienta"]')) {
        input.checked = saved[input.value] === 'listo';
      }
      for (const input of preparationForm.querySelectorAll('[name="suscripcion"]')) {
        input.checked = (saved.suscripciones || []).includes(input.value);
      }
      if (saved.uso_principal) {
        const choice = preparationForm.querySelector(`[name="uso_principal"][value="${saved.uso_principal}"]`);
        if (choice) choice.checked = true;
      }
      preparationForm.elements.tarea_concreta.value = saved.tarea_concreta || '';
      if (saved.actualizado_at) {
        setPreparationStatus('Ya guardamos tus respuestas. Puedes actualizarlas.', 'success');
        renderDownloads();
      }
    } catch (error) {
      card.hidden = false;
      preparationForm.hidden = true;
      setPreparationStatus(error.message, 'error');
    }
  }

  async function load() {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(token)) {
      setStatus('Este enlace de votación no es válido. Solicita uno nuevo a Cartografunk.', 'error');
      return;
    }
    try {
      const configuration = await rpc('crm_config_ia', {});
      closingTime = Date.parse(configuration.cierre_at);
      if (!Number.isFinite(closingTime)) throw new Error('No se pudo consultar la fecha límite.');
      const deadline = new Intl.DateTimeFormat('es-MX', { timeZone: 'America/Mexico_City',
        day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(closingTime));
      document.getElementById('voteDeadline').textContent =
        `Ayúdanos a cerrar los grupos: responde antes del ${deadline} (hora de Ciudad de México). Después te escribiremos con tu grupo.`;
      const data = await rpc('ver_horarios', { p_token: token });
      await loadPreparation();
      document.getElementById('courseName').textContent = data.curso;
      document.getElementById('availabilityComment').value = data.comentario || '';
      draw(data.opciones || []);
      noSlots.checked = Boolean(data.sin_bloques);
      form.hidden = Date.now() >= closingTime;
      if (form.hidden) {
        setStatus('La votación ya cerró. Te escribiremos con tu grupo.', 'success');
        return;
      }
      if (data.respondio_at) setStatus('Ya recibimos una respuesta. Puedes actualizarla si cambió tu disponibilidad.', 'success');
    } catch (error) { setStatus(error.message, 'error'); }
  }

  form.addEventListener('change', event => {
    if (event.target === noSlots && noSlots.checked) {
      form.querySelectorAll('input[name="horario"]').forEach(input => { input.checked = false; });
    } else if (event.target.matches('input[name="horario"]') && event.target.checked) {
      noSlots.checked = false;
    }
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!closingTime || Date.now() >= closingTime) {
      form.hidden = true;
      setStatus('La votación ya cerró. Te escribiremos con tu grupo.', 'error');
      return;
    }
    const options = [...form.querySelectorAll('input[name="horario"]:checked')].map(input => input.value);
    const comment = document.getElementById('availabilityComment').value.trim();
    if (!options.length && !noSlots.checked && !comment) {
      setStatus('Marca al menos un horario, indica que ninguno te sirve o escribe cuándo sí puedes.', 'error');
      return;
    }
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    setStatus('Guardando…');
    try {
      await rpc('guardar_horarios_v2', { p_token: token, p_opciones: options,
        p_sin_bloques: noSlots.checked, p_comentario: comment || null });
      setStatus('¡Gracias! Guardamos tu disponibilidad. Te avisaremos antes de confirmar fechas y reuniones.', 'success');
    } catch (error) { setStatus(error.message, 'error'); }
    finally { button.disabled = false; }
  });

  preparationForm.addEventListener('change', event => {
    if (localPreview && ['herramienta', 'sistema'].includes(event.target.name)) renderDownloads();
    if (event.target.name !== 'suscripcion') return;
    const none = preparationForm.querySelector('[name="suscripcion"][value="ninguna"]');
    if (event.target === none && none.checked) {
      preparationForm.querySelectorAll('[name="suscripcion"]:not([value="ninguna"])')
        .forEach(input => { input.checked = false; });
    } else if (event.target.checked) { none.checked = false; }
  });

  preparationForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (!preparationForm.reportValidity()) return;
    const data = new FormData(preparationForm);
    const subscriptions = data.getAll('suscripcion');
    if (!subscriptions.length) {
      setPreparationStatus('Marca tus suscripciones o «Ninguna».', 'error');
      return;
    }
    const task = String(data.get('tarea_concreta') || '').trim();
    if (data.get('uso_principal') === 'otro' && !task) {
      setPreparationStatus('Cuéntanos qué quieres hacer en la respuesta breve.', 'error');
      preparationForm.elements.tarea_concreta.focus();
      return;
    }
    const button = preparationForm.querySelector('button[type="submit"]');
    button.disabled = true;
    setPreparationStatus('Guardando…');
    try {
      await savePreparation();
      setPreparationStatus('¡Listo! Guardamos tus respuestas para preparar la clase.', 'success');
      renderDownloads();
    } catch (error) { setPreparationStatus(error.message, 'error'); }
    finally { button.disabled = false; }
  });

  downloadsList.addEventListener('change', async event => {
    const checkbox = event.target.closest('input[data-tool]');
    if (!checkbox || !checkbox.checked) return;
    const input = preparationForm.querySelector(`[name="herramienta"][value="${checkbox.dataset.tool}"]`);
    if (!input || input.checked) return;
    input.checked = true;
    checkbox.disabled = true;
    downloadsStatus.textContent = 'Guardando avance…';
    downloadsStatus.dataset.state = '';
    try {
      if (!localPreview) await savePreparation();
      renderDownloads();
      downloadsStatus.textContent = localPreview
        ? 'Vista previa: quitamos esa tarea solo en esta pestaña.'
        : 'Avance guardado. Ya quitamos esa tarea de tus pendientes.';
      downloadsStatus.dataset.state = 'success';
    } catch (error) {
      input.checked = false;
      checkbox.checked = false;
      checkbox.disabled = false;
      downloadsStatus.textContent = error.message;
      downloadsStatus.dataset.state = 'error';
    }
  });

  copyInstallCommand.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(quickInstallCommand.textContent);
      copyInstallStatus.textContent = 'Comando copiado. Pégalo en PowerShell y presiona Enter.';
      copyInstallStatus.dataset.state = 'success';
    } catch {
      copyInstallStatus.textContent = 'No se pudo copiar. Selecciona el comando de arriba y cópialo manualmente.';
      copyInstallStatus.dataset.state = 'error';
    }
  });

  const videoUrl = installVideoLink.dataset.videoUrl;
  if (/^https:\/\//.test(videoUrl || '')) {
    installVideoLink.href = videoUrl;
    installVideoLink.hidden = false;
  }

  if (localPreview) {
    document.querySelector('main > section.card').hidden = true;
    preparationForm.closest('.preparation-card').hidden = false;
    preparationForm.querySelector('button[type="submit"]').disabled = true;
    setPreparationStatus('Vista previa local: el envío está desactivado.');
    renderDownloads();
  } else { load(); }
})();
