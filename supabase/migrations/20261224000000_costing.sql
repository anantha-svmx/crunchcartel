create or replace function set_updated_at() returns trigger language plpgsql as
$$ begin new.updated_at = now(); return new; end $$;

create table categories (
  id bigint generated always as identity primary key,
  name text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table menu_items (
  code text primary key,
  name text not null,
  category_id bigint not null references categories(id),
  portion text not null,
  benchmark_price_paise integer not null,
  direct_price_paise integer check (direct_price_paise > 0),
  swiggy_price_paise integer check (swiggy_price_paise > 0),
  zomato_price_paise integer check (zomato_price_paise > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table ingredients (
  code text primary key,
  name text not null,
  unit text not null,
  pack_qty numeric check (pack_qty > 0),
  pack_price_paise integer check (pack_price_paise >= 0),
  is_minor boolean not null default false, -- oil/seasoning: missing price does not block costing
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table recipes (
  menu_code text not null references menu_items(code) on delete cascade,
  ingredient_code text not null references ingredients(code),
  qty numeric check (qty >= 0), -- null = not weighed yet
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (menu_code, ingredient_code)
);
create table channels (
  code text primary key check (code in ('direct','swiggy','zomato')),
  commission_bps integer not null default 0,
  gateway_bps integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table settings (
  id integer primary key default 1 check (id = 1),
  wastage_bps integer not null default 500,
  packaging_paise integer not null default 1500,
  utilities_paise integer not null default 1000,
  commission_gst_bps integer not null default 0,
  target_food_cost_bps integer not null default 3000,
  target_margin_bps integer not null default 2500,
  red_flag_bps integer not null default 2000,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

do $$ declare t text; begin
  foreach t in array array['categories','menu_items','ingredients','recipes','channels','settings'] loop
    execute format('create trigger %I_updated before update on %I for each row execute function set_updated_at()', t, t);
    execute format('alter table %I enable row level security', t);
    execute format($p$create policy owner_all on %I for all to authenticated
      using ((auth.jwt()->'app_metadata'->>'role') = 'owner')
      with check ((auth.jwt()->'app_metadata'->>'role') = 'owner')$p$, t);
    execute format('alter publication supabase_realtime add table %I', t);
  end loop;
end $$;
