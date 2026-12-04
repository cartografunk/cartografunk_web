-- Una persona puede asistir excepcionalmente a una sesión de otro grupo.
create table if not exists public.crm_sesion_asistentes (
  sesion_id uuid not null references public.sesiones(id) on delete cascade,
  inscripcion_id uuid not null references public.inscripciones(id) on delete cascade,
  primary key (sesion_id, inscripcion_id)
);

alter table public.crm_sesion_asistentes enable row level security;
revoke all on public.crm_sesion_asistentes from public, anon, authenticated;

create or replace function public.ver_mis_sesiones_ia(p_token uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare v_inscripcion uuid; v_grupo text; v_sesiones jsonb;
begin
  select i.id, i.grupo_confirmado into v_inscripcion, v_grupo
  from public.crm_disponibilidad d
  join public.inscripciones i on i.id = d.inscripcion_id
  where d.token = p_token
    and i.curso_id = 'a77e51c2-441a-4bac-9a25-922aa99ab323'::uuid
    and i.estatus in ('inscrito', 'pagado')
    and private.crm_voto_habilitado(i.id);
  if not found then raise exception 'Enlace inválido o pago pendiente'; end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'numero', s.numero_sesion, 'inicio', s.inicio,
    'fin', s.fin, 'meet_url', s.meet_url
  ) order by s.inicio), '[]'::jsonb) into v_sesiones
  from public.crm_sesion_asistentes a
  join public.sesiones s on s.id = a.sesion_id
  where a.inscripcion_id = v_inscripcion and s.meet_url is not null;

  return jsonb_build_object('grupo', v_grupo, 'sesiones', v_sesiones);
end;
$function$;

revoke all on function public.ver_mis_sesiones_ia(uuid) from public;
grant execute on function public.ver_mis_sesiones_ia(uuid) to anon, authenticated;
