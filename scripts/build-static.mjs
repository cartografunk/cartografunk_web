import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { cartografia, terreno } from "./figuras_v1a.mjs";
import { withSiteShell } from "./site-shell_v1a.mjs";
import { promisify } from "node:util";
import { execFile } from "node:child_process";

const execFileAsync = promisify(execFile);

const root = process.cwd();
const dist = path.join(root, "dist");

const rootFiles = [
  "404.html",
  "_redirects",
  "desaparecidos.html",
  "google5b9223c756063cb5.html",
  "index.html",
  "actualidad.html",
  "daft-metro.html",
  "dj.html",
  "cursos.html",
  "crm.html",
  "horarios.html",
  "agenda-individual.html",
  "pago.html",
  "servicios.html",
  "proyectos.html",
  "nosotros.html",
  "marcas.html",
  "privacidad.html",
  "reporte-agua.html",
  "robots.txt",
  "sitemap.xml",
];

const directories = [
  "assets",
  "cartography",
  "samples",
  "templates",
];

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });

for (const file of rootFiles) {
  if (existsSync(path.join(root, file))) {
    await cp(path.join(root, file), path.join(dist, file));
  }
}

for (const dir of directories) {
  if (existsSync(path.join(root, dir))) {
    await cp(path.join(root, dir), path.join(dist, dir), {
      recursive:true,
      filter: source => path.basename(source) !== "private" && !path.basename(source).startsWith(".")
    });
  }
}

await mkdir(path.join(dist, "assets", "img"), { recursive:true });
await writeFile(path.join(dist, "assets", "img", "cartografia_v1a.svg"), cartografia());
await writeFile(path.join(dist, "assets", "img", "terreno_v1a.svg"), terreno());

const landingDir = path.join(root, "landing");
if (existsSync(path.join(landingDir, "vite.config.ts"))) {
  const opts = { cwd: landingDir, windowsHide: true };
  if (!existsSync(path.join(landingDir,"node_modules","@fontsource-variable","manrope"))) {
    if (!process.env.npm_execpath) throw new Error("Ejecuta npm ci --prefix landing antes de compilar.");
    await execFileAsync(process.execPath,[process.env.npm_execpath, "ci", "--no-audit", "--no-fund"],opts);
  }
  await execFileAsync(process.execPath, ["build_v1a.mjs"], opts);
  await cp(path.join(landingDir, "dist", "fonts"), path.join(dist, "assets", "fonts"), { recursive: true });
  await cp(path.join(landingDir, "dist", "index.html"), path.join(dist, "index.html"));
  await cp(path.join(landingDir, "dist", "app-assets"), path.join(dist, "app-assets"), { recursive: true });
}

for (const file of rootFiles.filter(name => name.endsWith(".html"))) {
  const target = path.join(dist, file);
  if (!existsSync(target)) throw new Error("Falta el archivo "+file);
  const html = await readFile(target, "utf8");
  if (html.includes("data-site-header")) await writeFile(target, withSiteShell(html,file));
}

const browserMapsKey = process.env.GOOGLE_MAPS_BROWSER_KEY?.trim();
if (browserMapsKey) {
  const waterConfigPath = path.join(dist, "assets/js/reporte-agua-config.js");
  const waterConfig = await readFile(waterConfigPath, "utf8");
  const keyAssignment = "window.CARTOGRAFUNK_GOOGLE_MAPS_BROWSER_KEY = '';";
  if (!waterConfig.includes(keyAssignment)) {
    throw new Error("No se encontró la configuración de Google Maps en reporte-agua-config.js.");
  }
  await writeFile(
    waterConfigPath,
    waterConfig.replace(keyAssignment, `window.CARTOGRAFUNK_GOOGLE_MAPS_BROWSER_KEY = ${JSON.stringify(browserMapsKey)};`),
  );
}

await mkdir(path.join(dist, "data"), { recursive: true });
await cp(path.join(root, "data", "estados-hero.geojson"), path.join(dist, "data", "estados-hero.geojson"));
await cp(path.join(root, "data", "division_estatal.geojson"), path.join(dist, "data", "division_estatal.geojson"));

console.log("Built static site into dist/");
