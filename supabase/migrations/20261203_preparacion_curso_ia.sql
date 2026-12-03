-- Preparación técnica y objetivo de aprendizaje, accesibles con el enlace de horarios.
create table if not exists public.crm_preparacion_ia (
  inscripcion_id uuid primary key references public.inscripciones(id) on delete cascade,
  sistema text not null check (sistema in ('windows','macos','linux','otro')),
  python text not null check (python in ('listo','ayuda','no_se')),
  opencode text not null check (opencode in ('listo','ayuda','no_se')),
  vscode text not null check (vscode in ('listo','ayuda','no_se')),
  suscripciones text[] not null default '{}',
  internet text not null check (internet in ('buena','regular','mala')),
  descarga_previa boolean not null,
  uso_principal text not null check (uso_principal in ('tesis','oficina','negocio','contenido','otro')),
  tarea_concreta text check (tarea_concreta is null or length(tarea_concreta) <= 300),
  actualizado_at timestamptz not null default now()
);
alter table public.crm_preparacion_ia enable row level security;
revoke all on public.crm_preparacion_ia from public, anon, authenticated;

create or replace function public.ver_preparacion_ia(p_token uuid)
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
  select to_jsonb(p) - 'inscripcion_id' into v_resultado
  from public.crm_preparacion_ia p where p.inscripcion_id = v_inscripcion_id;
  return coalesce(v_resultado, '{}'::jsonb);
end;
$function$;

create or replace function public.guardar_preparacion_ia(
  p_token uuid, p_sistema text, p_python text, p_opencode text, p_vscode text,
  p_suscripciones text[], p_internet text, p_descarga_previa boolean,
  p_uso_principal text, p_tarea_concreta text default null
)
returns void language plpgsql security definer set search_path = ''
as $function$
declare v_inscripcion_id uuid; v_suscripciones text[];
begin
  if p_sistema not in ('windows','macos','linux','otro') or p_sistema is null
    or p_python not in ('listo','ayuda','no_se') or p_python is null
    or p_opencode not in ('listo','ayuda','no_se') or p_opencode is null
    or p_vscode not in ('listo','ayuda','no_se') or p_vscode is null
    or p_internet not in ('buena','regular','mala') or p_internet is null
    or p_descarga_previa is null
    or p_uso_principal not in ('tesis','oficina','negocio','contenido','otro')
    or p_uso_principal is null
    or p_suscripciones is null or cardinality(p_suscripciones) > 6
    or (p_tarea_concreta is not null and length(trim(p_tarea_concreta)) > 300)
  then raise exception 'Respuesta inválida'; end if;
  select coalesce(array_agg(distinct s order by s), '{}') into v_suscripciones
  from unnest(p_suscripciones) as s;
  if exists (select 1 from unnest(v_suscripciones) as s
    where s is null or s not in ('ninguna','chatgpt','claude','gemini','copilot','otra'))
    or ('ninguna' = any(v_suscripciones) and cardinality(v_suscripciones) > 1)
    or cardinality(v_suscripciones) = 0
    or (p_uso_principal = 'otro' and nullif(trim(p_tarea_concreta), '') is null)
  then raise exception 'Respuesta inválida'; end if;
  select d.inscripcion_id into v_inscripcion_id
  from public.crm_disponibilidad d
  join public.inscripciones i on i.id = d.inscripcion_id
  where d.token = p_token
    and i.curso_id = 'a77e51c2-441a-4bac-9a25-922aa99ab323'::uuid
    and i.estatus in ('inscrito','pagado')
    and private.crm_voto_habilitado(i.id);
  if not found then raise exception 'Enlace inválido o pago pendiente'; end if;
  insert into public.crm_preparacion_ia (
    inscripcion_id, sistema, python, opencode, vscode, suscripciones,
    internet, descarga_previa, uso_principal, tarea_concreta
  ) values (
    v_inscripcion_id, p_sistema, p_python, p_opencode, p_vscode, v_suscripciones,
    p_internet, p_descarga_previa, p_uso_principal, nullif(trim(p_tarea_concreta), '')
  ) on conflict (inscripcion_id) do update set
    sistema = excluded.sistema, python = excluded.python,
    opencode = excluded.opencode, vscode = excluded.vscode,
    suscripciones = excluded.suscripciones, internet = excluded.internet,
    descarga_previa = excluded.descarga_previa,
    uso_principal = excluded.uso_principal,
    tarea_concreta = excluded.tarea_concreta, actualizado_at = now();
end;
$function$;

create or replace function public.crm_preparacion_ia_lista()
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare v_resultado jsonb;
begin
  perform private.crm_exigir_admin();
  select coalesce(jsonb_agg(jsonb_build_object(
    'inscripcion_id', i.id, 'nombre', u.nombre, 'email', u.email,
    'preparacion', to_jsonb(p) - 'inscripcion_id'
  ) order by u.nombre), '[]'::jsonb) into v_resultado
  from public.inscripciones i
  join public.usuarios u on u.id = i.usuario_id
  left join public.crm_preparacion_ia p on p.inscripcion_id = i.id
  where i.curso_id = 'a77e51c2-441a-4bac-9a25-922aa99ab323'::uuid
    and i.estatus in ('inscrito','pagado')
    and private.crm_voto_habilitado(i.id);
  return v_resultado;
end;
$function$;

revoke all on function public.ver_preparacion_ia(uuid) from public;
revoke all on function public.guardar_preparacion_ia(uuid,text,text,text,text,text[],text,boolean,text,text) from public;
revoke all on function public.crm_preparacion_ia_lista() from public, anon;
grant execute on function public.ver_preparacion_ia(uuid) to anon, authenticated;
grant execute on function public.guardar_preparacion_ia(uuid,text,text,text,text,text[],text,boolean,text,text) to anon, authenticated;
grant execute on function public.crm_preparacion_ia_lista() to authenticated;
