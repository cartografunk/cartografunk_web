-- El monto recibido es el dato operativo. Los archivos son respaldo y no suman dinero.
alter table public.inscripciones
  add column if not exists monto_recibido_mxn integer not null default 0
    check (monto_recibido_mxn between 0 and 1500);

-- Conservar el anticipo ya reconocido; nunca sumar comprobantes pendientes.
update public.inscripciones i
set monto_recibido_mxn = coalesce((
  select sum(p.monto_mxn) from public.crm_pagos p
  where p.inscripcion_id = i.id and p.estado = 'verificado'
), 0)
where i.curso_id = 'a77e51c2-441a-4bac-9a25-922aa99ab323'::uuid
  and i.monto_recibido_mxn = 0;

-- Corregir la única etiqueta histórica de pago completo creada con un anticipo.
update public.inscripciones i
set estatus = 'inscrito'
where i.curso_id = 'a77e51c2-441a-4bac-9a25-922aa99ab323'::uuid
  and i.estatus = 'pagado'
  and i.monto_recibido_mxn between 450 and 1499;

alter table public.crm_pagos drop constraint crm_pagos_estado_check;
alter table public.crm_pagos add constraint crm_pagos_estado_check
  check (estado in ('pendiente', 'verificado', 'rechazado', 'archivado'));

create or replace function public.crm_registrar_total_recibido(
  p_inscripcion_id uuid, p_total_mxn integer, p_nota text default null
)
returns void language plpgsql security definer set search_path = ''
as $function$
declare
  v_anterior integer;
  v_estatus_anterior text;
  v_estatus_nuevo text;
  v_costo integer;
  v_anticipo integer;
  v_archivados integer;
begin
  perform private.crm_exigir_admin();
  if p_total_mxn is null or p_total_mxn < 0
    or p_nota is not null and length(trim(p_nota)) > 1500 then
    raise exception 'Monto o nota inválidos';
  end if;
  select i.monto_recibido_mxn, i.estatus,
    case when i.respuestas->>'solicita_beca' = 'true' and i.beca_aprobada
      then (i.respuestas->>'aporte_mxn')::integer else c.costo_mxn end,
    case when i.respuestas->>'solicita_beca' = 'true' and i.beca_aprobada
      then (i.respuestas->>'aporte_mxn')::integer else 450 end
  into v_anterior, v_estatus_anterior, v_costo, v_anticipo
  from public.inscripciones i join public.cursos c on c.id = i.curso_id
  where i.id = p_inscripcion_id
    and i.curso_id = 'a77e51c2-441a-4bac-9a25-922aa99ab323'::uuid
  for update of i;
  if not found then raise exception 'Inscripción no disponible'; end if;
  if v_anticipo is null or v_costo is null or v_anticipo < 1 or v_costo < v_anticipo then
    raise exception 'Primero acuerda un costo válido para esta inscripción';
  end if;
  if p_total_mxn > v_costo then raise exception 'El total excede el costo acordado'; end if;
  v_estatus_nuevo := case
    when v_estatus_anterior in ('completado', 'perdido') then v_estatus_anterior
    when p_total_mxn >= v_costo then 'pagado'
    when p_total_mxn >= v_anticipo then 'inscrito'
    when v_estatus_anterior in ('inscrito', 'pagado') then 'contactado'
    else v_estatus_anterior end;

  update public.inscripciones set monto_recibido_mxn = p_total_mxn,
    pago_comprobado = p_total_mxn >= v_anticipo, estatus = v_estatus_nuevo
  where id = p_inscripcion_id;
  update public.crm_pagos set estado = 'archivado', revisado_at = now(),
    revisado_por = auth.uid(), nota_revision = 'Respaldo archivado al registrar el total recibido'
  where inscripcion_id = p_inscripcion_id and estado = 'pendiente';
  get diagnostics v_archivados = row_count;
  if p_total_mxn <> v_anterior or v_archivados > 0 then
    insert into public.crm_actividades
      (inscripcion_id, actor_id, tipo, nota, estatus_anterior, estatus_nuevo)
    values (p_inscripcion_id, auth.uid(), 'nota',
      'Total recibido: $' || v_anterior || ' → $' || p_total_mxn || ' MXN.'
      || case when v_archivados > 0 then ' Comprobantes archivados: ' || v_archivados || '.' else '' end
      || case when nullif(trim(coalesce(p_nota, '')), '') is not null
        then ' ' || trim(p_nota) else '' end,
      v_estatus_anterior, v_estatus_nuevo);
  end if;
end;
$function$;
revoke all on function public.crm_registrar_total_recibido(uuid,integer,text) from public, anon;
grant execute on function public.crm_registrar_total_recibido(uuid,integer,text) to authenticated;

