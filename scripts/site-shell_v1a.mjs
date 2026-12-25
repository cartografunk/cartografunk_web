// Única navegación del sitio público. Se integra en HTML durante la compilación.
const primary = [
  ["servicios", "Servicios"], ["proyectos", "Proyectos"],
  ["cursos", "Cursos"], ["nosotros", "Nosotros"],
];
const secondary = [
  ["dj", "DJ y eventos"], ["reporte-agua", "Reporte de agua"],
  ["marcas", "Media kit"], ["actualidad", "Actualidad"],
  ["daft-metro", "Daft Metro"],
];

const logo = `<img class="brand-mark" src="/assets/img/logo_v1a.webp" width="27" height="40" alt="" decoding="async">`;
const brand = `<a class="brand" href="/" aria-label="Cartografunk, inicio">${logo}Cartografunk</a>`;
const contact = `<a class="nav-cta" href="/nosotros.html#contacto">Contacto <span aria-hidden="true">↗</span></a>`;
const resources = `<link rel="preload" href="/assets/fonts/manrope-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="preload" href="/assets/fonts/source-sans-3-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="/assets/css/editorial-v1a.css">
  <script defer src="/assets/js/site-nav.js"></script>`;

export function withSiteShell(html, file) {
  const links = list => list.map(([page,label]) =>
    `<a href="/${page}.html"${page+'.html' === file ? ' aria-current="page"' : ''}>${label}</a>`
  ).join('\n        ');
  const header = `<a class="skip-link" href="#contenido">Saltar al contenido</a>
  <header class="site-header">
    <div class="site-header-inner">
      ${brand}
      <button class="nav-toggle" type="button" aria-expanded="false" aria-controls="siteMenu" aria-label="Abrir menú"><span>Menú</span><i aria-hidden="true"></i></button>
      <nav id="siteMenu" class="site-menu" aria-label="Navegación principal">
        ${links(primary)}
        ${contact}
        <a class="menu-extra" href="/dj.html">DJ y eventos</a>
      </nav>
    </div>
  </header>`;
  const footer = `<footer class="site-footer">
    <div class="site-footer-inner">
      <div class="footer-intro">${brand}<p>Cartografía, análisis de datos y trabajo de campo en México.</p></div>
      <div><h2>Estudio</h2><a href="/">Inicio</a>${links(primary)}</div>
      <div><h2>Explora</h2>${links(secondary)}</div>
      <div><h2>Contacto</h2><a href="mailto:cartografunk@gmail.com">cartografunk@gmail.com</a>
        <a href="/nosotros.html#contacto">Solicitar cotización ↗</a>
        <a href="https://www.instagram.com/cartografunk" target="_blank" rel="noopener noreferrer">Instagram ↗</a></div>
    </div>
    <div class="footer-bottom"><span>© Cartografunk · México</span><a href="/privacidad.html">Política de privacidad</a></div>
  </footer>`;
  for (const placeholder of ['<header data-site-header></header>', '<footer data-site-footer></footer>', 'id="contenido"']) {
    if (!html.includes(placeholder)) throw new Error(`${file} no tiene ${placeholder}`);
  }
  return html.replace('</head>',resources+'\n</head>')
    .replace('<header data-site-header></header>',header)
    .replace('<footer data-site-footer></footer>',footer);
}
