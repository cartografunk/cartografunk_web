-- Sesiones y enlaces de Meet visibles únicamente desde el enlace privado del alumno.
create or replace function public.ver_mis_sesiones_ia(p_token uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare v_grupo text; v_sesiones jsonb;
begin
  select i.grupo_confirmado into v_grupo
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
  ) order by s.numero_sesion), '[]'::jsonb) into v_sesiones
  from public.sesiones s
  where s.grupo = v_grupo and s.meet_url is not null;

  return jsonb_build_object('grupo', v_grupo, 'sesiones', v_sesiones);
end;
$function$;

revoke all on function public.ver_mis_sesiones_ia(uuid) from public;
grant execute on function public.ver_mis_sesiones_ia(uuid) to anon, authenticated;