-- La función anterior sumaba aprobaciones de archivos; ya no debe usarse.
revoke execute on function public.crm_revisar_pago(uuid,boolean,text) from authenticated;

create or replace function private.crm_voto_habilitado(p_inscripcion_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $function$
  select coalesce((select case
    when i.curso_id <> 'a77e51c2-441a-4bac-9a25-922aa99ab323'::uuid then true
    when i.respuestas->>'solicita_beca' = 'true' then
      i.beca_aprobada and i.monto_recibido_mxn >= (i.respuestas->>'aporte_mxn')::integer
    else i.monto_recibido_mxn >= 450 end
    from public.inscripciones i where i.id = p_inscripcion_id), false)
$function$;

create or replace function public.crm_pagos_detalle(p_inscripcion_id uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare v_result jsonb;
begin
  perform private.crm_exigir_admin();
  select jsonb_build_object(
    'costo_mxn', case when i.respuestas->>'solicita_beca' = 'true' and i.beca_aprobada
      then (i.respuestas->>'aporte_mxn')::integer else c.costo_mxn end,
    'anticipo_minimo_mxn', case when i.respuestas->>'solicita_beca' = 'true' and i.beca_aprobada
      then (i.respuestas->>'aporte_mxn')::integer else 450 end,
    'beca_aprobada', i.beca_aprobada,
    'solicita_beca', i.respuestas->>'solicita_beca' = 'true',
    'aporte_mxn', case when i.respuestas->>'solicita_beca' = 'true'
      then (i.respuestas->>'aporte_mxn')::integer else null end,
    'recibido_mxn', i.monto_recibido_mxn,
    'verificado_mxn', i.monto_recibido_mxn,
    'pagos', coalesce((select jsonb_agg(jsonb_build_object(
      'id', p.id, 'monto_mxn', p.monto_mxn, 'estado', p.estado,
      'recibido_at', p.recibido_at, 'referencia', p.referencia,
      'nota_revision', p.nota_revision
    ) order by p.recibido_at desc) from public.crm_pagos p
      where p.inscripcion_id = i.id), '[]'::jsonb)
  ) into v_result
  from public.inscripciones i join public.cursos c on c.id = i.curso_id
  where i.id = p_inscripcion_id;
  if v_result is null then raise exception 'Inscripción no encontrada'; end if;
  return v_result;
end;
$function$;

create or replace function public.crm_embudo_ia(
  p_desde date default null, p_hasta date default null
)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare v_result jsonb;
begin
  perform private.crm_exigir_admin();
  if p_desde is not null and p_hasta is not null and p_desde > p_hasta then
    raise exception 'Rango de fechas inválido';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', i.id, 'estatus', i.estatus, 'monto_recibido_mxn', i.monto_recibido_mxn,
    'costo_mxn', case when i.respuestas->>'solicita_beca' = 'true' and i.beca_aprobada
      then (i.respuestas->>'aporte_mxn')::integer else c.costo_mxn end,
    'anticipo_minimo_mxn', case when i.respuestas->>'solicita_beca' = 'true' and i.beca_aprobada
      then (i.respuestas->>'aporte_mxn')::integer else 450 end,
    'beca_pendiente', i.respuestas->>'solicita_beca' = 'true' and not i.beca_aprobada,
    'contactado', i.ultimo_contacto is not null,
    'comprobantes_pendientes', coalesce(p.pendientes, 0),
    'voto_respondido_at', d.respondio_at,
    'grupo_confirmado', i.grupo_confirmado,
    'confirmado_at', i.confirmado_at
  ) order by i.created_at desc), '[]'::jsonb) into v_result
  from public.inscripciones i
  join public.cursos c on c.id = i.curso_id
  left join public.crm_disponibilidad d on d.inscripcion_id = i.id
  left join lateral (
    select count(*) filter (where estado = 'pendiente') as pendientes
    from public.crm_pagos where inscripcion_id = i.id
  ) p on true
  where i.curso_id = 'a77e51c2-441a-4bac-9a25-922aa99ab323'::uuid
    and (p_desde is null or (i.created_at at time zone 'America/Mexico_City')::date >= p_desde)
    and (p_hasta is null or (i.created_at at time zone 'America/Mexico_City')::date <= p_hasta);
  return v_result;
end;
$function$;
revoke all on function public.crm_embudo_ia(date,date) from public, anon;
grant execute on function public.crm_embudo_ia(date,date) to authenticated;

-- Los estados de pago del curso de IA sólo se derivan del dinero recibido.
create or replace function public.crm_guardar_seguimiento(
  p_inscripcion_id uuid, p_estatus text, p_tipo text, p_nota text,
  p_proximo_contacto_at timestamptz
)
returns void language plpgsql security definer set search_path = ''
as $function$
declare
  v_estatus_anterior text;
  v_proximo timestamptz;
  v_curso_id uuid;
  v_recibido integer;
  v_costo integer;
  v_anticipo integer;
