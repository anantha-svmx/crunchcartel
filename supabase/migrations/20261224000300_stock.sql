-- Owner Menu & Stock: a stock ledger, recipe-driven availability and alerts.
--
-- Stock only changes through stock_movements (purchase, order, wastage, count). A trigger applies
-- each movement to ingredients.stock_qty; further triggers then
--   * raise or clear a low-stock alert when stock crosses the ingredient's reorder_level, and
--   * recompute portions possible for every item that uses the ingredient. When an item drops
--     below settings.min_portions it is marked sold out on the website and an alert asks the owner
--     to turn it OFF on Swiggy/Zomato; when it recovers, the reverse.

-- ── Helpers ──────────────────────────────────────────────────────────────────

create or replace function is_owner() returns boolean language sql stable as
$$ select coalesce((auth.jwt()->'app_metadata'->>'role') = 'owner', false) $$;

create or replace function assert_owner() returns void language plpgsql stable as
$$ begin
  if not is_owner() then raise exception 'Owner only' using errcode = '42501'; end if;
end $$;

-- ── Columns ──────────────────────────────────────────────────────────────────

alter table settings add column min_portions integer not null default 3 check (min_portions >= 1);

alter table ingredients
  add column stock_qty numeric not null default 0,          -- in ingredients.unit; can go negative if orders outrun counts
  add column reorder_level numeric check (reorder_level >= 0), -- null = no low-stock alert
  add column is_low boolean not null default false;          -- last low-stock state, so alerts fire once per crossing

alter table menu_items
  add column stock_ok boolean; -- last stock check: true = enough, false = below min, null = recipe incomplete (not auto-managed)

-- ── Tables ───────────────────────────────────────────────────────────────────

