// Ilustraciones geométricas del estudio, sin etiquetas de medición ni datos simulados.
const sequence = (n, fn) => Array.from({length:n},(_,i)=>fn(i)).join("");
const point = (x,y) => x.toFixed(1)+","+y.toFixed(1);
const svg = inner => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 510 360" fill="none" stroke-linejoin="round" stroke-linecap="round" stroke="#775d7b">'+inner+'</svg>';

function superficie(u,v) {
  const z = 150*Math.exp(-((u-.62)**2*17+(v-.4)**2*13))+
      66*Math.exp(-((u-.24)**2*30+(v-.24)**2*35))+
      38*Math.exp(-((u-.18)**2*15+(v-.78)**2*55));
  return [255+(u-v)*228,105+(u+v)*112-z];
}
const linea = (f, n=40) => 'M'+sequence(n+1,i=>(i?'L':'')+point(...f(i/n)));

export function terreno() {
  const top = sequence(27,i=>'<path fill="'+(i>18?'#f0e7ed':'#ebe1ed')+'" d="'+linea(t=>superficie(t,i/26))+'L'+point(...superficie(1,1))+'L'+point(...superficie(0,1))+'Z"/>');
  const mesh = sequence(25,i=>'<path stroke-width=".9" opacity=".78" d="'+linea(t=>superficie(i/24,t))+'"/>');
  const center=superficie(.62,.4);
  return svg('<path fill="#e6ded5" stroke="#a89094" d="M27,217v13l228,112 228,-112v-13L255,329Z"/>'+top+mesh+
    '<path d="M'+point(...center)+'V20H462" stroke-dasharray="4 5"/><circle cx="'+center[0]+'" cy="'+center[1]+'" r="6" fill="#64436f" stroke="#fff" stroke-width="2"/><path d="M456,14l12,12m0,-12-12,12"/>');
}

export function cartografia() {
  const sheet='M42,95 178,52 326,96 462,54 462,256 326,298 178,254 42,297Z';
  const contours = sequence(30,i=>{
    const path = linea(t=>{
      const a=t*2*Math.PI, r=(12+i*10)*(1+.12*Math.sin(a*3+.4)+.06*Math.cos(a*5+i*.08));
      return [259+r*Math.cos(a)*1.12,168+r*Math.sin(a)*.75];
    },72);
    return '<path stroke-width="'+(i%5?'1':'1.8')+'" opacity="'+(i%5?'.52':'.92')+'" d="'+path+'Z"/>';
  });
  return svg('<defs><clipPath id="fold"><path d="'+sheet+'"/></clipPath></defs>'+
    '<path d="'+sheet+'" transform="translate(7 12)" fill="#e5ded9" stroke="none"/>'+
    '<path d="'+sheet+'" fill="#fcfaf5"/><g clip-path="url(#fold)"><path d="M178,52L326,96V298L178,254Z" fill="#eae1eb"/>'+
    contours+'<path d="M42,220C95,174 114,264 188,186S256,287 337,170 410,135 477,92" stroke="#fff" stroke-width="8"/>'+
    '<path d="M42,220C95,174 114,264 188,186S256,287 337,170 410,135 477,92" stroke="#64436f" stroke-width="3.8" stroke-dasharray="6 7"/>'+
    '<circle cx="337" cy="170" r="8" fill="#64436f" stroke="#fcfaf5" stroke-width="3"/></g>'+
    '<path d="M178,52V254M326,96V298" stroke-dasharray="4 4"/><path d="'+sheet+'"/>'+
    '<path d="M43,45h30M58,30v30M439,307h30M454,292v30" opacity=".72"/>');
}
