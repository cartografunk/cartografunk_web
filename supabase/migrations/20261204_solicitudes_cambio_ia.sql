-- Solicitudes de cambio de horario del curso de IA, ligadas al enlace privado.
create table if not exists public.crm_cambios_ia (
  inscripcion_id uuid primary key references public.inscripciones(id) on delete cascade,
  alcance text not null check (alcance in ('una_sesion', 'grupo_completo')),
  detalle text not null check (length(trim(detalle)) between 10 and 500),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'gestionado')),
  solicitado_at timestamptz not null default now(),
  gestionado_at timestamptz,
  nota_admin text check (nota_admin is null or length(trim(nota_admin)) between 1 and 500)
);
alter table public.crm_cambios_ia enable row level security;
revoke all on public.crm_cambios_ia from public, anon, authenticated;

create or replace function public.ver_cambio_ia(p_token uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare v_inscripcion_id uuid; v_resultado jsonb;
begin
  select d.inscripcion_id into v_inscripcion_id
  from public.crm_disponibilidad d
  join public.inscripciones i on i.id = d.inscripcion_id
  where d.token = p_token
    and i.curso_id = 'a77e51c2-441a-4bac-9a25-922aa99ab323'::uuid
    and i.estatus in ('inscrito','pagado')
    and private.crm_voto_habilitado(i.id);
  if not found then raise exception 'Enlace inválido o pago pendiente'; end if;
  select jsonb_build_object('alcance', c.alcance, 'detalle', c.detalle,
    'estado', c.estado, 'solicitado_at', c.solicitado_at)
    into v_resultado from public.crm_cambios_ia c
  where c.inscripcion_id = v_inscripcion_id;
  return coalesce(v_resultado, '{}'::jsonb);
end;
$function$;

create or replace function public.solicitar_cambio_ia(
  p_token uuid, p_alcance text, p_detalle text
)
returns void language plpgsql security definer set search_path = ''
as $function$
declare v_inscripcion_id uuid;
begin
  if p_alcance is null or p_alcance not in ('una_sesion', 'grupo_completo')
    or p_detalle is null or length(trim(p_detalle)) not between 10 and 500
  then raise exception 'Solicitud inválida'; end if;
  select d.inscripcion_id into v_inscripcion_id
  from public.crm_disponibilidad d
  join public.inscripciones i on i.id = d.inscripcion_id
  where d.token = p_token
    and i.curso_id = 'a77e51c2-441a-4bac-9a25-922aa99ab323'::uuid
    and i.estatus in ('inscrito','pagado')
    and private.crm_voto_habilitado(i.id);
  if not found then raise exception 'Enlace inválido o pago pendiente'; end if;
  insert into public.crm_cambios_ia (inscripcion_id, alcance, detalle)
  values (v_inscripcion_id, p_alcance, trim(p_detalle))
  on conflict (inscripcion_id) do update set
    alcance = excluded.alcance, detalle = excluded.detalle,
    estado = 'pendiente', solicitado_at = now(),
    gestionado_at = null, nota_admin = null;
end;
$function$;

create or replace function public.crm_cambios_ia_lista()
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare v_resultado jsonb;
begin
  perform private.crm_exigir_admin();
  select coalesce(jsonb_agg(jsonb_build_object(
    'inscripcion_id', c.inscripcion_id, 'nombre', u.nombre,
    'email', u.email, 'grupo', i.grupo_confirmado,
    'alcance', c.alcance, 'detalle', c.detalle,
    'estado', c.estado, 'solicitado_at', c.solicitado_at,
    'gestionado_at', c.gestionado_at, 'nota_admin', c.nota_admin
  ) order by (c.estado = 'pendiente') desc, c.solicitado_at desc), '[]'::jsonb)
  into v_resultado
  from public.crm_cambios_ia c
  join public.inscripciones i on i.id = c.inscripcion_id
  join public.usuarios u on u.id = i.usuario_id
  where i.curso_id = 'a77e51c2-441a-4bac-9a25-922aa99ab323'::uuid;
  return v_resultado;
end;
$function$;

create or replace function public.crm_gestionar_cambio_ia(
  p_inscripcion_id uuid, p_nota text
)
returns void language plpgsql security definer set search_path = ''
as $function$
declare v_estatus text;
begin
  perform private.crm_exigir_admin();
  if p_nota is null or length(trim(p_nota)) not between 1 and 500 then
    raise exception 'Nota inválida';
  end if;
  select i.estatus into v_estatus from public.inscripciones i
  join public.crm_cambios_ia c on c.inscripcion_id = i.id
  where i.id = p_inscripcion_id and c.estado = 'pendiente'
    and i.curso_id = 'a77e51c2-441a-4bac-9a25-922aa99ab323'::uuid
  for update of c;
  if not found then raise exception 'Solicitud pendiente no encontrada'; end if;
  update public.crm_cambios_ia set estado = 'gestionado',
    gestionado_at = now(), nota_admin = trim(p_nota)
  where inscripcion_id = p_inscripcion_id;
  insert into public.crm_actividades (
    inscripcion_id, actor_id, tipo, nota, estatus_anterior, estatus_nuevo
  ) values (p_inscripcion_id, auth.uid(), 'nota',
    'Solicitud de cambio de horario gestionada. ' || trim(p_nota),
    v_estatus, v_estatus);
end;
$function$;

revoke all on function public.ver_cambio_ia(uuid) from public;
revoke all on function public.solicitar_cambio_ia(uuid,text,text) from public;
revoke all on function public.crm_cambios_ia_lista() from public, anon;
revoke all on function public.crm_gestionar_cambio_ia(uuid,text) from public, anon;
grant execute on function public.ver_cambio_ia(uuid) to anon, authenticated;
grant execute on function public.solicitar_cambio_ia(uuid,text,text) to anon, authenticated;
grant execute on function public.crm_cambios_ia_lista() to authenticated;
grant execute on function public.crm_gestionar_cambio_ia(uuid,text) to authenticated;
