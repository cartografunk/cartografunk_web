-- Bandeja privada de comprobantes nuevos para el panel de cursos.
create or replace function public.crm_pagos_pendientes()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare v_resultado jsonb;
begin
  perform private.crm_exigir_admin();
  select coalesce(jsonb_agg(to_jsonb(fila) order by fila.recibido_at desc), '[]'::jsonb)
  into v_resultado
  from (
    select p.id as pago_id, p.monto_mxn, p.recibido_at,
      i.id, i.created_at, i.estatus, i.ultimo_contacto, i.proximo_contacto_at,
      i.respuestas, i.curso_id, c.nombre as curso,
      u.nombre, u.email, u.whatsapp, u.instagram
    from public.crm_pagos p
    join public.inscripciones i on i.id = p.inscripcion_id
    join public.cursos c on c.id = i.curso_id
    join public.usuarios u on u.id = i.usuario_id
    where p.estado = 'pendiente'
    order by p.recibido_at desc
    limit 100
  ) fila;
  return v_resultado;
end;
$function$;

revoke all on function public.crm_pagos_pendientes() from public, anon;
grant execute on function public.crm_pagos_pendientes() to authenticated;
