(() => {
  const button = document.getElementById('refreshPreparation');
  const count = document.getElementById('preparationCount');
  const body = document.getElementById('preparationBody');
  const purposes = { tesis: 'Tesis o investigación', oficina: 'Trabajo de oficina',
    negocio: 'Negocio o emprendimiento', contenido: 'Creación de contenido', otro: 'Otro' };
  const readiness = { listo: 'listo', ayuda: 'necesita ayuda', no_se: 'no sabe' };

  function cell(row, value) {
    const td = document.createElement('td');
    td.textContent = value || '—';
    row.append(td);
  }

  button.addEventListener('click', async () => {
    button.disabled = true;
    count.textContent = 'Cargando respuestas…';
    try {
      const rows = await window.CARTOGRAFUNK_CRM.rpc('crm_preparacion_ia_lista', {});
      body.replaceChildren();
      let completed = 0;
      for (const item of rows || []) {
        const tr = document.createElement('tr');
        const p = item.preparacion;
        if (p) completed++;
        cell(tr, item.nombre);
        cell(tr, p ? `${purposes[p.uso_principal] || p.uso_principal}${p.tarea_concreta ? ` · ${p.tarea_concreta}` : ''}` : null);
        cell(tr, p ? `${p.sistema}; Python ${readiness[p.python] || p.python}; OpenCode ${readiness[p.opencode] || p.opencode}; VS Code ${readiness[p.vscode] || p.vscode}; GitHub ${readiness[p.github] || p.github}` : null);
        cell(tr, p?.suscripciones?.join(', '));
        cell(tr, p ? `${p.internet}; descarga previa: ${p.descarga_previa ? 'sí' : 'no'}` : null);
        body.append(tr);
      }
      count.textContent = `${completed} de ${(rows || []).length} personas respondieron.`;
    } catch {
      count.textContent = 'No se pudieron cargar las respuestas. Revisa tu sesión e intenta de nuevo.';
    } finally { button.disabled = false; }
  });
})();
