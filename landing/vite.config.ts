import { defineConfig } from "vite";
import { readFileSync } from "node:fs";
import { geoPath, geoMercator } from "d3-geo";
import tailwindcss from "@tailwindcss/vite";

// Una sola proyección para los límites, el punto de referencia y la etiqueta.
const mexico = JSON.parse(readFileSync(new URL("../data/estados-hero.geojson", import.meta.url), "utf8"));
const projection = geoMercator().fitExtent([[12,10],[788,500]], mexico);
const path = geoPath(projection).digits(1);
const states = mexico.features.map((f) => {
  const [x,y] = path.centroid(f).map(Math.round);
  return { id: f.properties.T00_CVEGEO, name: f.properties.NAME, x, y, d: path(f) };
});
if (states.length !== 32) throw new Error("Se esperaban las 32 entidades de México");

export default defineConfig({
  plugins: [tailwindcss(), {
    name: "cartografunk-mexico",
    generateBundle() {
      const paths = states.map(({id,d}) => `<path id="mx-${id}" d="${d}"/>`).join("");
      this.emitFile({ type: "asset", fileName: "app-assets/mexico_v1a.svg",
        source: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 510"><defs>${paths}</defs></svg>` });
    },
  }],
  define: { __REGIONS__: JSON.stringify(states.map(({id,name,x,y}) => ({id,name,x,y}))) },
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname.replace(/^\/(\w:)/, "$1") } },
  build: { rolldownOptions: { onwarn(warning, warn) { if (warning.code !== "MODULE_LEVEL_DIRECTIVE") warn(warning); } }, outDir: "dist", emptyOutDir: true, cssCodeSplit: false, assetsDir: "app-assets" },
});
