-- Una notificación por cambio real del curso de IA. El envío se hace fuera de la transacción.
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;

create or replace function private.crm_beca_automatica()
returns trigger language plpgsql set search_path = ''
as $function$
begin
  if new.curso_id <> 'a77e51c2-441a-4bac-9a25-922aa99ab323'::uuid then return new; end if;
  if tg_op = 'UPDATE' then
    if old.beca_aprobada and new.respuestas is distinct from old.respuestas then
      raise exception 'La beca ya fue aprobada; solicita al equipo corregir el acuerdo';
    end if;
  end if;
  if new.respuestas->>'solicita_beca' = 'true'
    and coalesce((new.respuestas->>'aporte_mxn')::integer, 0) > 500 then
    new.beca_aprobada := true;
  end if;
  return new;
end;
$function$;
create trigger crm_beca_automatica
before insert or update of respuestas on public.inscripciones
for each row execute function private.crm_beca_automatica();

create table private.crm_avisos (
  id uuid primary key default gen_random_uuid(),
  inscripcion_id uuid not null references public.inscripciones(id) on delete cascade,
  tipo text not null,
  detalle text not null,
  created_at timestamptz not null default now(),
  intentos integer not null default 0,
  ultimo_intento_at timestamptz,
  ultimo_error text,
  enviado_at timestamptz
);
create index crm_avisos_pendientes_idx on private.crm_avisos(created_at)
  where enviado_at is null;
revoke all on table private.crm_avisos from public, anon, authenticated;

create table private.crm_avisos_auth (
  singleton boolean primary key default true check (singleton),
  token uuid not null default gen_random_uuid()
);
insert into private.crm_avisos_auth(singleton) values (true);
revoke all on table private.crm_avisos_auth from public, anon, authenticated;

create or replace function private.crm_encolar_aviso(
  p_inscripcion_id uuid, p_tipo text, p_detalle text
)
returns void language plpgsql security definer set search_path = ''
as $function$
begin
  if exists (select 1 from public.inscripciones
    where id = p_inscripcion_id
      and curso_id = 'a77e51c2-441a-4bac-9a25-922aa99ab323'::uuid) then
    insert into private.crm_avisos(inscripcion_id, tipo, detalle)
    values (p_inscripcion_id, p_tipo, left(p_detalle, 2000));
  end if;
end;
$function$;

create or replace function private.crm_avisar_inscripcion()
returns trigger language plpgsql security definer set search_path = ''
as $function$
declare v_detalle text;
begin
  if tg_op = 'UPDATE' then
    if new.respuestas is not distinct from old.respuestas then return new; end if;
  end if;
  v_detalle := case when new.respuestas->>'solicita_beca' = 'true' then
    'Solicitó beca. Propuso $' || (new.respuestas->>'aporte_mxn') || ' MXN. '
      || case when new.beca_aprobada then 'Se aprobó automáticamente por ser mayor de $500.'
        else 'Requiere decisión del equipo.' end
    else 'Aceptó el precio completo de $1,500 MXN.' end;
  perform private.crm_encolar_aviso(new.id,
    case when tg_op = 'INSERT' then 'Nueva inscripción' else 'Registro actualizado' end,
    v_detalle);
  return new;
end;
$function$;
create trigger crm_avisar_inscripcion
after insert or update of respuestas on public.inscripciones
for each row execute function private.crm_avisar_inscripcion();

create or replace function private.crm_avisar_comprobante()
returns trigger language plpgsql security definer set search_path = ''
as $function$
begin
  perform private.crm_encolar_aviso(new.inscripcion_id, 'Comprobante cargado',
    'Cargó un comprobante de $' || new.monto_mxn
      || ' MXN. Este archivo aún no suma al total recibido.');
  return new;
end;
$function$;
create trigger crm_avisar_comprobante after insert on public.crm_pagos
for each row execute function private.crm_avisar_comprobante();

create or replace function private.crm_avisar_voto()
returns trigger language plpgsql security definer set search_path = ''
as $function$
begin
  if new.respondio_at is not null and
    (new.opciones, new.sin_bloques, new.comentario) is distinct from
    (old.opciones, old.sin_bloques, old.comentario) then
    perform private.crm_encolar_aviso(new.inscripcion_id,
      case when old.respondio_at is null then 'Votó horarios' else 'Actualizó horarios' end,
      case when new.sin_bloques then 'Indicó que ningún horario le sirve.'
        else 'Marcó ' || cardinality(new.opciones) || ' opciones de horario.' end);
  end if;
  return new;
