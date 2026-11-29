create or replace function public.crm_avisos_estado()
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare v_result jsonb;
begin
  perform private.crm_exigir_admin();
  select jsonb_build_object(
    'pendientes', count(*) filter (where enviado_at is null),
    'con_error', count(*) filter (where enviado_at is null and ultimo_error is not null),
    'enviados', count(*) filter (where enviado_at is not null),
    'ultimo_error', (select ultimo_error from private.crm_avisos
      where enviado_at is null and ultimo_error is not null
      order by ultimo_intento_at desc limit 1)
  ) into v_result from private.crm_avisos;
  return v_result;
end;
$function$;
revoke all on function public.crm_avisos_estado() from public, anon;
grant execute on function public.crm_avisos_estado() to authenticated;
