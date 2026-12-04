-- Solicitudes privadas para sesiones individuales; el organizador confirma la cita.
create table if not exists public.crm_agendas_individuales (
  inscripcion_id uuid primary key references public.inscripciones(id) on delete cascade,
  token uuid not null unique default gen_random_uuid(),
  duracion_min integer check (duracion_min between 30 and 180 and duracion_min % 30 = 0),
  habilitada boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.crm_reservas_individuales (
  inscripcion_id uuid not null references public.crm_agendas_individuales(inscripcion_id) on delete cascade,
  numero_sesion integer not null check (numero_sesion in (2, 3)),
  inicio timestamptz not null,
  fin timestamptz not null,
  estado text not null default 'solicitada' check (estado in ('solicitada', 'confirmada', 'cancelada')),
  updated_at timestamptz not null default now(),
  primary key (inscripcion_id, numero_sesion),
  check (fin > inicio)
);

alter table public.crm_agendas_individuales enable row level security;
alter table public.crm_reservas_individuales enable row level security;
revoke all on public.crm_agendas_individuales from public, anon, authenticated;
revoke all on public.crm_reservas_individuales from public, anon, authenticated;

create or replace function public.ver_agenda_individual(p_token uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare v_agenda public.crm_agendas_individuales%rowtype; v_reservas jsonb;
begin
  select a.* into v_agenda from public.crm_agendas_individuales a
  join public.inscripciones i on i.id = a.inscripcion_id
  where a.token = p_token
    and i.curso_id = '334bf0e8-14fb-4511-a68c-308ed3b75a23'::uuid
    and i.estatus in ('inscrito', 'pagado') and i.monto_recibido_mxn > 0;
  if not found then raise exception 'Enlace inválido'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'numero', r.numero_sesion, 'inicio', r.inicio, 'fin', r.fin,
    'estado', r.estado) order by r.numero_sesion), '[]'::jsonb)
    into v_reservas from public.crm_reservas_individuales r
    where r.inscripcion_id = v_agenda.inscripcion_id and r.estado <> 'cancelada';
  return jsonb_build_object('habilitada', v_agenda.habilitada,
    'duracion_min', v_agenda.duracion_min, 'reservas', v_reservas);
end;
$function$;

create or replace function public.solicitar_sesion_individual(
  p_token uuid, p_numero integer, p_inicio timestamptz
)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare v_agenda public.crm_agendas_individuales%rowtype;
  v_inicio timestamp; v_fin timestamp; v_fin_real timestamptz;
  v_dia integer;
begin
  select a.* into v_agenda from public.crm_agendas_individuales a
  join public.inscripciones i on i.id = a.inscripcion_id
  where a.token = p_token and a.habilitada and a.duracion_min is not null
    and i.curso_id = '334bf0e8-14fb-4511-a68c-308ed3b75a23'::uuid
    and i.estatus in ('inscrito', 'pagado') and i.monto_recibido_mxn > 0;
  if not found then raise exception 'Agenda no disponible'; end if;
  if p_numero not in (2, 3) or p_inicio is null
    or p_inicio < now() + interval '4 hours'
    or p_inicio > now() + interval '45 days' then
    raise exception 'Horario inválido';
  end if;
  v_inicio := p_inicio at time zone 'America/Mexico_City';
  v_fin_real := p_inicio + make_interval(mins => v_agenda.duracion_min);
  v_fin := v_fin_real at time zone 'America/Mexico_City';
  v_dia := extract(isodow from v_inicio);
  if extract(minute from v_inicio) not in (0, 30)
    or extract(second from v_inicio) <> 0
    or v_inicio::date <> v_fin::date
    or (v_dia <= 5 and (v_inicio::time < time '18:00' or v_fin::time > time '21:00'))
    or (v_dia >= 6 and (v_inicio::time < time '11:00' or v_fin::time > time '23:00')) then
    raise exception 'Fuera de los horarios disponibles';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(80260412);
  if exists (select 1 from public.crm_reservas_individuales r
    where r.estado in ('solicitada', 'confirmada')
      and not (r.inscripcion_id = v_agenda.inscripcion_id and r.numero_sesion = p_numero)
      and r.inicio < v_fin_real and r.fin > p_inicio) then
    raise exception 'Ese horario ya fue solicitado';
  end if;
  if exists (select 1 from public.crm_reservas_individuales r
    where r.inscripcion_id = v_agenda.inscripcion_id and r.numero_sesion = p_numero
      and r.estado = 'confirmada') then
    raise exception 'La cita confirmada debe cambiarla el organizador';
  end if;
  insert into public.crm_reservas_individuales
    (inscripcion_id, numero_sesion, inicio, fin, estado)
  values (v_agenda.inscripcion_id, p_numero, p_inicio, v_fin_real, 'solicitada')
  on conflict (inscripcion_id, numero_sesion) do update
    set inicio = excluded.inicio, fin = excluded.fin,
      estado = 'solicitada', updated_at = now();
  return jsonb_build_object('numero', p_numero, 'inicio', p_inicio,
    'fin', v_fin_real, 'estado', 'solicitada');
end;
$function$;

revoke all on function public.ver_agenda_individual(uuid) from public;
revoke all on function public.solicitar_sesion_individual(uuid, integer, timestamptz) from public;
grant execute on function public.ver_agenda_individual(uuid) to anon, authenticated;
grant execute on function public.solicitar_sesion_individual(uuid, integer, timestamptz) to anon, authenticated;
