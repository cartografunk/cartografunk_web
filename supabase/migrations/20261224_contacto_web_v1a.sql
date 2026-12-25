-- La bandeja de la web queda separada de las inscripciones y de sus avisos.
create table private.contacto_web_solicitudes (
  id uuid primary key,
  creado_en timestamptz not null default now(),
  nombre text not null check (length(nombre) between 1 and 100),
  email text not null check (length(email) between 3 and 254),
  servicio text not null check (servicio in ('territorio','ambiente','datos','curso','dj','otro')),
  mensaje text not null check (length(mensaje) between 10 and 2000),
  correo_aceptado_en timestamptz
);
create index contacto_web_por_fecha on private.contacto_web_solicitudes (creado_en desc, id desc);
create table private.contacto_web_limites (
  ip_hash text primary key check (ip_hash ~ '^[0-9a-f]{64}$'),
  inicio timestamptz not null,
  cantidad integer not null check (cantidad between 1 and 5)
);
alter table private.contacto_web_solicitudes enable row level security;
alter table private.contacto_web_limites enable row level security;
revoke all on private.contacto_web_solicitudes, private.contacto_web_limites from public, anon, authenticated, service_role;

-- Solo la función de servidor puede admitir solicitudes. Se serializan la cuota
-- y la escritura para que una repetición del mismo intento no genere dos correos.
create function public.contacto_web_guardar(
  p_id uuid, p_ip_hash text, p_nombre text, p_email text, p_servicio text, p_mensaje text
) returns text language plpgsql security definer set search_path = '' as $$
declare
  previo private.contacto_web_solicitudes;
begin
  perform pg_advisory_xact_lock(hashtext('cartografunk.contacto_web_guardar'));
  select * into previo from private.contacto_web_solicitudes where id = p_id;
  if found then
    if (previo.nombre, previo.email, previo.servicio, previo.mensaje)
      is distinct from (p_nombre, p_email, p_servicio, p_mensaje) then
      return 'conflicto';
    end if;
    return case when previo.correo_aceptado_en is null then 'registrado' else 'aceptado' end;
  end if;

  delete from private.contacto_web_limites where inicio <= now() - interval '1 hour';
  if (select count(*) from private.contacto_web_solicitudes where creado_en > now() - interval '1 hour') >= 40
     or (select count(*) from private.contacto_web_solicitudes where creado_en > now() - interval '24 hours') >= 80 then
    return 'limite';
  end if;
  insert into private.contacto_web_limites as limite (ip_hash,inicio,cantidad)
  values (p_ip_hash,now(),1)
  on conflict (ip_hash) do update set cantidad = limite.cantidad + 1 where limite.cantidad < 5;
  if not found then return 'limite'; end if;

  insert into private.contacto_web_solicitudes (id,nombre,email,servicio,mensaje)
  values (p_id,p_nombre,p_email,p_servicio,p_mensaje);
  return 'nuevo';
end;
$$;

create function public.contacto_web_correo_aceptado(p_id uuid)
returns void language sql security definer set search_path = '' as $$
  update private.contacto_web_solicitudes set correo_aceptado_en=now()
    where id=p_id and correo_aceptado_en is null;
$$;

-- El mismo control administrativo del CRM exige sesión, correo confirmado
-- y pertenencia al catálogo de administradores. No hay acceso público de lectura.
create function public.crm_consultas_web(p_pagina integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  pagina integer := greatest(0,least(p_pagina,100000));
  datos jsonb;
begin
  perform private.crm_exigir_admin();
  select jsonb_build_object(
    'total', (select count(*) from private.contacto_web_solicitudes),
    'consultas', coalesce(jsonb_agg(to_jsonb(s) order by s.creado_en desc, s.id desc), '[]'::jsonb)
  ) into datos
  from (
    select id,creado_en,nombre,email,servicio,mensaje,correo_aceptado_en
      from private.contacto_web_solicitudes order by creado_en desc, id desc limit 20 offset pagina*20
  ) as s;
  return datos;
end;
$$;
revoke all on function public.contacto_web_guardar(uuid,text,text,text,text,text) from public,anon,authenticated;
revoke all on function public.contacto_web_correo_aceptado(uuid) from public,anon,authenticated;
revoke all on function public.crm_consultas_web(integer) from public,anon,service_role;
grant execute on function public.contacto_web_guardar(uuid,text,text,text,text,text) to service_role;
grant execute on function public.contacto_web_correo_aceptado(uuid) to service_role;
grant execute on function public.crm_consultas_web(integer) to authenticated;
