-- Owner dashboard: order status flow, partner order IDs, CSV import, and a PIN lock that the
-- database enforces (every owner policy and function needs a PIN-unlocked session).

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- ── Orders: status flow ──────────────────────────────────────────────────────

alter table orders
  add column external_order_id text check (char_length(external_order_id) between 1 and 64),
  add column amount_paise integer check (amount_paise >= 0),
  add column status text not null default 'new'
    check (status in ('new', 'accepted', 'preparing', 'ready', 'picked_up', 'delivered', 'cancelled')),
  add column source text not null default 'app' check (source in ('app', 'import')),
  add column accepted_at timestamptz,
  add column preparing_at timestamptz,
  add column ready_at timestamptz,
  add column picked_up_at timestamptz,
  add column delivered_at timestamptz,
  add column cancelled_at timestamptz;
-- ordered_at is the "New" timestamp.

-- Orders recorded before this migration were entered after the fact.
update orders set
  status = case when voided_at is null then 'delivered' else 'cancelled' end,
  delivered_at = case when voided_at is null then ordered_at end,
  cancelled_at = voided_at;
alter table orders drop column voided_at;

create unique index orders_channel_external on orders (channel, external_order_id) where external_order_id is not null;
alter table orders add constraint orders_partner_needs_id
  check (channel = 'direct' or external_order_id is not null) not valid; -- older rows are exempt
create index orders_open on orders (ordered_at) where status not in ('delivered', 'cancelled');
create index orders_ordered_at on orders (ordered_at desc);

alter table settings add column sla_minutes integer not null default 20 check (sla_minutes between 1 and 240);

drop function record_order(text, jsonb, text, timestamptz);
drop function void_order(bigint);

-- ── PIN lock ─────────────────────────────────────────────────────────────────

create table owner_pins (
  user_id uuid primary key,
  pin_hash text not null,
  failed_attempts integer not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);

-- One row per signed-in device session that has entered the PIN.
create table owner_unlocks (
  session_id uuid primary key,
  user_id uuid not null,
  unlocked_until timestamptz not null
);

alter table owner_pins enable row level security;   -- no policies: only the functions below touch these
alter table owner_unlocks enable row level security;
revoke all on owner_pins, owner_unlocks from anon, authenticated;

create or replace function has_owner_role() returns boolean language sql stable as
$$ select coalesce((auth.jwt()->'app_metadata'->>'role') = 'owner', false) $$;

-- Owner role AND this session unlocked with the PIN. Every owner policy and function uses this.
create or replace function is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select has_owner_role() and exists (
    select 1 from owner_unlocks u
    where u.session_id = nullif(auth.jwt()->>'session_id', '')::uuid
      and u.user_id = auth.uid()
      and u.unlocked_until > now()
  )
$$;

-- True for 10 minutes after signing in with the password (Supabase puts this in the JWT "amr" claim).
create or replace function fresh_password_login() returns boolean language sql stable as $$
  select exists (
    select 1 from jsonb_array_elements(coalesce(auth.jwt()->'amr', '[]'::jsonb)) a
    where a->>'method' = 'password'
      and to_timestamp((a->>'timestamp')::double precision) > now() - interval '10 minutes'
  )
$$;

create or replace function unlock_session() returns void
language plpgsql security definer set search_path = public as $$
declare v_session uuid := nullif(auth.jwt()->>'session_id', '')::uuid;
begin
  if v_session is null then raise exception 'No session. Sign in again.'; end if;
  delete from owner_unlocks where unlocked_until < now() - interval '1 day';
  insert into owner_unlocks (session_id, user_id, unlocked_until)
  values (v_session, auth.uid(), now() + interval '12 hours')
  on conflict (session_id) do update set unlocked_until = excluded.unlocked_until, user_id = excluded.user_id;
end $$;

