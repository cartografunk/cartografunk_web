import { atender, claveCorreo } from './handler_v1a.ts'

const env = (name: string) => Deno.env.get(name)?.trim() ?? ''
const keys = JSON.parse(env('SUPABASE_PUBLISHABLE_KEYS') || '{}')
const mail = claveCorreo(env('CONTACTO_RESEND_API_KEY') || env('RESEND_API_KEY'))
if (mail.reason) console.warn('contacto-web: credencial de envío, ' + mail.reason)
const config = {
  url: env('SUPABASE_URL'),
  publicKeys: Object.values(keys).filter((v): v is string => typeof v === 'string' && v.startsWith('sb_publishable_')),
  serviceKey: env('SUPABASE_SERVICE_ROLE_KEY'),
  salt: env('RATE_LIMIT_SALT') || env('SUPABASE_SERVICE_ROLE_KEY'),
  turnstile: env('TURNSTILE_SECRET_KEY'),
  resend: mail.key,
}
Deno.serve((req: Request) => atender(req, config))
