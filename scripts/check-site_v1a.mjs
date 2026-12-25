// Ejecutar con la carpeta dist servida desde el worktree. Las escrituras se aíslan siempre.
import { chromium } from 'playwright';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import path from 'node:path';

const baseURL = process.env.CF_PREVIEW || 'http://127.0.0.1:4191/';
const folder = 'out/qa_v1a';
await mkdir(folder,{ recursive:true });
const pages = ['index','cursos','servicios','proyectos','nosotros','dj','reporte-agua','daft-metro','marcas','actualidad','desaparecidos','privacidad','404','pago','agenda-individual','crm','horarios'];
const selected = process.argv.slice(2);
const widths = process.env.WIDTHS?.split(',').map(Number) || [390,1440,320,768,1024,1920];
const axe = await readFile(createRequire(import.meta.url).resolve('axe-core/axe.min.js'),'utf8');
const out = [];
const browser = await chromium.launch({headless:true});
const mocks = {
  'contacto-web':{status:'disponible',correo:'automatico',verificacion:'turnstile'},
  'enviar-reporte':{categorias:[]},
};
const origin = new URL(baseURL).origin;
const challenge = 'window.turnstile={render(el,o){o.callback("synthetic");return 1;},reset(){}};';
const cleanUrl = u => new URL(u).pathname;
const byName = new Map();
for (const page of pages) byName.set(page+'.html',await readFile('dist/'+page+'.html','utf8'));
const errors = new Set();
for (const [name, html] of byName) {
  for (const match of html.matchAll(/\b(?:href|src)=["']([^"']+)["']/g)) {
    const u = new URL(match[1],baseURL+name);
    if (u.origin!==origin) continue;
    const dest = u.pathname.slice(1)||'index.html';
    if (!existsSync(path.join('dist',dest))) errors.add(name+' → '+u.pathname);
    else if (u.hash && byName.has(dest) && !byName.get(dest).includes('id="'+decodeURIComponent(u.hash.slice(1))+'"')) errors.add(name+' → '+u.pathname+u.hash);
  }
  if (/YOUR_FORM_ID|formspree\.io|[Ll]orem ipsum|actualizar MXN reales/.test(html)) errors.add(name+' tiene texto pendiente');
}
const view = async (name,w) => {
  const h = w<=390 ? 844 : w===768 ? 1024 : w>1440 ? 1080 : 900;
  const item = {name,w,errors:[],issues:[]};
  const page = await browser.newPage({viewport:{width:w,height:h},isMobile:w<=768,hasTouch:w<=768,reducedMotion:'reduce',locale:'es-MX'});
  page.setDefaultTimeout(7000);
  page.on('pageerror',e=>item.errors.push(e.message.slice(0,125)));
  page.on('response',r=>{if (r.status()>=400 && r.url().startsWith(baseURL)) item.errors.push(r.status()+' '+cleanUrl(r.url()));});
  await page.route('**/*',r=>{
    const req=r.request(), u=new URL(req.url());
    if (u.host==='plausible.io') return r.fulfill({contentType:'text/javascript',body:''});
    if (u.hostname.endsWith('supabase.co')) return r.fulfill({json:mocks[u.pathname.split('/').pop()] || []});
    if (u.hostname==='challenges.cloudflare.com') return r.fulfill({contentType:'text/javascript',body:challenge});
    if (/\.mp3$|\.wav$/.test(u.pathname)||req.resourceType()==='media') return r.abort();
    if (req.method()!=='GET') return r.abort();
    if (u.origin!==origin && /\.(?:png|jpg|pbf|webp)$/.test(u.pathname)) return r.abort();
    return r.continue();
  });
  try {
    const response=await page.goto(baseURL+(name==='index'?'':name+'.html'),{waitUntil:'domcontentloaded',timeout:22000});
    if (!response.ok()) item.errors.push('HTTP '+response.status());
    await page.evaluate(()=>document.fonts.ready);
    await page.waitForTimeout(135);
    const layout=await page.evaluate(()=>{
      const width=document.documentElement.clientWidth;
      const info = e=>e.tagName+'#'+e.id+'.'+String(e.className).slice(0,43);
      const overflow=[...document.querySelectorAll('main *,footer *,header *')].filter(e=>{
        if (e instanceof SVGElement && e.ownerSVGElement) return false; // El viewBox interno recorta las curvas de las ilustraciones.
        if (e.closest('.leaflet-container,.ticker,.sr-only,.map-paper,.record-art,.cf-action,.table-wrap'))return false;
        const b=e.getBoundingClientRect();return b.width>1 && (b.right>width+1 || b.left< -1);
      }).map(info).slice(0,7);
      const ids=[...document.querySelectorAll('[id]')].map(e=>e.id).filter(Boolean);
      const headings=[...document.querySelectorAll('h1')].filter(e=>e.getBoundingClientRect().height>0);
      return {width,scroll:document.documentElement.scrollWidth,height:document.documentElement.scrollHeight,overflow,h1:headings.length,dupes:ids.filter((v,i)=>ids.indexOf(v)!==i)};
    });
    item.layout=layout;
    if (layout.scroll>layout.width+1) item.errors.push('Desbordamiento '+layout.scroll);
    if (layout.dupes.length) item.errors.push('IDs repetidos: '+layout.dupes);
    if (layout.h1!==1 && !['crm','agenda-individual','horarios','pago'].includes(name)) item.errors.push('Títulos visibles: '+layout.h1);
    if (await page.locator('.site-header').count()) {
      if(w<=850) {
        const btn=page.locator('.nav-toggle');
        await btn.click();
        if(!await page.locator('#siteMenu').isVisible()) item.errors.push('Menú inaccesible');
        await page.keyboard.press('Escape');
        if(await page.locator('#siteMenu').isVisible()) item.errors.push('Menú no cierra');
        await btn.evaluate(el=>el.blur());
      }
      if(await page.locator('#siteMenu a').count()!==6) item.errors.push('Navegación incompleta');
    }
    if ([390,1440].includes(w)) {
      await page.screenshot({path:folder+'/'+name+'-'+w+'_v1a.png',animations:'disabled'});
      if(name!=='crm' && !['agenda-individual','pago','horarios'].includes(name)){
        await page.addScriptTag({content:axe});
        const results = await page.evaluate(async()=>{
          const {violations}=await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']},resultTypes:['violations'],rules:{'frame-tested':{enabled:false}}});
          return violations.map(v=>({id:v.id,n:v.nodes.length,what:v.nodes.slice(0,4).map(n=>[n.target.join(' '),n.failureSummary?.slice(-190)])}));
        });
        item.issues=results;
      }
    }
  } catch (e) { item.errors.push(e.message.slice(0,179)); }
  finally {await page.close();out.push(item);}
};
try{
  const jobs=widths.flatMap(w=>pages.filter(n=>!selected.length||selected.includes(n)).map(n=>[n,w]));
  const worker=async()=>{while(jobs.length)await view(...jobs.shift());};
  await Promise.all(Array.from({length:4},worker));
} finally { await browser.close(); }
out.sort((a,b)=>a.name.localeCompare(b.name)||a.w-b.w);
const summary={errors:[...errors],out};
await writeFile(folder+'/auditoria_v1a.json',JSON.stringify(summary,null,2));
console.log('Vistas:',out.length,'Problemas:',out.filter(v=>v.errors.length||v.issues.length||v.layout?.overflow.length).length);
console.log('Enlaces y contenido:',summary.errors);
console.log(out.filter(v=>v.errors.length||v.issues.length||v.layout?.overflow.length).map(v=>[v.name,v.w,...v.errors,...v.issues.map(a=>a.id+' ×'+a.n),...v.layout?.overflow||[]].join(' ')).join('\n'));
if (errors.size||out.some(v=>v.errors.length||v.issues.length||v.layout?.overflow.length)) process.exitCode=1;
