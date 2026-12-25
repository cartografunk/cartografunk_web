// Contacto público. El cliente nunca decide destinatario, remitente ni cabeceras.
// Acepta una clave de envío o la asignación de una sola variable.
// Los avisos de diagnóstico nunca deben incluir el valor, ni siquiera parcialmente.
export function claveCorreo(raw:string) {
  const unquote = (s:string) => s.trim().replace(/^(["'`])([\s\S]*)\1$/,'$2').trim()
  let value = unquote(raw)
  if (value.startsWith('{')) {
    try {
      const obj = JSON.parse(value)
      const key = obj?.CONTACTO_RESEND_API_KEY ?? obj?.RESEND_API_KEY ?? obj?.token
      if (typeof key === 'string') value = key
    } catch { /* Un objeto incompleto no es una clave. */ }
  }
  value = unquote(value.replace(/^(?:export\s+|\$env:)?(?:CONTACTO_)?RESEND_API_KEY\s*=\s*/i,''))
  value = unquote(value.replace(/^Bearer\s+/i,''))
  if (!value) return {key:'', reason:'ausente'}
  if (/[*•…]|\.\.\./.test(value)) return {key:'', reason:'oculta'}
  if (/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)) return {key:'', reason:'identificador'}
  if (!value.startsWith('re_')) return {key:'', reason:'sin prefijo'}
  if (/\s/.test(value)) return {key:'', reason:'separadores'}
  if (!/^re_[A-Za-z0-9_-]{16,}$/.test(value)) return {key:'', reason:'incompleta o caracteres inesperados'}
  return {key:value, reason:''}
}

const motivos = new Map([
  ['territorio', 'Territorio, GIS y drones'], ['ambiente', 'Monitoreo y consultoría ambiental'],
  ['datos', 'Datos, IA y automatización'], ['curso', 'Cursos y capacitación'],
  ['dj', 'Booking DJ'], ['otro', 'Otra consulta'],
])
const origenes = new Set([
  'https://cartografunk.com', 'https://www.cartografunk.com',
  'http://127.0.0.1:4191', 'http://localhost:4191',
])
const campos = ['id','nombre','email','servicio','mensaje','sitio','turnstile_token']
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i
const emailValido = /^[^\s@<>,;:"\\()[\]]+@[a-z0-9.-]+\.[a-z]{2,63}$/i
const destino = 'cartografunk@gmail.com'
const maxBytes = 16000

export type Config = {
  url: string; publicKeys: string[]; serviceKey: string; salt: string
  turnstile: string; resend: string
}
type Mensaje = { nombre:string; email:string; servicio:string; mensaje:string }

export function correo(m: Mensaje) {
  const titulo = motivos.get(m.servicio)
  const prueba = m.email === 'prueba@example.com' && m.nombre.startsWith('Prueba')
  return {
    from: 'Cartografunk <contacto@mail.cartografunk.com>', to: [destino], reply_to: m.email,
    subject: (prueba ? '[Prueba] ' : '') + 'Contacto web · ' + titulo,
    text: [
      'Consulta desde Cartografunk', '', 'Nombre: ' + m.nombre, 'Correo: ' + m.email,
      'Servicio: ' + titulo, '', m.mensaje,
    ].join('\n'),
  }
}

async function leer(req: Request): Promise<Record<string,string> | null> {
  if (!req.body || Number(req.headers.get('content-length')) > maxBytes) return null
  const reader = req.body.getReader()
  const bytes = new Uint8Array(maxBytes)
  let size = 0
  try {
    for (;;) {
      const {value,done} = await reader.read()
      if (done) break
      if (size+value.byteLength > maxBytes) { await reader.cancel(); return null }
      bytes.set(value,size)
      size += value.byteLength
    }
    const data = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,size)))
    if (!data || Array.isArray(data) || Object.keys(data).length !== campos.length ||
        !campos.every(k => Object.hasOwn(data,k) && typeof data[k] === 'string')) return null
    return Object.fromEntries(campos.map(k => [k,data[k].trim()]))
  } catch { return null } finally { reader.releaseLock() }
}