end;
$function$;
create trigger crm_avisar_voto after update on public.crm_disponibilidad
for each row execute function private.crm_avisar_voto();

create or replace function private.crm_avisar_actividad()
returns trigger language plpgsql security definer set search_path = ''
as $function$
begin
  -- WhatsApp lo envía el administrador; la aprobación de beca ya figura en el registro.
  if new.tipo <> 'whatsapp' and new.nota not like 'Pago comprobado:%' then
    perform private.crm_encolar_aviso(new.inscripcion_id,
      case when new.nota like 'Total recibido:%' then 'Monto recibido actualizado'
        when new.nota like 'Confirmó grupo %' then 'Grupo confirmado'
        when new.nota like 'Confirmación retirada.%' then 'Grupo corregido'
        else 'Seguimiento registrado' end,
      left(new.nota, 1500));
  end if;
  return new;
end;
$function$;
create trigger crm_avisar_actividad after insert on public.crm_actividades
for each row execute function private.crm_avisar_actividad();

-- Únicamente la función Edge con credencial de servicio puede leer y cerrar avisos.
create or replace function public.crm_tomar_aviso(p_id uuid, p_token uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare v_result jsonb;
begin
  if auth.role() <> 'service_role' or not exists (
    select 1 from private.crm_avisos_auth where token = p_token
  ) then raise exception 'Acceso denegado'; end if;
  with tomado as (
    update private.crm_avisos a
    set intentos = intentos + 1, ultimo_intento_at = now()
    where a.id = p_id and a.enviado_at is null and a.intentos < 10
      and (a.ultimo_intento_at is null or a.ultimo_intento_at < now() - interval '4 minutes')
    returning a.*
  )
  select jsonb_build_object('id', a.id, 'tipo', a.tipo, 'detalle', a.detalle,
    'nombre', u.nombre, 'curso', c.nombre, 'created_at', a.created_at)
  into v_result
  from tomado a join public.inscripciones i on i.id = a.inscripcion_id
  join public.usuarios u on u.id = i.usuario_id
  join public.cursos c on c.id = i.curso_id;
  return v_result;
end;
$function$;
revoke all on function public.crm_tomar_aviso(uuid,uuid) from public, anon, authenticated;
grant execute on function public.crm_tomar_aviso(uuid,uuid) to service_role;

create or replace function public.crm_cerrar_aviso(p_id uuid, p_error text default null)
returns void language plpgsql security definer set search_path = ''
as $function$
begin
  if auth.role() <> 'service_role' then raise exception 'Acceso denegado'; end if;
  update private.crm_avisos set
    enviado_at = case when p_error is null then now() else enviado_at end,
    ultimo_error = left(p_error, 500)
  where id = p_id;
end;
$function$;
revoke all on function public.crm_cerrar_aviso(uuid,text) from public, anon, authenticated;
grant execute on function public.crm_cerrar_aviso(uuid,text) to service_role;

create or replace function private.crm_despachar_avisos()
returns void language plpgsql security definer set search_path = ''
as $function$
declare v_id uuid; v_token uuid;
begin
  select token into v_token from private.crm_avisos_auth where singleton;
  for v_id in select id from private.crm_avisos
    where enviado_at is null and intentos < 10
      and (ultimo_intento_at is null or ultimo_intento_at < now() - interval '5 minutes')
    order by created_at limit 20
  loop
    perform net.http_post(
      url := 'https://ctgphprhfzujdtdipcnr.supabase.co/functions/v1/avisos-crm',
      headers := jsonb_build_object('Content-Type', 'application/json',
        'x-crm-notify-token', v_token::text),
      body := jsonb_build_object('id', v_id), timeout_milliseconds := 5000);
  end loop;
end;
$function$;
create or replace function private.crm_despachar_aviso_trigger()
returns trigger language plpgsql security definer set search_path = ''
as $function$
begin
  perform private.crm_despachar_avisos();
  return null;
end;
$function$;
create trigger crm_despachar_aviso after insert on private.crm_avisos
for each statement execute function private.crm_despachar_aviso_trigger();
select cron.schedule('crm-avisos-cada-5-min', '*/5 * * * *',
  'select private.crm_despachar_avisos()');
