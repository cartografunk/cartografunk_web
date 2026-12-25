import { useEffect, useState } from "react";
import BlurText from "./components/BlurText";
import Particles from "./components/Particles";
import { BentoGrid } from "./components/ui/bento-grid";
import { Marquee } from "./components/ui/marquee";
import { ShimmerButton } from "./components/ui/shimmer-button";

type Region = { id: string; name: string; x: number; y: number };
declare const __REGIONS__: Region[];
const states = __REGIONS__;
const initial = states.find(state => state.name === "Querétaro") ?? states[0];
const tools = ["QGIS", "Python", "PostGIS", "Sentinel-2", "GeoPandas", "DJI Mavic 3M", "Leaflet", "GDAL"];
const offers = [
  {id:"territorio", name:"Territorio, GIS y drones", link:"/servicios.html#territorio", cta:"Ver soluciones", text:"Levantamientos topográficos y mapas de uso de suelo para planear una obra o estudiar un predio."},
  {id:"ambiente", name:"Monitoreo ambiental", link:"/servicios.html#ambiente", cta:"Ver monitoreo", text:"Seguimos el cambio en cultivos y cuerpos de agua con imágenes satelitales y vuelos de verificación."},
  {id:"datos", name:"Datos, IA y automatización", link:"/servicios.html#datos", cta:"Explorar aplicaciones", text:"Organizamos bases de datos y automatizamos el análisis que tu equipo repite cada semana."},
  {id:"cursos", name:"Cursos y talleres", link:"/cursos.html", cta:"Ver cursos", text:"Aprende a componer mapas o a usar agentes de IA en tu investigación."},
  {id:"dj", name:"DJ y eventos", link:"/dj.html", cta:"Cotizar evento", text:"Consulta disponibilidad para tu evento con la fecha, la ciudad y la duración."}
];