create table purchases (
  id bigint generated always as identity primary key,
  purchased_on date not null default current_date,
  supplier text check (char_length(supplier) <= 120),
  note text check (char_length(note) <= 500),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

create table purchase_lines (
  purchase_id bigint not null references purchases(id) on delete cascade,
  ingredient_code text not null references ingredients(code),
  qty numeric not null check (qty > 0),
  cost_paise integer check (cost_paise >= 0),
  primary key (purchase_id, ingredient_code)
);

create table orders (
  id bigint generated always as identity primary key,
  channel text not null references channels(code),
  ordered_at timestamptz not null default now(),
  note text check (char_length(note) <= 500),
  voided_at timestamptz,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

create table order_lines (
  order_id bigint not null references orders(id) on delete cascade,
  menu_code text not null references menu_items(code),
  qty integer not null check (qty > 0),
  primary key (order_id, menu_code)
);

create table stock_movements (
  id bigint generated always as identity primary key,
  ingredient_code text not null references ingredients(code),
  delta numeric not null check (delta <> 0),
  kind text not null check (kind in ('purchase', 'order', 'wastage', 'count')),
  purchase_id bigint references purchases(id),
  order_id bigint references orders(id),
  reason text check (char_length(reason) <= 200),
  stock_after numeric, -- filled by the trigger
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index stock_movements_ingredient on stock_movements (ingredient_code, created_at desc);
create index stock_movements_kind on stock_movements (kind, created_at desc);

create table alerts (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('item_off', 'item_on', 'low_stock')),
  menu_code text references menu_items(code) on delete cascade,
  ingredient_code text references ingredients(code) on delete cascade,
  message text not null,
  portions integer,
  -- Checklist for item_off / item_on. Pre-set true when that platform needs no action.
  swiggy_done boolean not null default false,
  zomato_done boolean not null default false,
  resolved_at timestamptz,
  resolution text check (resolution in ('done', 'superseded', 'dismissed', 'restocked')),
  created_at timestamptz not null default now(),
  check ((kind = 'low_stock') = (ingredient_code is not null)),
  check ((kind = 'low_stock') = (menu_code is null))
);
create index alerts_open on alerts (created_at desc) where resolved_at is null;

-- ── Portions possible ────────────────────────────────────────────────────────
-- min over the item's non-minor ingredients of floor(stock / qty per portion), never below 0.
-- null when the item has no countable ingredient or a non-minor ingredient has no qty yet.
-- Mirrored in lib/stock.ts (portionsPossible); keep the two in step.

create or replace function portions_possible(p_menu_code text) returns integer
language sql stable set search_path = public as $$
  select case
    when count(*) filter (where not i.is_minor and r.qty is null) > 0 then null
    when count(*) filter (where not i.is_minor and r.qty > 0) = 0 then null
    else greatest(0, min(floor(i.stock_qty / r.qty)) filter (where not i.is_minor and r.qty > 0))::integer
  end
  from recipes r
  join ingredients i on i.code = r.ingredient_code
  where r.menu_code = p_menu_code
$$;

-- Recompute one item. On an on/off change: update the website flag and, for active items, raise
-- a Swiggy/Zomato alert. An open alert in the opposite direction is closed as superseded, and the
-- new alert only asks for the platforms that were already switched under the old one.
create or replace function refresh_item_stock(p_code text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_item menu_items;
  v_portions integer := portions_possible(p_code);
  v_min integer := coalesce((select min_portions from settings where id = 1), 3);
  v_ok boolean;
  v_kind text;
  v_open alerts;
  v_swiggy_done boolean := false;
  v_zomato_done boolean := false;
begin
  select * into v_item from menu_items where code = p_code for update;
  if not found then return; end if;

  v_ok := case when v_portions is null then null else v_portions >= v_min end;
  if v_ok is not distinct from v_item.stock_ok then return; end if;

  update menu_items
  set stock_ok = v_ok, is_sold_out = coalesce(not v_ok, false)
  where code = p_code;

  -- Untracked counts as "on": it was on sale before and stays on sale.
  if not v_item.is_active or coalesce(v_item.stock_ok, true) = coalesce(v_ok, true) then return; end if;

  v_kind := case when coalesce(v_ok, true) then 'item_on' else 'item_off' end;

  select * into v_open from alerts
  where menu_code = p_code and kind in ('item_off', 'item_on') and kind <> v_kind and resolved_at is null
  order by created_at desc limit 1;
  if found then
    update alerts set resolved_at = now(), resolution = 'superseded' where id = v_open.id;
    v_swiggy_done := not v_open.swiggy_done;
    v_zomato_done := not v_open.zomato_done;
    if v_swiggy_done and v_zomato_done then return; end if; -- nothing was switched yet: net no-op
  end if;

  insert into alerts (kind, menu_code, portions, message, swiggy_done, zomato_done)
  values (
    v_kind, p_code, v_portions,
    case v_kind
      when 'item_off' then format('Turn OFF on Swiggy/Zomato: %s (%s left, minimum %s)', v_item.name, v_portions, v_min)
      else format('Turn ON on Swiggy/Zomato: %s (%s portions in stock)', v_item.name, coalesce(v_portions::text, 'not tracked'))
    end,
    v_swiggy_done, v_zomato_done
  );
end $$;

-- ── Triggers ─────────────────────────────────────────────────────────────────

-- Apply a movement to the ingredient and record the resulting stock on the movement.
create or replace function stock_movements_apply() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update ingredients set stock_qty = stock_qty + new.delta
  where code = new.ingredient_code
  returning stock_qty into new.stock_after;
  return new;
end $$;
create trigger stock_movements_apply before insert on stock_movements
  for each row execute function stock_movements_apply();

-- Low-stock alert once per crossing of reorder_level; cleared automatically when restocked.
create or replace function ingredients_low_stock() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_low boolean := new.reorder_level is not null and new.stock_qty <= new.reorder_level;
begin
  if v_low and not old.is_low then
    insert into alerts (kind, ingredient_code, message)
    values ('low_stock', new.code, format('Low stock: %s, %s %s left (reorder at %s %s)',
      new.name, trim_scale(new.stock_qty), new.unit, trim_scale(new.reorder_level), new.unit));
  elsif not v_low and old.is_low then
    update alerts set resolved_at = now(), resolution = 'restocked'
    where ingredient_code = new.code and kind = 'low_stock' and resolved_at is null;
  end if;
  new.is_low := v_low;
  return new;
end $$;
create trigger ingredients_low_stock before update of stock_qty, reorder_level on ingredients
  for each row execute function ingredients_low_stock();

create or replace function ingredients_refresh_items() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform refresh_item_stock(r.menu_code) from recipes r where r.ingredient_code = new.code;
  return null;
end $$;
create trigger ingredients_refresh_items after update of stock_qty, is_minor on ingredients
  for each row
  when (old.stock_qty is distinct from new.stock_qty or old.is_minor is distinct from new.is_minor)
  execute function ingredients_refresh_items();

create or replace function recipes_refresh_item() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then perform refresh_item_stock(old.menu_code); end if;
  if tg_op = 'INSERT' then perform refresh_item_stock(new.menu_code); end if;
  if tg_op = 'UPDATE' and new.menu_code <> old.menu_code then perform refresh_item_stock(new.menu_code); end if;
  return null;
end $$;
create trigger recipes_refresh_item after insert or update or delete on recipes
  for each row execute function recipes_refresh_item();

create or replace function settings_refresh_items() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform refresh_item_stock(code) from menu_items;
  return null;
end $$;
create trigger settings_refresh_items after update of min_portions on settings
  for each row when (old.min_portions is distinct from new.min_portions)
  execute function settings_refresh_items();

-- Ticking both platforms closes an item alert.
create or replace function alerts_autoresolve() returns trigger language plpgsql as $$
begin
  if new.kind <> 'low_stock' and new.resolved_at is null and new.swiggy_done and new.zomato_done then
    new.resolved_at := now();
    new.resolution := 'done';
  end if;
  return new;
end $$;
create trigger alerts_autoresolve before insert or update on alerts
  for each row execute function alerts_autoresolve();

-- ── Server functions (called from the owner app with supabase.rpc) ───────────

-- p_lines: [{"ingredient_code":"ING011","qty":1000,"cost_paise":35490}, ...]
create or replace function add_purchase(
  p_lines jsonb, p_supplier text default null, p_purchased_on date default current_date, p_note text default null
) returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint;
begin
  perform assert_owner();
  if p_lines is null or jsonb_array_length(p_lines) = 0 then raise exception 'Add at least one ingredient'; end if;

  insert into purchases (purchased_on, supplier, note)
  values (coalesce(p_purchased_on, current_date), nullif(trim(p_supplier), ''), nullif(trim(p_note), ''))
  returning id into v_id;

  insert into purchase_lines (purchase_id, ingredient_code, qty, cost_paise)
  select v_id, x.ingredient_code, x.qty, x.cost_paise
  from jsonb_to_recordset(p_lines) as x(ingredient_code text, qty numeric, cost_paise integer);

  insert into stock_movements (ingredient_code, delta, kind, purchase_id)
  select ingredient_code, qty, 'purchase', v_id from purchase_lines where purchase_id = v_id;

  return v_id;
end $$;

-- p_lines: [{"menu_code":"CC001","qty":2}, ...]. Deducts every recipe ingredient that has a qty.
create or replace function record_order(
  p_channel text, p_lines jsonb, p_note text default null, p_ordered_at timestamptz default now()
) returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint;
begin
  perform assert_owner();
  if p_lines is null or jsonb_array_length(p_lines) = 0 then raise exception 'Add at least one item'; end if;

  insert into orders (channel, note, ordered_at)
  values (p_channel, nullif(trim(p_note), ''), coalesce(p_ordered_at, now()))
  returning id into v_id;

  insert into order_lines (order_id, menu_code, qty)
  select v_id, x.menu_code, x.qty
  from jsonb_to_recordset(p_lines) as x(menu_code text, qty integer);

  insert into stock_movements (ingredient_code, delta, kind, order_id)
  select r.ingredient_code, -sum(r.qty * ol.qty), 'order', v_id
  from order_lines ol
  join recipes r on r.menu_code = ol.menu_code
  where ol.order_id = v_id and r.qty > 0
  group by r.ingredient_code;

  return v_id;
end $$;

-- Undo an order entered by mistake: puts its ingredients back.
create or replace function void_order(p_order_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform assert_owner();
  update orders set voided_at = now() where id = p_order_id and voided_at is null;
  if not found then raise exception 'Order % not found or already voided', p_order_id; end if;

  insert into stock_movements (ingredient_code, delta, kind, order_id, reason)
  select ingredient_code, -sum(delta), 'order', p_order_id, 'Order voided'
  from stock_movements
  where order_id = p_order_id and kind = 'order'
  group by ingredient_code
  having sum(delta) <> 0;
end $$;

create or replace function record_wastage(p_ingredient_code text, p_qty numeric, p_reason text)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint;
begin
  perform assert_owner();
  if p_qty is null or p_qty <= 0 then raise exception 'Wastage quantity must be more than 0'; end if;
  if nullif(trim(p_reason), '') is null then raise exception 'Give a reason for the wastage'; end if;

  insert into stock_movements (ingredient_code, delta, kind, reason)
  values (p_ingredient_code, -p_qty, 'wastage', trim(p_reason))
  returning id into v_id;
  return v_id;
end $$;

-- Physical count: records the difference so the ledger still adds up.
create or replace function set_stock_count(p_ingredient_code text, p_counted numeric, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_delta numeric;
begin
  perform assert_owner();
  if p_counted is null or p_counted < 0 then raise exception 'Count must be 0 or more'; end if;

  select p_counted - stock_qty into v_delta from ingredients where code = p_ingredient_code for update;
  if not found then raise exception 'Unknown ingredient %', p_ingredient_code; end if;
  if v_delta = 0 then return; end if;

  insert into stock_movements (ingredient_code, delta, kind, reason)
  values (p_ingredient_code, v_delta, 'count', coalesce(nullif(trim(p_note), ''), 'Stock count'));
end $$;

-- ── Security ─────────────────────────────────────────────────────────────────

do $$ declare t text; begin
  foreach t in array array['purchases', 'purchase_lines', 'orders', 'order_lines', 'stock_movements', 'alerts'] loop
    execute format('alter table %I enable row level security', t);
    execute format($p$create policy owner_all on %I for all to authenticated
      using (is_owner()) with check (is_owner())$p$, t);
    execute format('alter publication supabase_realtime add table %I', t);
  end loop;
end $$;

-- Reads for the owner app; every write goes through the functions above.
grant select on purchases, purchase_lines, orders, order_lines, stock_movements, alerts to authenticated;
grant update (swiggy_done, zomato_done, resolved_at, resolution) on alerts to authenticated;

-- Stock columns change only through the ledger, and availability only through the stock check.
revoke update on ingredients from authenticated;
grant update (name, unit, pack_qty, pack_price_paise, is_minor, reorder_level) on ingredients to authenticated;
revoke update on menu_items from authenticated;
grant update (name, category_id, portion, benchmark_price_paise, direct_price_paise, swiggy_price_paise,
  zomato_price_paise, description, is_veg, allergens, is_active, is_bestseller, photo_url, sort_order)
  on menu_items to authenticated;
grant update (min_portions) on settings to authenticated;

revoke execute on function is_owner(), assert_owner(), portions_possible(text), refresh_item_stock(text),
  stock_movements_apply(), ingredients_low_stock(), ingredients_refresh_items(), recipes_refresh_item(),
  settings_refresh_items(), alerts_autoresolve(),
  add_purchase(jsonb, text, date, text), record_order(text, jsonb, text, timestamptz), void_order(bigint),
  record_wastage(text, numeric, text), set_stock_count(text, numeric, text)
  from public, anon, authenticated;
grant execute on function is_owner(),
  add_purchase(jsonb, text, date, text), record_order(text, jsonb, text, timestamptz), void_order(bigint),
  record_wastage(text, numeric, text), set_stock_count(text, numeric, text)
  to authenticated;

-- ── Photos bucket (Supabase only; skipped where there is no storage schema) ──

do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public) values ('menu-photos', 'menu-photos', true)
      on conflict (id) do nothing;
    create policy menu_photos_owner_write on storage.objects for all to authenticated
      using (bucket_id = 'menu-photos' and is_owner())
      with check (bucket_id = 'menu-photos' and is_owner());
  end if;
end $$;

-- ── Existing data ────────────────────────────────────────────────────────────

-- Default reorder level: enough for 10 portions of the ingredient's biggest use. Edit per ingredient.
-- Everything is at 0 stock now, so skip the per-row alert trigger and just mark them low:
-- alerts start once stock has been entered and later drops.
alter table ingredients disable trigger ingredients_low_stock;
update ingredients i set reorder_level = x.lvl
from (
  select r.ingredient_code, max(r.qty) * 10 as lvl
  from recipes r join ingredients g on g.code = r.ingredient_code
  where r.qty > 0 and not g.is_minor
  group by r.ingredient_code
) x
where i.code = x.ingredient_code and i.reorder_level is null;
update ingredients set is_low = (reorder_level is not null and stock_qty <= reorder_level);
alter table ingredients enable trigger ingredients_low_stock;

-- First stock check, without alerts. Stock starts at 0, so tracked items start sold out
-- until opening stock is entered (Stock → Count).
update menu_items set
  stock_ok = case when portions_possible(code) is null then null
                  else portions_possible(code) >= coalesce((select min_portions from settings where id = 1), 3) end,
  is_sold_out = coalesce(portions_possible(code) < coalesce((select min_portions from settings where id = 1), 3), false);
