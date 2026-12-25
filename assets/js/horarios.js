(() => {
  const config = window.CARTOGRAFUNK_SUPABASE;
  const form = document.getElementById('availabilityForm');
  const status = document.getElementById('availabilityStatus');
  const preparationForm = document.getElementById('preparationForm');
  const preparationStatus = document.getElementById('preparationStatus');
  const sessionsCard = document.getElementById('sessionsCard');
  const sessionsStatus = document.getElementById('sessionsStatus');
  const sessionsList = document.getElementById('sessionsList');
  const preparationQuestions = document.getElementById('preparationQuestions');
  const downloadsCard = document.getElementById('downloadsCard');
  const downloadsList = document.getElementById('downloadsList');
  const downloadsStatus = document.getElementById('downloadsStatus');
  const quickInstall = document.getElementById('quickInstall');
  const quickInstallCommand = document.getElementById('quickInstallCommand');
  const copyInstallCommand = document.getElementById('copyInstallCommand');
  const copyInstallStatus = document.getElementById('copyInstallStatus');
  const installVideoLink = document.getElementById('installVideoLink');
  const editPreparation = document.getElementById('editPreparation');
  const token = location.hash.slice(1).trim();
  const localPreview = ['localhost', '127.0.0.1'].includes(location.hostname)
    && new URLSearchParams(location.search).has('preview-preparacion');
  const sessionsPreview = ['localhost', '127.0.0.1'].includes(location.hostname)
    && new URLSearchParams(location.search).has('preview-sesiones');
  const days = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
  const blocks = [
    ['09', '09:00–11:00'], ['12', '12:00–14:00'],
    ['16', '16:00–18:00'], ['19', '19:00–21:00'],
  ];
  const noSlots = document.getElementById('noSlots');
  const recommended = (day, hour) => day <= 5 ? hour === '19' : ['09', '12', '16'].includes(hour);
  let closingTime;
  let savedPreparation = false;

  function setStatus(text, state = '') {
    status.textContent = text;
    status.dataset.state = state;
  }

  function setPreparationStatus(text, state = '') {
    preparationStatus.textContent = text;
    preparationStatus.dataset.state = state;
  }

  function renderSessions(data, preview = false) {
    sessionsCard.hidden = false;
    sessionsList.replaceChildren();
    if (!data.grupo) {
      sessionsStatus.textContent = 'Tu grupo está por confirmar. Aquí aparecerán las videollamadas cuando esté listo.';
      return;
    }
    sessionsStatus.textContent = `Grupo ${data.grupo} · hora de Ciudad de México.`;
    for (const session of data.sesiones || []) {
      const item = document.createElement('li');
      const title = document.createElement('strong');
      title.textContent = `Sesión ${session.numero} de 3`;
      const date = document.createElement('span');
      date.textContent = new Intl.DateTimeFormat('es-MX', {
        timeZone: 'America/Mexico_City', weekday: 'long', day: 'numeric', month: 'long',
        hour: 'numeric', minute: '2-digit', hour12: true,
      }).format(new Date(session.inicio));
      item.append(title, date);
      if (preview) {
        const example = document.createElement('span');
        example.textContent = 'Vista previa: aquí irá el enlace de Google Meet.';
        item.append(example);
      } else if (/^https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/i.test(session.meet_url || '')) {
        const link = document.createElement('a');
        link.href = session.meet_url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = 'Entrar a Google Meet';
        item.append(link);
      }
      sessionsList.append(item);
    }
    if (!sessionsList.children.length) sessionsStatus.textContent += ' Los enlaces están por publicarse.';
  }

  async function loadSessions() {
    try { renderSessions(await rpc('ver_mis_sesiones_ia', { p_token: token })); }
    catch { sessionsCard.hidden = false; sessionsStatus.textContent = 'No pudimos cargar tus videollamadas. Actualiza la página o escríbenos.'; }
  }

  function renderDownloads() {
    const pending = [];
    for (const row of downloadsList.querySelectorAll('.download-row')) {
      const checkbox = row.querySelector('[name="herramienta"]');
      row.querySelector('.download-link').hidden = !savedPreparation || checkbox.checked;
      row.classList.toggle('download-ready', checkbox.checked);
      if (!checkbox.checked) pending.push(checkbox.value);
    }
    const selectedSystem = preparationForm.querySelector('[name="sistema"]:checked')?.value;
    quickInstall.hidden = !savedPreparation || selectedSystem !== 'windows'
      || !pending.some(key => key !== 'github');
    quickInstallCommand.textContent = buildTerminalScript(pending);
  }

  function showRequirements() {
    preparationQuestions.hidden = true;
    downloadsCard.hidden = false;
    renderDownloads();
  }

  function showQuestions() {
    downloadsCard.hidden = true;
    preparationQuestions.hidden = false;
  }

  function buildTerminalScript(pending) {
    const lines = ["& {", "  $ErrorActionPreference = 'Stop'"];
    if (pending.includes('python') || pending.includes('vscode')) {
      lines.push("  if (-not (Get-Command winget.exe -ErrorAction SilentlyContinue)) { throw 'Falta winget. Instala App Installer desde Microsoft Store.' }");
    }
    if (pending.includes('python')) {
      lines.push('  winget install --id Python.Python.3.14 --exact --source winget --scope user --accept-package-agreements --accept-source-agreements --disable-interactivity');
      lines.push("  if ($LASTEXITCODE -ne 0) { throw 'No se pudo instalar Python.' }");
    }
    if (pending.includes('vscode')) {
      lines.push('  winget install --id Microsoft.VisualStudioCode --exact --source winget --scope user --accept-package-agreements --accept-source-agreements --disable-interactivity');
      lines.push("  if ($LASTEXITCODE -ne 0) { throw 'No se pudo instalar VS Code.' }");
    }
    if (pending.includes('opencode')) {
      lines.push("  $arch = [System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString()");
      lines.push("  if ($arch -eq 'X64') { $archive = 'opencode-windows-x64.zip' } elseif ($arch -eq 'Arm64') { $archive = 'opencode-windows-arm64.zip' } else { throw 'Arquitectura no compatible con OpenCode.' }");
      lines.push("  $work = Join-Path $env:TEMP ('cartografunk-' + [guid]::NewGuid().ToString('N'))");
      lines.push("  $zip = Join-Path $work $archive");
      lines.push("  $unpacked = Join-Path $work 'opencode'");
      lines.push("  $destination = Join-Path $env:LOCALAPPDATA 'Cartografunk\\bin'");
      lines.push("  New-Item -ItemType Directory -Path $work, $unpacked -Force | Out-Null");
      lines.push("  try {");
      lines.push('    Invoke-WebRequest -Uri "https://opencode.ai/update/api/latest/cli/opencode/$archive" -OutFile $zip -UseBasicParsing');
      lines.push("    Expand-Archive -LiteralPath $zip -DestinationPath $unpacked -Force");
      lines.push("    $binary = Get-ChildItem -LiteralPath $unpacked -Filter opencode.exe -File -Recurse | Select-Object -First 1");
      lines.push("    if (-not $binary) { throw 'La descarga no contenía opencode.exe.' }");
      lines.push("    New-Item -ItemType Directory -Path $destination -Force | Out-Null");
      lines.push("    Copy-Item -LiteralPath $binary.FullName -Destination (Join-Path $destination 'opencode.exe') -Force");
      lines.push("    $userPath = [Environment]::GetEnvironmentVariable('Path', 'User')");
      lines.push("    if (-not $userPath) { $userPath = '' }");
      lines.push("    if (($userPath -split ';') -notcontains $destination) { [Environment]::SetEnvironmentVariable('Path', (($userPath.TrimEnd(';') + ';' + $destination).TrimStart(';')), 'User') }");
      lines.push("    if (($env:Path -split ';') -notcontains $destination) { $env:Path += ';' + $destination }");
      lines.push("    & (Join-Path $destination 'opencode.exe') --version");
      lines.push("    if ($LASTEXITCODE -ne 0) { throw 'OpenCode no pudo iniciarse.' }");
      lines.push("  } finally { if (Test-Path -LiteralPath $work) { Remove-Item -LiteralPath $work -Recurse -Force } }");
    }
    lines.push("  Write-Host 'Instalación terminada. Abre otra terminal para usar los programas.'");
    lines.push('}');
    return lines.join('\n');
  }

  async function savePreparation() {
    if (localPreview) return;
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
        savedPreparation = true;
        setPreparationStatus('Ya guardamos tus respuestas. Puedes actualizarlas.', 'success');
        showRequirements();
      } else {
        showQuestions();
      }
    } catch (error) {
      card.hidden = false;
      preparationForm.hidden = true;
      setPreparationStatus(error.message, 'error');
    }
  }

  async function load() {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(token)) {
      document.getElementById('courseName').hidden = true;
      document.getElementById('voteDeadline').hidden = true;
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
      await loadSessions();
      await loadPreparation();
      document.getElementById('courseName').textContent = data.curso;
      document.getElementById('availabilityComment').value = data.comentario || '';
      draw(data.opciones || []);
      noSlots.checked = Boolean(data.sin_bloques);
      form.hidden = Date.now() >= closingTime;
      if (form.hidden) {
        form.closest('main > section.card').hidden = true;
        setStatus('La votación ya cerró. Te escribiremos con tu grupo.', 'success');
        return;
      }
      if (data.respondio_at) setStatus('Ya recibimos una respuesta. Puedes actualizarla si cambió tu disponibilidad.', 'success');
    } catch (error) {
      document.getElementById('courseName').hidden = true;
      document.getElementById('voteDeadline').hidden = true;
      setStatus(error.message, 'error');
    }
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

  preparationForm.addEventListener('change', async event => {
    if (event.target.name === 'herramienta' && savedPreparation && !localPreview) {
      const input = event.target;
      downloadsStatus.textContent = 'Guardando avance…';
      downloadsStatus.dataset.state = '';
      try {
        await savePreparation();
        renderDownloads();
        downloadsStatus.textContent = 'Requisitos actualizados.';
        downloadsStatus.dataset.state = 'success';
      } catch (error) {
        input.checked = !input.checked;
        renderDownloads();
        downloadsStatus.textContent = error.message;
        downloadsStatus.dataset.state = 'error';
      }
    }
    if (event.target.name === 'herramienta' && savedPreparation && localPreview) renderDownloads();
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
      savedPreparation = true;
      setPreparationStatus(localPreview
        ? 'Vista previa: el diagnóstico se guardó solo en esta pestaña.'
        : '¡Listo! Guardamos tus respuestas para preparar la clase.', 'success');
      showRequirements();
    } catch (error) { setPreparationStatus(error.message, 'error'); }
    finally { button.disabled = false; }
  });

  editPreparation.addEventListener('click', () => {
    showQuestions();
    setPreparationStatus('Puedes actualizar tus respuestas y volver a guardarlas.', '');
    preparationQuestions.scrollIntoView({ block: 'start' });
  });

  copyInstallCommand.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(quickInstallCommand.textContent);
      copyInstallStatus.textContent = 'Script copiado. Pégalo en PowerShell y presiona Enter.';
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
    setPreparationStatus('Vista previa local: puedes probar el flujo sin enviar respuestas.');
    showQuestions();
  } else if (sessionsPreview) {
    document.querySelector('main > section.card').hidden = true;
    renderSessions({ grupo: 'Sábado 18:00', sesiones: [
      { numero: 1, inicio: '2026-12-06T00:00:00Z' },
      { numero: 2, inicio: '2026-12-13T00:00:00Z' },
      { numero: 3, inicio: '2026-12-20T00:00:00Z' },
    ] }, true);
  } else { load(); }
})();
