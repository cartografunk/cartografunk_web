import { json, rpc } from '../_shared/reporte-agua.ts'

type Notice = {
  id: string
  tipo: string
  detalle: string
  nombre: string
  curso: string
  created_at: string
  destinatario_email: string | null
  asunto: string | null
  cuerpo: string | null
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

Deno.serve(async (request: Request) => {
  if (request.method !== 'POST') return json(request, { error: 'Método inválido' }, 405)
  const token = request.headers.get('x-crm-notify-token')
  if (!token || !UUID.test(token)) return json(request, { error: 'Acceso denegado' }, 403)
  const body = await request.json().catch(() => ({})) as { id?: string }
  if (!body.id || !UUID.test(body.id)) return json(request, { error: 'Aviso inválido' }, 400)

  const key = Deno.env.get('RESEND_API_KEY')
  const from = Deno.env.get('CARTOFUNK_ALERT_FROM')
  if (!key || !from) {
    console.warn('Avisos CRM pendientes: falta configurar Resend')
    return json(request, { error: 'Correo sin configurar' }, 503)
  }

  let notice: Notice | null
  try {
    notice = await rpc<Notice | null>('crm_tomar_aviso', { p_id: body.id, p_token: token })
  } catch (error) {
    console.error('No se pudo tomar el aviso', error)
    return json(request, { error: 'Acceso denegado' }, 403)
  }
  if (!notice) return json(request, { status: 'ya enviado o en proceso' })

  const message = notice.cuerpo ?? `${notice.tipo}\n\nPersona: ${notice.nombre}\nCurso: ${notice.curso}\n${notice.detalle}\n\nAbre el CRM: https://cartografunk.com/crm`
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      signal: AbortSignal.timeout(10_000),
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json',
        'Idempotency-Key': `crm-aviso/${notice.id}` },
      body: JSON.stringify({
        from, to: [notice.destinatario_email ?? 'cartografunk@gmail.com'],
        subject: notice.asunto ?? `${notice.tipo} · Cartografunk`, text: message,
      }),
    })
    if (!response.ok) throw new Error(`Resend HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`)
    await rpc('crm_cerrar_aviso', { p_id: notice.id, p_error: null })
    return json(request, { status: 'enviado' })
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'Error desconocido'
    console.error('No se pudo enviar aviso CRM', reason)
    await rpc('crm_cerrar_aviso', { p_id: notice.id, p_error: reason }).catch(() => {})
    return json(request, { error: 'No se pudo enviar el aviso' }, 502)
  }
})
