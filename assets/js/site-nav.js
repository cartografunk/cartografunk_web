(() => {
  const toggle = document.querySelector('.nav-toggle');
  const menu = document.getElementById('siteMenu');
  if (!toggle || !menu) return;

  const setOpen = open => {
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Cerrar menú' : 'Abrir menú');
    menu.classList.toggle('is-open', open);
    toggle.querySelector('span').textContent = open ? 'Cerrar' : 'Menú';
  };

  toggle.addEventListener('click', () => {
    setOpen(toggle.getAttribute('aria-expanded') !== 'true');
  });

  menu.addEventListener('click', event => {
    if (event.target.closest('a')) setOpen(false);
  });

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
      setOpen(false);
      toggle.focus();
    }
  });

  document.addEventListener('click', event => {
    if (toggle.getAttribute('aria-expanded') !== 'true') return;
    if (!event.target.closest('.site-header')) setOpen(false);
  });

  document.addEventListener('focusin', event => {
    if (!event.target.closest('.site-header')) setOpen(false);
  });
  window.matchMedia('(max-width: 850px)').addEventListener('change', () => setOpen(false));
})();