begin
  perform private.crm_exigir_admin();
  if p_estatus is null or p_estatus not in ('interesado','contactado','inscrito','pagado','completado','perdido')
    or p_tipo is null or p_tipo not in ('nota','whatsapp','correo','llamada')
    or p_nota is null or length(trim(p_nota)) not between 1 and 2000 then
    raise exception 'Datos de seguimiento inválidos';
  end if;

  select i.estatus, i.curso_id, i.monto_recibido_mxn,
    case when i.respuestas->>'solicita_beca' = 'true' and i.beca_aprobada
      then (i.respuestas->>'aporte_mxn')::integer else c.costo_mxn end,
    case when i.respuestas->>'solicita_beca' = 'true' and i.beca_aprobada
      then (i.respuestas->>'aporte_mxn')::integer else 450 end
  into v_estatus_anterior, v_curso_id, v_recibido, v_costo, v_anticipo
  from public.inscripciones i join public.cursos c on c.id = i.curso_id
  where i.id = p_inscripcion_id for update of i;
  if not found then raise exception 'Inscripción no encontrada'; end if;
  if v_curso_id = 'a77e51c2-441a-4bac-9a25-922aa99ab323'::uuid then
    if p_estatus = 'pagado' and v_recibido < v_costo then
      raise exception 'Para marcar como pagado, registra primero el total recibido';
    end if;
    if p_estatus = 'inscrito' and v_recibido < v_anticipo then
      raise exception 'Para apartar el lugar, registra primero el anticipo recibido';
    end if;
    if p_estatus in ('interesado','contactado') and v_recibido >= v_anticipo then
      raise exception 'El lugar ya está apartado; ajusta el monto recibido si hubo una corrección';
    end if;
  end if;

  v_proximo := case when p_estatus in ('completado','perdido') then null else p_proximo_contacto_at end;
  update public.inscripciones
  set estatus = p_estatus, proximo_contacto_at = v_proximo,
      ultimo_contacto = case when p_tipo in ('whatsapp','correo','llamada')
        then (now() at time zone 'America/Mexico_City')::date else ultimo_contacto end,
      notas_seguimiento = trim(p_nota)
  where id = p_inscripcion_id;
  insert into public.crm_actividades (
    inscripcion_id, actor_id, tipo, nota, estatus_anterior, estatus_nuevo, proximo_contacto_at
  ) values (
    p_inscripcion_id, auth.uid(), p_tipo, trim(p_nota), v_estatus_anterior, p_estatus, v_proximo
  );
end;
$function$;

create or replace function public.crm_prioridad_precio(
  p_curso_id uuid default null, p_estatus text default null,
  p_busqueda text default null, p_desde date default null, p_hasta date default null,
  p_limit integer default 50, p_offset integer default 0
)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare v_resultado jsonb;
begin
  perform private.crm_exigir_admin();
  if p_limit is null or p_limit not between 1 and 100 or p_offset is null or p_offset < 0 then
    raise exception 'Paginación inválida';
  end if;
  with filtradas as materialized (
    select i.id, i.created_at, i.estatus, i.ultimo_contacto, i.proximo_contacto_at,
      i.respuestas, i.curso_id, c.nombre as curso, u.nombre, u.email, u.whatsapp, u.instagram
    from public.inscripciones i
    join public.usuarios u on u.id = i.usuario_id
    join public.cursos c on c.id = i.curso_id
    where i.respuestas->>'solicita_beca' = 'false'
      and i.estatus in ('interesado','contactado','inscrito')
      and (i.curso_id <> 'a77e51c2-441a-4bac-9a25-922aa99ab323'::uuid
        or i.monto_recibido_mxn < 450)
      and (p_curso_id is null or i.curso_id = p_curso_id)
      and (p_estatus is null or i.estatus = p_estatus)
      and (p_busqueda is null or trim(p_busqueda) = '' or
        u.nombre ilike '%' || trim(p_busqueda) || '%' or
        u.email ilike '%' || trim(p_busqueda) || '%')
      and (p_desde is null or (i.created_at at time zone 'America/Mexico_City')::date >= p_desde)
      and (p_hasta is null or (i.created_at at time zone 'America/Mexico_City')::date <= p_hasta)
  ), pagina as (
    select * from filtradas
    order by case when proximo_contacto_at < now() then 0
      when ultimo_contacto is null then 1 else 2 end,
      proximo_contacto_at asc nulls last, created_at desc
    limit p_limit offset p_offset
  )
  select jsonb_build_object(
    'total', (select count(*) from filtradas),
    'filas', (select coalesce(jsonb_agg(to_jsonb(pagina)), '[]'::jsonb) from pagina)
  ) into v_resultado;
  return v_resultado;
end;
$function$;
