-- Tabla privada para la confirmación con huella.
-- Con RLS activo y SIN políticas, nadie con la llave pública (la app o el celular) puede
-- leerla ni escribirla: solo la función "huella", que usa la llave de servicio.
create table if not exists public.huella_privado (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz default now()
);
alter table public.huella_privado enable row level security;
