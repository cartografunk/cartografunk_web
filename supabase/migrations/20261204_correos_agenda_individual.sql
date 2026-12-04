-- Acuse por correo para cada solicitud o cambio de horario individual.
-- Usa la cola y el despachador CRM existentes; los envíos esperan al proveedor.
alter table private.crm_avisos
  add column if not exists destinatario_email text,
  add column if not exists asunto text,
  add column if not exists cuerpo text;

create or replace function private.crm_avisar_reserva_individual()
returns trigger language plpgsql security definer set search_path = ''
as $function$
declare
  v_nombre text;
  v_email text;
  v_horario text;
  v_detalle text;
begin
  if tg_op = 'UPDATE' and
    (new.inicio, new.fin, new.estado) is not distinct from
    (old.inicio, old.fin, old.estado) then
    return new;
  end if;

  select u.nombre, u.email into v_nombre, v_email
  from public.inscripciones i
  join public.usuarios u on u.id = i.usuario_id
  where i.id = new.inscripcion_id;

  v_horario := to_char(new.inicio at time zone 'America/Mexico_City',
    'DD/MM/YYYY "a las" HH24:MI') || ' a ' ||
    to_char(new.fin at time zone 'America/Mexico_City', 'HH24:MI') ||
    ' (Ciudad de México)';
  v_detalle := 'Sesión ' || new.numero_sesion || ': ' || v_horario || '.';

  if new.estado = 'solicitada' then
    insert into private.crm_avisos
      (inscripcion_id, tipo, detalle, destinatario_email, asunto, cuerpo)
    values
      (new.inscripcion_id, 'Horario individual solicitado', v_detalle,
       v_email, 'Recibimos tu solicitud de horario · Cartografunk',
       'Hola, ' || v_nombre || E':\n\nRecibimos tu solicitud para el Taller de Cartografía Creativa.\n' ||
       v_detalle || E'\n\nLa cita aún requiere confirmación. Te enviaremos el enlace de videollamada por correo cuando quede confirmada.\n\nSaludos,\nCartografunk'),
      (new.inscripcion_id, 'Horario individual solicitado', v_detalle,
       'cartografunk@gmail.com', 'Nueva solicitud de sesión individual · Cartografunk',
       v_nombre || ' (' || v_email || ') solicitó ' || v_detalle ||
       E'\n\nRevisa y confirma la cita; después crea la reunión e invita a la alumna por correo.');
  end if;
  return new;
end;
$function$;

drop trigger if exists crm_avisar_reserva_individual on public.crm_reservas_individuales;
create trigger crm_avisar_reserva_individual
after insert or update on public.crm_reservas_individuales
for each row execute function private.crm_avisar_reserva_individual();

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
    'nombre', u.nombre, 'curso', c.nombre, 'created_at', a.created_at,
    'destinatario_email', a.destinatario_email, 'asunto', a.asunto,
    'cuerpo', a.cuerpo)
  into v_result
  from tomado a join public.inscripciones i on i.id = a.inscripcion_id
  join public.usuarios u on u.id = i.usuario_id
  join public.cursos c on c.id = i.curso_id;
  return v_result;
end;
$function$;
