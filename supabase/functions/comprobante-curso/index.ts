import { json, preflight, serviceConfig, serviceHeaders } from '../_shared/reporte-agua.ts'
import { MIME, validAmount, validReceipt } from './validation.ts'

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const COURSE = 'a77e51c2-441a-4bac-9a25-922aa99ab323'
const BUCKET = 'comprobantes-cursos'

async function rest<T>(route: string, method = 'GET', body?: BodyInit, contentType?: string, auth?: string): Promise<T> {
  const { url, key } = serviceConfig()
  const response = await fetch(`${url}${route}`, {
    method,
    headers: { ...serviceHeaders(key), ...(contentType ? { 'Content-Type': contentType } : {}),
      ...(auth ? { Authorization: auth } : {}) },
    body,
  })
  if (!response.ok) throw new Error(`Supabase HTTP ${response.status}`)
  const text = await response.text()
  return (text ? JSON.parse(text) : null) as T
}

type Enrollment = { id: string; cost: number; minimum: number; scholarship: boolean; received: number }

async function enrollment(token: string): Promise<Enrollment | null> {
  if (!ID.test(token)) return null
  const access = await rest<Array<{ inscripcion_id: string }>>(
    `/rest/v1/crm_enlaces_pago?select=inscripcion_id&token=eq.${token}&limit=1`)
  const id = access[0]?.inscripcion_id
  if (!id) return null
  const rows = await rest<Array<{ estatus: string; curso_id: string; respuestas: { solicita_beca?: boolean; aporte_mxn?: number }; beca_aprobada: boolean; monto_recibido_mxn: number }>>(
    `/rest/v1/inscripciones?select=estatus,curso_id,respuestas,beca_aprobada,monto_recibido_mxn&id=eq.${id}&limit=1`)
  if (rows[0]?.curso_id !== COURSE || !['interesado', 'contactado', 'inscrito', 'pagado'].includes(rows[0]?.estatus)) return null
  const scholarship = rows[0].respuestas?.solicita_beca === true
  const contribution = Number(rows[0].respuestas?.aporte_mxn)
  if (scholarship && (!rows[0].beca_aprobada || !Number.isInteger(contribution) || contribution < 1 || contribution >= 1500)) return null
  return { id, cost: scholarship ? contribution : 1500, minimum: scholarship ? contribution : 450,
    scholarship, received: Number(rows[0].monto_recibido_mxn) || 0 }
}

async function paymentStatus(id: string, cost: number, received: number) {
  const rows = await rest<Array<{ monto_mxn: number; estado: string }>>(
    `/rest/v1/crm_pagos?select=monto_mxn,estado&inscripcion_id=eq.${id}`)
  return { verificado_mxn: received, saldo_mxn: Math.max(0, cost - received),
    comprobantes_en_revision: rows.filter(row => row.estado === 'pendiente').length,
    comprobantes_totales: rows.length }
}

async function admin(request: Request): Promise<boolean> {
  const token = request.headers.get('authorization')
  const { url } = serviceConfig()
  if (!token?.startsWith('Bearer ')) return false
  const namedKeys = JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') ?? '{}') as Record<string, string>
  const publicKey = Deno.env.get('SUPABASE_ANON_KEY')
    ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY') ?? namedKeys.default
  if (!publicKey) return false
  const response = await fetch(`${url}/rest/v1/rpc/crm_resumen`, {
    method: 'POST',
    headers: { apikey: publicKey,
      Authorization: token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_curso_id: null, p_desde: null, p_hasta: null }),
  })
  return response.ok
}

async function notifyNewReceipt(paymentId: string, amount: number): Promise<void> {
  const key = Deno.env.get('RESEND_API_KEY')
  const from = Deno.env.get('CARTOFUNK_ALERT_FROM')
  if (!key || !from) {
    console.warn('Aviso por correo sin configurar para comprobante', paymentId)
    return
  }
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    signal: AbortSignal.timeout(8_000),
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json',
      'Idempotency-Key': `comprobante-curso/${paymentId}` },
    body: JSON.stringify({
      from,
      to: ['cartografunk@gmail.com'],
      subject: `Comprobante de $${amount} MXN por revisar · Cartografunk`,
      text: `Recibiste un comprobante de $${amount} MXN para el curso de agentes de IA.\n\nRevísalo en https://cartografunk.com/crm. No confirmes el pago hasta cotejar la transferencia.`,
    }),
  })
  if (!response.ok) throw new Error(`Aviso por correo HTTP ${response.status}`)
}

