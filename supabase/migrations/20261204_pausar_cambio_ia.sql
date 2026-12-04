-- Reagendado pendiente: conservar los datos internos, sin RPC pública activa.
do $migration$
begin
  if to_regprocedure('public.ver_cambio_ia(uuid)') is not null then
    revoke execute on function public.ver_cambio_ia(uuid) from anon, authenticated;
  end if;
  if to_regprocedure('public.solicitar_cambio_ia(uuid,text,text)') is not null then
    revoke execute on function public.solicitar_cambio_ia(uuid,text,text) from anon, authenticated;
  end if;
  if to_regprocedure('public.crm_cambios_ia_lista()') is not null then
    revoke execute on function public.crm_cambios_ia_lista() from authenticated;
  end if;
  if to_regprocedure('public.crm_gestionar_cambio_ia(uuid,text)') is not null then
    revoke execute on function public.crm_gestionar_cambio_ia(uuid,text) from authenticated;
  end if;
end;
$migration$;