function MexicoMap() {
  const [selected, setSelected] = useState(initial);
  const [hover, setHover] = useState<Region | null>(null);
  const active = hover ?? selected;
  return <figure className="map-figure" aria-label="Mapa interactivo de México">
    <div className="map-paper">
      <svg id="hero-map" viewBox="0 0 800 510" aria-hidden="true" onPointerLeave={()=>setHover(null)}>
        <defs>
          <pattern id="mesh" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(36)">
            <path stroke="currentColor" strokeWidth="1.5" d="M0 0v5" />
          </pattern>
        </defs>
        {states.map((s,i)=><use key={s.id} href={"/app-assets/mexico_v1a.svg#mx-"+s.id}
          className={"estado tint-"+(i%5)+(s.id===active.id?" selected":"")} data-state={s.name}
          onPointerEnter={e=>{if(e.pointerType==="mouse")setHover(s)}} onClick={()=>setSelected(s)} />)}
        <g className="map-annotation" pointerEvents="none">
          <use href={"/app-assets/mexico_v1a.svg#mx-"+active.id} fill="url(#mesh)" />
          <path d={`M${active.x},${active.y} L652,71 H766`} stroke="currentColor" strokeWidth="1.1" strokeDasharray="4 4" fill="none"/>
          <circle cx={active.x} cy={active.y} r="16" className="locator-halo" />
          <circle cx={active.x} cy={active.y} r="7.5" fill="currentColor" stroke="#fff" strokeWidth="3" />
          <text x="768" y="58" textAnchor="end">{active.name}</text>
        </g>
      </svg>
      <svg className="north" viewBox="0 0 26 52" aria-hidden="true"><text x="13" y="12" textAnchor="middle">N</text><path d="M13 19 24 48 13 40 2 48Z" fill="none" stroke="currentColor"/><path d="M13 19V40L2 48Z" fill="currentColor"/></svg>
    </div>
    <figcaption><label htmlFor="map-state">Explora México</label>
      <select id="map-state" value={selected.id} onChange={event=>setSelected(states.find(s=>s.id===event.target.value) ?? initial)}>
        {states.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
    </figcaption>
  </figure>;
}

function ServiceArt({id}:{id:string}) {
  if (id==="ambiente") return <div className="offer-art" aria-hidden="true"><img loading="lazy" alt="" src="/assets/img/lirio/map-rendvi-20260508-mavic.png" /></div>;
  return <svg aria-hidden="true" viewBox="0 0 400 152" preserveAspectRatio="xMidYMid slice" className="offer-art" stroke="currentColor" fill="none">
    {id==="territorio" && <g transform="rotate(-17 190 76)">{Array.from({length:23},(_,i)=>
      <path key={i} d={`M-30 ${i*10-32} C90 ${i*5+63} 125 ${i*14-70} 215 ${i*8-10} S340 ${i*4+30} 440 ${i*14-80}`} />)}<circle cx="207" cy="69" r="13"/><circle cx="207" cy="69" r="4" fill="currentColor"/></g>}
    {id==="datos" && <g>{Array.from({length:25},(_,i)=><g key={i} transform={`translate(${i*18-4},0)`}>
      <path d="M0 20V132" opacity=".22" /><circle cy={75+31*Math.cos(i*.35)+10*Math.sin(i*.6)} r="4" fill="currentColor" />
      <circle cy={83+24*Math.sin(i*.45)} r="3.5" /></g>)}</g>}
    {id==="cursos" && <g transform="translate(201 77)">{[0,1,2,3,4,5].map(i=>
      <path key={i} d={`M0 ${i*11-72}l92 43 -92 43 -92-43Z`} strokeWidth="1.2"/>)}</g>}
    {id==="dj" && <g>{Array.from({length:18},(_,i)=><circle key={i} cx="200" cy="92" r={34+i*5} strokeWidth={i%4===0?2:1} />)}<circle cx="200" cy="92" r="7" fill="currentColor"/></g>}
  </svg>;
}

function App() {
  const [paused,setPaused]=useState(false);
  const [still,setStill]=useState(true);
  useEffect(()=>{
    const media=matchMedia("(prefers-reduced-motion: reduce)");
    const sync=()=>setStill(media.matches);
    sync(); media.addEventListener("change",sync);
    return ()=>media.removeEventListener("change",sync);
  },[]);
  return <main id="contenido">
    <section className="home-hero wrap" id="inicio" aria-labelledby="hero-title">
      <div className="hero-copy">
        <p className="eyebrow">Estudio de inteligencia espacial · México</p>
        <h1 id="hero-title">
          <BlurText text="Mapas para" trigger="load" animateBy="words" stepDuration={0.18} delay={55} distance={6} blur={2} />
          decidir <em>dónde actuar.</em>
        </h1>
        <p className="lead">Combinamos drones, imágenes satelitales y análisis de datos para planear obras, monitorear cultivos y entender cómo cambia el territorio.</p>
        <div className="cta-row">
          <ShimmerButton href="/nosotros.html#contacto" shimmerColor="#e7d6ef" shimmerDuration="6s" background="var(--violet)" borderRadius="9px" className="cf-action">Solicitar cotización <span aria-hidden="true">↗</span></ShimmerButton>
          <a className="cf-link" href="#servicios">Ver servicios <span aria-hidden="true">↓</span></a>
        </div>
      </div>
      <div className="hero-atlas">
        {!still && !paused && <div className="hero-particles" aria-hidden="true"><Particles particleColors={["#715479","#907983"]} particleCount={32} speed={0.028} moveParticlesOnHover={false} lightMode particleBaseSize={65} pixelRatio={1} cameraDistance={22} /></div>}
        <MexicoMap />
      </div>
    </section>

    <section className="wrap home-services" id="servicios" aria-labelledby="services-title">
      <div className="home-heading"><h2 id="services-title">Nuestros servicios</h2><a href="/proyectos.html" className="cf-link">Ver proyectos <span aria-hidden="true">↗</span></a></div>
      <BentoGrid className="service-grid">
        {offers.map(o=><a className={"service-tile tile-"+o.id} key={o.id} href={o.link}>
          <ServiceArt id={o.id} />
          <div><h3>{o.name}</h3><p>{o.text}</p></div>
          <span className="tile-cta">{o.cta} <span aria-hidden="true">↗</span></span>
        </a>)}
      </BentoGrid>
    </section>

    <section className="ticker" aria-label="Herramientas que usamos">
      <div className="wrap ticker-inner">
        <h2>Herramientas</h2>
        <Marquee pauseOnHover className={"ticker-track"+(paused?" paused":"")} repeat={3}>
          {tools.map(tool=><span className="ticker-item" key={tool}>{tool}</span>)}
        </Marquee>
        <button type="button" onClick={()=>setPaused(p=>!p)} aria-label={paused?"Reanudar movimiento":"Pausar movimiento"}>{paused?"▶":"Ⅱ"}</button>
      </div>
    </section>

    <section className="home-case wrap" aria-labelledby="case-title">
      <div className="case-media"><img src="/assets/img/lirio/mapa-aoi.png" loading="lazy" alt="Área de estudio delimitada en el bordo Benito Juárez" /></div>
      <div>
        <p className="eyebrow">Proyecto destacado · Monitoreo ambiental</p>
        <h2 id="case-title">El lirio acuático en el bordo Benito Juárez</h2>
        <p>¿Cuánta superficie ocupa el lirio? Comparamos imágenes de Sentinel-2 de febrero a mayo de 2026 con un vuelo de dron en un área de 10.71 hectáreas.</p>
        <a className="cf-link" href="/proyectos.html#lirio-case">Comparar mapas por fecha <span aria-hidden="true">↗</span></a>
      </div>
    </section>
    <section className="wrap cf-closing" id="contacto" aria-labelledby="closing-title">
      <h2 id="closing-title">Cuéntanos qué necesitas estudiar.</h2>
      <div><p>Con la ubicación, tu pregunta y el plazo podemos definir los entregables y preparar una cotización.</p><a className="btn btn-light" href="/nosotros.html#contacto">Hablar del proyecto <span aria-hidden="true">↗</span></a></div>
    </section>
  </main>;
}
export default App;