export async function atender(req: Request, config: Config, send: typeof fetch = fetch): Promise<Response> {
  const origin = req.headers.get('origin') ?? ''
  const headers = {
    'Access-Control-Allow-Origin': origenes.has(origin) ? origin : 'https://cartografunk.com',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'apikey, content-type',
    'Cache-Control': 'no-store', 'Vary': 'Origin', 'Content-Type': 'application/json',
  }
  const answer = (status:string, code=200) => new Response(JSON.stringify({status}), {status:code, headers})
  if (!origenes.has(origin)) return answer('denegado',403)
  if (req.method === 'OPTIONS') return new Response(null,{status:204,headers})
  if (!['GET','POST'].includes(req.method)) return answer('metodo',405)
  const key = req.headers.get('apikey')
  if (!key || !config.publicKeys.includes(key)) return answer('denegado',403)
  if (!config.serviceKey || !config.url || !config.salt || !config.turnstile) return answer('no_disponible',503)
  if (req.method === 'GET') {
    return new Response(JSON.stringify({
      status:'disponible', verificacion:'turnstile',
      correo:config.resend ? 'automatico' : 'bandeja',
    }), {headers})
  }
  if (req.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json') return answer('tipo',415)
  const body = await leer(req)
  if (!body) return answer('datos',400)
  const {id,nombre,email,servicio,mensaje,sitio,turnstile_token:token} = body
  if (!uuid.test(id) || sitio || !motivos.has(servicio) ||
      !nombre || nombre.length>100 || email.length>254 || !emailValido.test(email) ||
      mensaje.length<10 || mensaje.length>2000 || token.length>2048 ||
      /[\u0000-\u001f\u007f]/.test(nombre+email) || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(mensaje)) {
    return answer('datos',400)
  }

  const ip = (req.headers.get('cf-connecting-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0]
    ?? req.headers.get('x-real-ip'))?.trim().toLowerCase()
  if (!ip || !/^[0-9a-f:.]{3,45}$/.test(ip)) return answer('no_disponible',503)
  {
    if (!token) return answer('verificacion',403)
    try {
      const check = await send('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method:'POST', body:new URLSearchParams({secret:config.turnstile,response:token,remoteip:ip}),
        signal:AbortSignal.timeout(4500),
      })
      const data = await check.json()
      if (!check.ok || data?.success !== true || data.action !== 'contacto_web' ||
          data.hostname !== new URL(origin).hostname) return answer('verificacion',403)
    } catch { return answer('verificacion',503) }
  }
  const bytes = new TextEncoder().encode('contacto-web:' + config.salt + ':' + ip)
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))
  const hash = Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('')

  const rpc = async (name:string, params:Record<string,string>) => {
    const result = await send(config.url+'/rest/v1/rpc/'+name, {
      method:'POST', signal:AbortSignal.timeout(4500),
      headers:{apikey:config.serviceKey, Authorization:'Bearer '+config.serviceKey,'Content-Type':'application/json'},
      body:JSON.stringify(params),
    })
    if (!result.ok) throw new Error('RPC no disponible')
    return result
  }

  try {
    const result = await rpc('contacto_web_guardar', {
      p_id:id,p_ip_hash:hash,p_nombre:nombre,p_email:email,p_servicio:servicio,p_mensaje:mensaje,
    })
    const saved = await result.json()
    if (saved==='limite') return answer('limite',429)
    if (saved==='conflicto') return answer('conflicto',409)
    if (saved==='registrado' || saved==='aceptado') return answer(saved)
    if (saved!=='nuevo') return answer('no_disponible',503)
  } catch { return answer('no_disponible',503) }

  if (!config.resend) return answer('registrado',201)
  try {
    const sent = await send('https://api.resend.com/emails', {
      method:'POST', signal:AbortSignal.timeout(6000),
      headers:{Authorization:'Bearer '+config.resend,'Content-Type':'application/json','Idempotency-Key':'contacto-web/'+id},
      body:JSON.stringify(correo({nombre,email,servicio,mensaje})),
    })
    if (!sent.ok) {
      const error = await sent.json().catch(() => ({}))
      const code = /^[a-z_]{2,50}$/.test(error?.name) ? error.name : 'error'
      console.warn('contacto-web: correo HTTP ' + sent.status + ' ' + code)
      return answer('registrado',201)
    }
    if (!(await sent.json())?.id) return answer('registrado',201)
    await rpc('contacto_web_correo_aceptado',{p_id:id})
    return answer('aceptado',201)
  } catch (error) {
    console.warn('contacto-web: no se confirmó el correo', error instanceof Error ? error.name : 'Error')
    return answer('registrado',201)
  }
}