create or replace function pin_status() returns jsonb
language plpgsql security definer set search_path = public as $$
declare p owner_pins;
begin
  if not has_owner_role() then raise exception 'Owner only' using errcode = '42501'; end if;
  select * into p from owner_pins where user_id = auth.uid();
  return jsonb_build_object(
    'has_pin', p.user_id is not null,
    'unlocked', is_owner(),
    'can_set_pin', p.user_id is null or fresh_password_login(),
    'locked_until', case when p.locked_until > now() then p.locked_until end
  );
end $$;

-- First PIN: any owner session. Changing it: only within 10 minutes of a password sign-in.
create or replace function set_owner_pin(p_pin text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not has_owner_role() then raise exception 'Owner only' using errcode = '42501'; end if;
  if p_pin !~ '^[0-9]{4,8}$' then raise exception 'PIN must be 4 to 8 digits'; end if;
  if exists (select 1 from owner_pins where user_id = auth.uid()) and not fresh_password_login() then
    raise exception 'To change the PIN, sign out and sign in with your password first';
  end if;
  insert into owner_pins (user_id, pin_hash) values (auth.uid(), crypt(p_pin, gen_salt('bf', 8)))
  on conflict (user_id) do update
    set pin_hash = excluded.pin_hash, failed_attempts = 0, locked_until = null, updated_at = now();
  perform unlock_session();
end $$;

-- Returns {ok, attempts_left, locked_until}. Never raises on a wrong PIN, so the attempt count sticks.
create or replace function unlock_with_pin(p_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare p owner_pins;
begin
  if not has_owner_role() then raise exception 'Owner only' using errcode = '42501'; end if;
  select * into p from owner_pins where user_id = auth.uid() for update;
  if not found then raise exception 'Set a PIN first'; end if;
  if p.locked_until > now() then
    return jsonb_build_object('ok', false, 'attempts_left', 0, 'locked_until', p.locked_until);
  end if;

  if crypt(coalesce(p_pin, ''), p.pin_hash) = p.pin_hash then
    update owner_pins set failed_attempts = 0, locked_until = null where user_id = p.user_id;
    perform unlock_session();
    return jsonb_build_object('ok', true);
  end if;

  if p.failed_attempts + 1 >= 5 then
    update owner_pins set failed_attempts = 0, locked_until = now() + interval '15 minutes' where user_id = p.user_id;
    return jsonb_build_object('ok', false, 'attempts_left', 0, 'locked_until', now() + interval '15 minutes');
  end if;
  update owner_pins set failed_attempts = p.failed_attempts + 1 where user_id = p.user_id;
  return jsonb_build_object('ok', false, 'attempts_left', 4 - p.failed_attempts);
end $$;

create or replace function lock_owner() returns void
language sql security definer set search_path = public as $$
  delete from owner_unlocks where session_id = nullif(auth.jwt()->>'session_id', '')::uuid
$$;

-- Earlier tables checked the role only; switch them to the PIN-aware check.
do $$ declare t text; begin
  foreach t in array array['categories', 'menu_items', 'ingredients', 'recipes', 'channels', 'settings'] loop
    execute format('drop policy owner_all on %I', t);
    execute format('create policy owner_all on %I for all to authenticated using (is_owner()) with check (is_owner())', t);
  end loop;
end $$;
drop policy owner_read on feedback;
drop policy owner_delete on feedback;
create policy owner_read on feedback for select to authenticated using (is_owner());
create policy owner_delete on feedback for delete to authenticated using (is_owner());

-- ── Order functions ──────────────────────────────────────────────────────────

create or replace function order_status_rank(p_status text) returns integer language sql immutable as
$$ select array_position(array['new', 'accepted', 'preparing', 'ready', 'picked_up', 'delivered'], p_status) $$;

-- Deduct an order's ingredients by recipe.
create or replace function order_deduct_stock(p_order_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into stock_movements (ingredient_code, delta, kind, order_id)
  select r.ingredient_code, -sum(r.qty * ol.qty), 'order', p_order_id
  from order_lines ol join recipes r on r.menu_code = ol.menu_code
  where ol.order_id = p_order_id and r.qty > 0
  group by r.ingredient_code;
end $$;

-- Put back exactly what the order took (recipes may have changed since).
create or replace function order_restore_stock(p_order_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into stock_movements (ingredient_code, delta, kind, order_id, reason)
  select ingredient_code, -sum(delta), 'order', p_order_id, 'Order cancelled'
  from stock_movements
  where order_id = p_order_id and kind = 'order'
  group by ingredient_code
  having sum(delta) <> 0;
end $$;

-- Allowed: any jump forward, one step back (to undo a mis-tap), and cancel from any open status.
-- Cancelling before preparation starts returns the stock; after that the food counts as used.
create or replace function apply_order_status(p_order_id bigint, p_status text, p_at timestamptz default now())
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_old text;
  v_from integer;
  v_to integer;
begin
  select status into v_old from orders where id = p_order_id for update;
  if not found then raise exception 'Order % not found', p_order_id; end if;
  if v_old = p_status then return false; end if;
  if v_old = 'cancelled' then raise exception 'Order % is cancelled', p_order_id; end if;

  if p_status = 'cancelled' then
    if v_old = 'delivered' then raise exception 'Order % is already delivered', p_order_id; end if;
    update orders set status = 'cancelled', cancelled_at = p_at where id = p_order_id;
    if v_old in ('new', 'accepted') then perform order_restore_stock(p_order_id); end if;
    return true;
  end if;

  v_from := order_status_rank(v_old);
  v_to := order_status_rank(p_status);
  if v_to is null then raise exception 'Unknown status %', p_status; end if;

  if v_to > v_from then
    execute format('update orders set status = $1, %1$I = coalesce(%1$I, $2) where id = $3', p_status || '_at')
      using p_status, p_at, p_order_id;
  elsif v_to = v_from - 1 then
    execute format('update orders set status = $1, %I = null where id = $2', v_old || '_at')
      using p_status, p_order_id;
  else
    raise exception 'Can''t move order % from % back to %', p_order_id, v_old, p_status;
  end if;
  return true;
end $$;

create or replace function set_order_status(p_order_id bigint, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform assert_owner();
  perform apply_order_status(p_order_id, p_status);
end $$;

-- Quick entry and direct orders. p_lines: [{"menu_code":"CC001","qty":2}].
-- With no amount, the amount is worked out from the channel's prices.
create or replace function create_order(
  p_channel text,
  p_lines jsonb,
  p_amount_paise integer default null,
  p_external_order_id text default null,
  p_note text default null
) returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_id bigint;
  v_ext text := nullif(trim(p_external_order_id), '');
  v_amount integer := p_amount_paise;
begin
  perform assert_owner();
  if p_channel <> 'direct' and v_ext is null then raise exception 'Enter the % order ID', initcap(p_channel); end if;
  if p_lines is null or jsonb_array_length(p_lines) = 0 then raise exception 'Add at least one item'; end if;
  if v_ext is not null and exists (select 1 from orders where channel = p_channel and external_order_id = v_ext) then
    raise exception '% order % is already entered', initcap(p_channel), v_ext;
  end if;

  insert into orders (channel, external_order_id, note)
  values (p_channel, v_ext, nullif(trim(p_note), ''))
  returning id into v_id;

  insert into order_lines (order_id, menu_code, qty)
  select v_id, x.menu_code, x.qty from jsonb_to_recordset(p_lines) as x(menu_code text, qty integer);

  if v_amount is null then
    select case when bool_and(x.price is not null) then sum(x.price * ol.qty) end into v_amount
    from order_lines ol
    join menu_items m on m.code = ol.menu_code
    cross join lateral (select case p_channel
      when 'direct' then m.direct_price_paise
      when 'swiggy' then m.swiggy_price_paise
      else m.zomato_price_paise end as price) x
    where ol.order_id = v_id;
    if v_amount is null then raise exception 'Enter the order amount: some items have no % price', p_channel; end if;
  end if;
  update orders set amount_paise = v_amount where id = v_id;

  perform order_deduct_stock(v_id);
  return v_id;
end $$;

-- Nightly CSV import. p_orders: [{"external_order_id","ordered_at","amount_paise","status","lines":[...]}].
-- New IDs are inserted (stock deducted unless cancelled). Known IDs only move forward or to cancelled,
-- and their stock is never deducted twice. Returns {inserted, updated, unchanged}.
create or replace function import_orders(p_channel text, p_orders jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  x record;
  v_ext text;
  v_id bigint;
  v_status text;
  v_amount integer;
  v_changed boolean;
  v_inserted integer := 0;
  v_updated integer := 0;
  v_unchanged integer := 0;
begin
  perform assert_owner();
  if p_channel not in ('direct', 'swiggy', 'zomato') then raise exception 'Unknown channel %', p_channel; end if;

  for x in
    select * from jsonb_to_recordset(p_orders)
      as t(external_order_id text, ordered_at timestamptz, amount_paise integer, status text, lines jsonb)
  loop
    v_ext := nullif(trim(x.external_order_id), '');
    if v_ext is null then raise exception 'Every row needs an order ID'; end if;
    if x.status is distinct from 'cancelled' and order_status_rank(x.status) is null then
      raise exception 'Order %: unknown status %', v_ext, x.status;
    end if;

    select id, status, amount_paise into v_id, v_status, v_amount
    from orders where channel = p_channel and external_order_id = v_ext for update;

    if not found then
      insert into orders (channel, external_order_id, ordered_at, amount_paise, status, source)
      values (p_channel, v_ext, coalesce(x.ordered_at, now()), x.amount_paise, x.status, 'import')
      returning id into v_id;
      if x.status <> 'new' then
        execute format('update orders set %I = ordered_at where id = $1', x.status || '_at') using v_id;
      end if;
      insert into order_lines (order_id, menu_code, qty)
      select v_id, l.menu_code, l.qty from jsonb_to_recordset(x.lines) as l(menu_code text, qty integer);
      if x.status <> 'cancelled' then perform order_deduct_stock(v_id); end if;
      v_inserted := v_inserted + 1;
    else
      v_changed := false;
      if x.amount_paise is not null and x.amount_paise is distinct from v_amount then
        update orders set amount_paise = x.amount_paise where id = v_id;
        v_changed := true;
      end if;
      if x.status <> v_status and v_status not in ('delivered', 'cancelled')
         and (x.status = 'cancelled' or order_status_rank(x.status) > order_status_rank(v_status)) then
        perform apply_order_status(v_id, x.status);
        v_changed := true;
      end if;
      if v_changed then v_updated := v_updated + 1; else v_unchanged := v_unchanged + 1; end if;
    end if;
  end loop;

  return jsonb_build_object('inserted', v_inserted, 'updated', v_updated, 'unchanged', v_unchanged);
end $$;

-- ── Grants ───────────────────────────────────────────────────────────────────

grant update (min_portions, sla_minutes) on settings to authenticated;

revoke execute on function has_owner_role(), is_owner(), fresh_password_login(), unlock_session(),
  pin_status(), set_owner_pin(text), unlock_with_pin(text), lock_owner(),
  order_status_rank(text), order_deduct_stock(bigint), order_restore_stock(bigint),
  apply_order_status(bigint, text, timestamptz), set_order_status(bigint, text),
  create_order(text, jsonb, integer, text, text), import_orders(text, jsonb)
  from public, anon, authenticated;
grant execute on function is_owner(), pin_status(), set_owner_pin(text), unlock_with_pin(text), lock_owner(),
  set_order_status(bigint, text), create_order(text, jsonb, integer, text, text), import_orders(text, jsonb)
  to authenticated;