Deno.serve(async (request) => {
  const options = preflight(request, 'POST, OPTIONS')
  if (options) return options
  if (request.method !== 'POST') return json(request, { error: 'Método no permitido.' }, 405, 'POST, OPTIONS')
  try {
    const type = request.headers.get('content-type') ?? ''
    if (type.startsWith('application/json')) {
      const body = await request.json()
      if (body.action === 'preview') {
        if (!await admin(request) || !ID.test(body.pago_id ?? ''))
          return json(request, { error: 'Acceso no autorizado.' }, 403)
        const rows = await rest<Array<{ comprobante_path: string }>>(
          `/rest/v1/crm_pagos?select=comprobante_path&id=eq.${body.pago_id}&limit=1`)
        if (!rows[0]) return json(request, { error: 'Comprobante no encontrado.' }, 404)
        const { url, key } = serviceConfig()
        const signed = await fetch(`${url}/storage/v1/object/sign/${BUCKET}/${rows[0].comprobante_path}`, {
          method: 'POST', headers: { ...serviceHeaders(key), 'Content-Type': 'application/json' },
          body: JSON.stringify({ expiresIn: 120 }),
        })
        if (!signed.ok) throw new Error(`Firma HTTP ${signed.status}`)
        const data = await signed.json() as { signedURL: string }
        const signedUrl = new URL(data.signedURL.startsWith('/object/')
          ? `/storage/v1${data.signedURL}` : data.signedURL, url)
        if (signedUrl.origin !== new URL(url).origin) throw new Error('URL firmada inesperada')
        return json(request, { url: signedUrl.toString() })
      }
      if (body.action === 'status') {
        const entry = await enrollment(body.token ?? '')
        if (!entry) return json(request, { error: 'Enlace no disponible.' }, 404)
        const account = Deno.env.get('CARTOFUNK_TRANSFER_ACCOUNT')
        if (!account || !/^\d{18}$/.test(account)) throw new Error('Cuenta de transferencia no configurada')
        return json(request, { cuenta_transferencia: account, costo_mxn: entry.cost,
          anticipo_sugerido_mxn: entry.minimum, beca_aprobada: entry.scholarship,
          ...(await paymentStatus(entry.id, entry.cost, entry.received)) })
      }
      return json(request, { error: 'Acción inválida.' }, 400)
    }
    if (!type.startsWith('multipart/form-data')) return json(request, { error: 'Formato inválido.' }, 415)
    if (Number(request.headers.get('content-length') || 0) > 6 * 1024 * 1024)
      return json(request, { error: 'El archivo supera el límite de 5 MB.' }, 413)
    const form = await request.formData()
    const entry = await enrollment(String(form.get('token') ?? ''))
    if (!entry) return json(request, { error: 'Enlace no disponible.' }, 404)
    const amount = Number(form.get('monto_mxn'))
    const file = form.get('comprobante')
    if (!(file instanceof File) || !validAmount(amount, entry.cost) || !await validReceipt(file))
      return json(request, { error: 'Monto o archivo inválido. Usa JPG, PNG o PDF de hasta 5 MB.' }, 400)
    const current = await paymentStatus(entry.id, entry.cost, entry.received)
    if (current.comprobantes_en_revision >= 3 || current.comprobantes_totales >= 10 || !validAmount(amount, current.saldo_mxn))
      return json(request, { error: 'Ya hay comprobantes en revisión o el monto excede el saldo.' }, 400)
    const { url, key } = serviceConfig()
    const path = `${entry.id}/${crypto.randomUUID()}.${MIME[file.type]}`
    const uploaded = await fetch(`${url}/storage/v1/object/${BUCKET}/${path}`, {
      method: 'POST', headers: { ...serviceHeaders(key), 'Content-Type': file.type,
        'x-upsert': 'false' }, body: file,
    })
    if (!uploaded.ok) throw new Error(`Carga HTTP ${uploaded.status}`)
    const paymentId = crypto.randomUUID()
    try {
      await rest('/rest/v1/crm_pagos', 'POST', JSON.stringify({
        id: paymentId, inscripcion_id: entry.id, monto_mxn: amount, comprobante_path: path,
      }), 'application/json')
    } catch (error) {
      await fetch(`${url}/storage/v1/object/${BUCKET}/${path}`, {
        method: 'DELETE', headers: serviceHeaders(key),
      }).catch(() => {})
      throw error
    }
    try { await notifyNewReceipt(paymentId, amount) }
    catch (error) { console.error('No se pudo avisar del comprobante', error) }
    return json(request, { recibido: true,
      mensaje: 'Recibí tu comprobante. Te confirmaré el lugar cuando registre la transferencia.' })
  } catch (error) {
    console.error('Error en comprobante-curso', error)
    return json(request, { error: 'No pudimos completar la solicitud. Intenta más tarde.' }, 503)
  }
})
