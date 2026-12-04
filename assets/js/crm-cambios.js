(() => {
  const refresh = document.getElementById('refreshChanges');
  const status = document.getElementById('changesStatus');
  const body = document.getElementById('changesBody');
  const rpc = (name, payload) => window.CARTOGRAFUNK_CRM.rpc(name, payload);

  function cell(row, value) {
    const td = document.createElement('td');
    td.textContent = value || '—';
    row.append(td);
    return td;
  }

  async function load() {
    refresh.disabled = true;
    status.textContent = 'Cargando solicitudes…';
    try {
      const rows = await rpc('crm_cambios_ia_lista', {});
      body.replaceChildren();
      for (const item of rows || []) {
        const row = document.createElement('tr');
        const person = cell(row, item.nombre);
        const email = document.createElement('small');
        email.textContent = item.email || '';
        person.append(document.createElement('br'), email);
        cell(row, item.alcance === 'una_sesion' ? 'Una sesión' : 'Grupo completo');
        cell(row, item.detalle);
        cell(row, item.grupo || 'Sin grupo registrado');
        const action = cell(row, '');
        action.textContent = '';
        if (item.estado === 'pendiente') {
          const input = document.createElement('input');
          input.type = 'text';
          input.maxLength = 500;
          input.placeholder = 'Qué acordaste con esta persona';
          input.setAttribute('aria-label', `Nota para ${item.nombre}`);
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'secondary-button';
          button.textContent = 'Marcar gestionada';
          button.addEventListener('click', async () => {
            const note = input.value.trim();
            if (!note) { status.textContent = 'Escribe qué acordaste antes de cerrar la solicitud.'; return; }
            button.disabled = true;
            status.textContent = `Guardando gestión de ${item.nombre}…`;
            try {
              await rpc('crm_gestionar_cambio_ia', {
                p_inscripcion_id: item.inscripcion_id, p_nota: note,
              });
              await load();
              status.textContent = `Solicitud de ${item.nombre} marcada como gestionada.`;
            } catch (error) {
              status.textContent = error.message;
              button.disabled = false;
            }
          });
          action.append(input, button);
        } else {
          action.textContent = `Gestionada${item.nota_admin ? ` · ${item.nota_admin}` : ''}`;
        }
        body.append(row);
      }
      const pending = (rows || []).filter(item => item.estado === 'pendiente').length;
      status.textContent = `${pending} solicitud(es) pendientes · ${(rows || []).length} en total.`;
    } catch (error) { status.textContent = error.message; }
    finally { refresh.disabled = false; }
  }

  refresh.addEventListener('click', load);
})();
