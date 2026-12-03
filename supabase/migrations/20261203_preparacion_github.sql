-- Añade la preparación de GitHub sin alterar el contrato del formulario inicial.
alter table public.crm_preparacion_ia
  add column github text not null default 'no_se'
  check (github in ('listo','ayuda','no_se'));

create or replace function public.guardar_preparacion_ia_v2(
  p_token uuid, p_sistema text, p_python text, p_opencode text, p_vscode text,
  p_github text, p_suscripciones text[], p_internet text,
  p_descarga_previa boolean, p_uso_principal text, p_tarea_concreta text default null
)
returns void language plpgsql security definer set search_path = ''
as $function$
begin
  if p_github is null or p_github not in ('listo','ayuda','no_se') then
    raise exception 'Respuesta inválida';
  end if;
  perform public.guardar_preparacion_ia(
    p_token, p_sistema, p_python, p_opencode, p_vscode,
    p_suscripciones, p_internet, p_descarga_previa,
    p_uso_principal, p_tarea_concreta
  );
  update public.crm_preparacion_ia p set github = p_github
  from public.crm_disponibilidad d
  where d.token = p_token and d.inscripcion_id = p.inscripcion_id;
  if not found then raise exception 'Enlace inválido o pago pendiente'; end if;
end;
$function$;

revoke all on function public.guardar_preparacion_ia_v2(uuid,text,text,text,text,text,text[],text,boolean,text,text) from public;
grant execute on function public.guardar_preparacion_ia_v2(uuid,text,text,text,text,text,text[],text,boolean,text,text) to anon, authenticated;
