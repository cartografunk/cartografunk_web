import { build } from "vite";
import { readFile, writeFile, mkdir, copyFile } from "node:fs/promises";
process.env.NODE_ENV = "production";
const { renderToString } = await import("react-dom/server");
const { createElement } = await import("react");

// La portada queda disponible para buscadores y navegadores sin JavaScript.
await build();
await build({ build: { ssr: "src/site.tsx", outDir: "dist/server", copyPublicDir: false } });
const { default: App } = await import("./dist/server/site.js");
const html = await readFile("dist/index.html", "utf8");
const landing = renderToString(createElement(App));
await writeFile("dist/index.html", html.replace('<div id="root"></div>', () => '<div id="root">'+landing+'</div>'));
await mkdir("dist/fonts", { recursive: true });
for (const [scope, name, style] of [
  ["@fontsource-variable", "manrope", "wght-normal"],
  ["@fontsource-variable", "source-sans-3", "wght-normal"],
  ["@fontsource", "fraunces", "400-italic"],
]) {
  const root = "node_modules/"+scope+"/"+name;
  const file = name+"-latin-"+style+".woff2";
  await copyFile(root+"/files/"+file, "dist/fonts/"+file);
  await copyFile(root+"/LICENSE", "dist/fonts/"+name+"-LICENSE.txt");
}
