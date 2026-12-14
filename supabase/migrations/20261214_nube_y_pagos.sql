-- PsicoPlus: historias clínicas en la nube, plan PRO del lado del servidor y pagos con Mercado Pago.
-- Ejecutar una vez en Supabase: SQL Editor → pegar este archivo → Run. Se puede volver a correr sin problema.

-- ---------------------------------------------------------------------------
-- 1. Datos clínicos de cada cuenta (pacientes, turnos, facturas, liquidaciones)
--    Una fila por cuenta y por colección. Solo el dueño de la cuenta la ve y la modifica.
-- ---------------------------------------------------------------------------
create table if not exists public.clinical_data (
  user_id    uuid        not null references auth.users (id) on delete cascade,
  coleccion  text        not null check (coleccion in ('pacientes', 'turnos', 'facturas', 'liquidaciones')),
  data       jsonb       not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, coleccion)
);

alter table public.clinical_data enable row level security;

drop policy if exists "clinical_data_select_own" on public.clinical_data;
create policy "clinical_data_select_own" on public.clinical_data
  for select using (auth.uid() = user_id);

drop policy if exists "clinical_data_insert_own" on public.clinical_data;
create policy "clinical_data_insert_own" on public.clinical_data
  for insert with check (auth.uid() = user_id);

drop policy if exists "clinical_data_update_own" on public.clinical_data;
create policy "clinical_data_update_own" on public.clinical_data
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "clinical_data_delete_own" on public.clinical_data;
create policy "clinical_data_delete_own" on public.clinical_data
  for delete using (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- 2. Plan de cada cuenta. El usuario solo puede LEER su fila: lo escriben las funciones
--    del servidor (/api/promo y el webhook de Mercado Pago) con la service role key.
-- ---------------------------------------------------------------------------
create table if not exists public.subscriptions (
  user_id     uuid        primary key references auth.users (id) on delete cascade,
  plan        text        not null default 'free' check (plan in ('free', 'pro')),
  expira_en   timestamptz,
  descripcion text,
  fuente      text,
  updated_at  timestamptz not null default now()
);

alter table public.subscriptions enable row level security;

drop policy if exists "subscriptions_select_own" on public.subscriptions;
create policy "subscriptions_select_own" on public.subscriptions
  for select using (auth.uid() = user_id);
-- Sin políticas de insert/update/delete: desde el navegador no se puede cambiar el plan.

-- Las cuentas que ya tenían PRO (guardado antes en user_settings) lo conservan.
insert into public.subscriptions (user_id, plan, expira_en, descripcion, fuente)
select
  s.user_id,
  'pro',
  nullif(s.data -> 'subscription' ->> 'expiraEn', '')::timestamptz,
  coalesce(s.data -> 'subscription' ->> 'descripcion', 'PsicoPlus PRO'),
  'migracion'
from public.user_settings s
where s.data -> 'subscription' ->> 'plan' = 'pro'
  and (
    nullif(s.data -> 'subscription' ->> 'expiraEn', '') is null
    or (s.data -> 'subscription' ->> 'expiraEn')::timestamptz > now()
  )
on conflict (user_id) do nothing;

-- ---------------------------------------------------------------------------
-- 3. Pagos de Mercado Pago ya acreditados (evita activar dos veces el mismo pago).
-- ---------------------------------------------------------------------------
create table if not exists public.pagos_mp (
  payment_id  text        primary key,
  user_id     uuid        not null references auth.users (id) on delete cascade,
  plan        text        not null,
  monto       numeric     not null,
  estado      text        not null,
  created_at  timestamptz not null default now()
);

alter table public.pagos_mp enable row level security;

drop policy if exists "pagos_mp_select_own" on public.pagos_mp;
create policy "pagos_mp_select_own" on public.pagos_mp
  for select using (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- 4. Códigos promocionales usados (cada cuenta puede usar cada código una sola vez).
-- ---------------------------------------------------------------------------
create table if not exists public.promo_usos (
  user_id    uuid        not null references auth.users (id) on delete cascade,
  code       text        not null,
  created_at timestamptz not null default now(),
  primary key (user_id, code)
);

alter table public.promo_usos enable row level security;
-- Sin políticas: solo el servidor la lee y escribe.
