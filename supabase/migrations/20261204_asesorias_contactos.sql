-- Los talleres y asesorías pueden superar el antiguo tope del curso de IA.
alter table public.inscripciones drop constraint if exists inscripciones_monto_recibido_mxn_check;
alter table public.inscripciones add constraint inscripciones_monto_recibido_mxn_check
  check (monto_recibido_mxn between 0 and 1000000);

-- Contactos de pago que aún no tienen correo para crear su inscripción.
create table if not exists public.crm_contactos_provisionales (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (length(trim(nombre)) between 1 and 120),
  whatsapp text not null unique check (length(whatsapp) between 10 and 20),
  modalidad text not null check (length(trim(modalidad)) between 1 and 120),
  pago_reportado boolean not null default false,
  monto_reportado_mxn integer check (monto_reportado_mxn between 0 and 1000000),
  notas text,
  created_at timestamptz not null default now()
);
alter table public.crm_contactos_provisionales enable row level security;
revoke all on public.crm_contactos_provisionales from public, anon, authenticated;
