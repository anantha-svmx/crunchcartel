-- Sales reports: fees and costs stamped on each order, settlements for payout reconciliation,
-- report views, and the daily summary used by the WhatsApp / email job (with its own narrow key).
--
-- Money is in paise. Report days, weeks and hours are in IST (Asia/Kolkata), whatever the server's time zone.
-- Cancelled orders are left out of every sales figure (they are counted separately).

-- ── Settings ─────────────────────────────────────────────────────────────────

-- RECON_TOL: a settlement is flagged when it is off by more than this (default Rs 50).
alter table settings add column recon_tol_paise integer not null default 5000 check (recon_tol_paise >= 0);

-- ── Item cost, as the Costing screen works it out (lib/costing.ts costItem) ──

-- Food cost incl. wastage. Null when a non-minor ingredient has no price, pack size or recipe qty.
create or replace function item_food_cost_paise(p_code text) returns numeric
language sql stable set search_path = public as $$
  select case
    when bool_or(r.menu_code is not null and i.code is null) then null
    when bool_or(i.code is not null and not i.is_minor
                 and (i.pack_price_paise is null or i.pack_qty is null or r.qty is null)) then null
    else coalesce(sum(r.qty * i.pack_price_paise / i.pack_qty)
                    filter (where i.pack_price_paise is not null and i.pack_qty is not null and r.qty is not null), 0)
         * (1 + max(s.wastage_bps) / 10000.0)
  end
  from settings s
  left join recipes r on r.menu_code = p_code
  left join ingredients i on i.code = r.ingredient_code
$$;

-- Cost of one portion as sold: food + packaging + utilities. Null when the food cost is unknown.
create or replace function item_unit_cost_paise(p_code text) returns integer
language sql stable set search_path = public as $$
  select round(item_food_cost_paise(p_code) + s.packaging_paise + s.utilities_paise)::integer from settings s
$$;

-- ── Stamped on each order, so old reports don't change when prices or rates do ──

alter table orders
  add column commission_paise integer check (commission_paise >= 0), -- platform commission incl. GST on it
  add column gateway_paise integer check (gateway_paise >= 0);       -- payment gateway fee

alter table order_lines
  add column list_price_paise integer check (list_price_paise >= 0), -- channel menu price when ordered
  add column unit_cost_paise integer check (unit_cost_paise >= 0);   -- null = recipe not fully costed then

create or replace function orders_stamp_fees() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_comm integer;
  v_gw integer;
  v_gst integer;
begin
  select c.commission_bps, c.gateway_bps, s.commission_gst_bps into v_comm, v_gw, v_gst
  from channels c cross join settings s where c.code = new.channel;
  new.commission_paise := round(new.amount_paise::numeric * v_comm * (10000 + v_gst) / 1e8);
  new.gateway_paise := round(new.amount_paise::numeric * v_gw / 1e4);
  return new;
end $$;

create trigger orders_stamp_fees before insert or update of amount_paise, channel on orders
  for each row execute function orders_stamp_fees();

create or replace function order_lines_stamp() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  select coalesce(case o.channel
           when 'direct' then m.direct_price_paise
           when 'swiggy' then m.swiggy_price_paise
           else m.zomato_price_paise end, m.benchmark_price_paise)
  into new.list_price_paise
  from orders o join menu_items m on m.code = new.menu_code
  where o.id = new.order_id;
  new.unit_cost_paise := item_unit_cost_paise(new.menu_code);
  return new;
end $$;

create trigger order_lines_stamp before insert on order_lines
  for each row execute function order_lines_stamp();

-- Existing orders: stamp them with today's rates and costs (the best we know).
update orders set amount_paise = amount_paise;
update order_lines ol set
  list_price_paise = coalesce(case o.channel
    when 'direct' then m.direct_price_paise
    when 'swiggy' then m.swiggy_price_paise
    else m.zomato_price_paise end, m.benchmark_price_paise),
  unit_cost_paise = item_unit_cost_paise(ol.menu_code)
from orders o, menu_items m
where o.id = ol.order_id and m.code = ol.menu_code;

-- ── Settlements: what Swiggy / Zomato actually paid, typed in from their statements ──

create table settlements (
  id bigint generated always as identity primary key,
  channel text not null references channels(code) check (channel in ('swiggy', 'zomato')),
  period_start date not null, -- order days covered by the statement, inclusive
  period_end date not null,
  paid_on date,
  amount_paise integer not null, -- can be negative after adjustments
  reference text check (char_length(reference) <= 100), -- UTR / statement number
  note text check (char_length(note) <= 500),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (period_end >= period_start),
  check (period_end - period_start <= 62)
);

-- Two statements covering the same day would count those orders twice.
create or replace function settlements_no_overlap() returns trigger
language plpgsql set search_path = public as $$
begin
  if exists (
    select 1 from settlements s
    where s.channel = new.channel and s.id is distinct from new.id
      and daterange(s.period_start, s.period_end, '[]') && daterange(new.period_start, new.period_end, '[]')
  ) then
    raise exception 'A % settlement already covers some of these days', initcap(new.channel);
  end if;
  return new;
end $$;

create trigger settlements_no_overlap before insert or update on settlements
  for each row execute function settlements_no_overlap();
create trigger settlements_updated before update on settlements
  for each row execute function set_updated_at();

alter table settlements enable row level security;
create policy owner_all on settlements for all to authenticated using (is_owner()) with check (is_owner());
alter publication supabase_realtime add table settlements;

-- ── Report views (security_invoker: the owner-only rules on the tables apply) ──

-- One row per order that counts as a sale.
create view report_orders with (security_invoker = true) as
select
  o.id,
  o.channel,
  o.external_order_id,
  o.status,
  o.ordered_at,
  (o.ordered_at at time zone 'Asia/Kolkata')::date as day,
  extract(isodow from o.ordered_at at time zone 'Asia/Kolkata')::integer as weekday, -- 1 = Monday
  extract(hour from o.ordered_at at time zone 'Asia/Kolkata')::integer as hour,
  coalesce(o.amount_paise, 0) as gross_paise,
  coalesce(o.commission_paise, 0) as commission_paise,
  coalesce(o.gateway_paise, 0) as gateway_paise,
  coalesce(o.amount_paise, 0) - coalesce(o.commission_paise, 0) - coalesce(o.gateway_paise, 0) as net_paise,
  o.amount_paise is null as amount_missing
from orders o
where o.status <> 'cancelled';

-- One row per item line. The order's amount (after any discount) is shared across its lines
-- in proportion to their menu value, and so are the fees.
create view report_item_lines with (security_invoker = true) as
with l as (
  select ol.*,
    case when sum(ol.qty * ol.list_price_paise) over w > 0
      then (ol.qty * ol.list_price_paise)::numeric / sum(ol.qty * ol.list_price_paise) over w
      else 1.0 / count(*) over w end as share
  from order_lines ol
  window w as (partition by ol.order_id)
)
select
  r.id as order_id,
  r.day,
  r.channel,
  l.menu_code,
  m.name,
  l.qty,
  r.gross_paise * l.share as gross_paise,
  (r.commission_paise + r.gateway_paise) * l.share as fees_paise,
  r.net_paise * l.share as net_paise,
  l.qty * l.unit_cost_paise as cost_paise -- null when not costed
from l
join report_orders r on r.id = l.order_id
join menu_items m on m.code = l.menu_code;

-- Daily / weekly (Monday start) / monthly sales by channel.
create view report_sales_daily with (security_invoker = true) as
select day as period_start, channel,
  count(*)::integer as orders,
  sum(gross_paise)::bigint as gross_paise,
  sum(commission_paise)::bigint as commission_paise,
  sum(gateway_paise)::bigint as gateway_paise,
  sum(net_paise)::bigint as net_paise,
  round(avg(gross_paise) filter (where not amount_missing))::integer as aov_paise
from report_orders
group by 1, 2;

create view report_sales_weekly with (security_invoker = true) as
select date_trunc('week', day)::date as period_start, channel,
  count(*)::integer as orders,
  sum(gross_paise)::bigint as gross_paise,
  sum(commission_paise)::bigint as commission_paise,
  sum(gateway_paise)::bigint as gateway_paise,
  sum(net_paise)::bigint as net_paise,
  round(avg(gross_paise) filter (where not amount_missing))::integer as aov_paise
from report_orders
group by 1, 2;

create view report_sales_monthly with (security_invoker = true) as
select date_trunc('month', day)::date as period_start, channel,
  count(*)::integer as orders,
  sum(gross_paise)::bigint as gross_paise,
  sum(commission_paise)::bigint as commission_paise,
  sum(gateway_paise)::bigint as gateway_paise,
  sum(net_paise)::bigint as net_paise,
  round(avg(gross_paise) filter (where not amount_missing))::integer as aov_paise
from report_orders
group by 1, 2;

-- Settlements against what we expected them to pay: our net for those days (sales − commission − fees).
create view report_settlements with (security_invoker = true) as
select
  s.id, s.channel, s.period_start, s.period_end, s.paid_on, s.reference, s.note,
  s.amount_paise as actual_paise,
  coalesce(e.orders, 0) as orders,
  coalesce(e.expected, 0) as expected_paise,
  s.amount_paise - coalesce(e.expected, 0) as diff_paise,
  abs(s.amount_paise - coalesce(e.expected, 0)) > st.recon_tol_paise as flagged
from settlements s
cross join settings st
left join lateral (
  select count(*)::integer as orders, sum(r.net_paise)::bigint as expected
  from report_orders r
  where r.channel = s.channel and r.day between s.period_start and s.period_end
) e on true;

-- Partner order days no statement covers yet: money still to come.
create view report_unsettled with (security_invoker = true) as
select r.day, r.channel, count(*)::integer as orders, sum(r.net_paise)::bigint as expected_paise
from report_orders r
where r.channel in ('swiggy', 'zomato')
  and not exists (select 1 from settlements s
                  where s.channel = r.channel and r.day between s.period_start and s.period_end)
group by 1, 2;

-- ── Report functions: one date range in, rows out (the screen and the exports use these) ──

create or replace function report_sales(p_from date, p_to date, p_grain text default 'day')
returns table (period_start date, channel text, orders integer, gross_paise bigint, commission_paise bigint,
               gateway_paise bigint, net_paise bigint, aov_paise integer)
language sql stable set search_path = public as $$
  select date_trunc(case p_grain when 'week' then 'week' when 'month' then 'month' else 'day' end, r.day)::date,
    r.channel,
    count(*)::integer,
    sum(r.gross_paise)::bigint,
    sum(r.commission_paise)::bigint,
    sum(r.gateway_paise)::bigint,
    sum(r.net_paise)::bigint,
    round(avg(r.gross_paise) filter (where not r.amount_missing))::integer
  from report_orders r
  where r.day between p_from and p_to
  group by 1, 2
  order by 1, 2
$$;

create or replace function report_items(p_from date, p_to date)
returns table (menu_code text, name text, channel text, qty integer, gross_paise bigint, fees_paise bigint,
               net_paise bigint, cost_paise bigint, margin_paise bigint, uncosted_qty integer)
language sql stable set search_path = public as $$
  select l.menu_code, l.name, l.channel,
    sum(l.qty)::integer,
    round(sum(l.gross_paise))::bigint,
    round(sum(l.fees_paise))::bigint,
    round(sum(l.net_paise))::bigint,
    sum(l.cost_paise)::bigint,
    -- Margin only when every portion sold had a cost.
    case when bool_and(l.cost_paise is not null) then round(sum(l.net_paise) - sum(l.cost_paise))::bigint end,
    coalesce(sum(l.qty) filter (where l.cost_paise is null), 0)::integer
  from report_item_lines l
  where l.day between p_from and p_to
  group by 1, 2, 3
  order by 5 desc
$$;

create or replace function report_heatmap(p_from date, p_to date)
returns table (weekday integer, hour integer, channel text, orders integer, gross_paise bigint)
language sql stable set search_path = public as $$
  select r.weekday, r.hour, r.channel, count(*)::integer, sum(r.gross_paise)::bigint
  from report_orders r
  where r.day between p_from and p_to
  group by 1, 2, 3
  order by 1, 2, 3
$$;

create or replace function report_settlements_in(p_from date, p_to date)
returns setof report_settlements
language sql stable set search_path = public as $$
  select * from report_settlements
  where period_end >= p_from and period_start <= p_to
  order by period_start desc, channel
$$;

-- ── Daily summary for the WhatsApp / email job (and the preview on the Reports screen) ──
--
-- The nightly job does NOT get the service_role key (that would open the whole database if it leaked).
-- It gets its own random key, REPORT_JOB_KEY, which the owner creates on the Reports screen. Only its
-- bcrypt hash is stored, and the only thing it can do is read the daily summary.

create table report_job_key (
  id integer primary key default 1 check (id = 1),
  key_hash text not null,
  created_at timestamptz not null default now()
);
alter table report_job_key enable row level security; -- no policies: reachable only through the functions below

create or replace function daily_summary_data(p_day date) returns jsonb
language sql stable security definer set search_path = public as $$
  with
  day_orders as (select * from report_orders where day = p_day),
  by_channel as (
    select channel, count(*)::integer as orders, sum(gross_paise)::bigint as gross_paise,
      sum(commission_paise + gateway_paise)::bigint as fees_paise, sum(net_paise)::bigint as net_paise
    from day_orders group by channel
  ),
  top_items as (
    select name, sum(qty)::integer as qty from report_item_lines where day = p_day
    group by name order by 2 desc, 1 limit 3
  ),
  peak as (select hour, count(*) as n from day_orders group by hour order by 2 desc, 1 limit 1)
  select jsonb_build_object(
    'day', p_day,
    'orders', (select count(*) from day_orders),
    'gross_paise', (select coalesce(sum(gross_paise), 0) from day_orders),
    'fees_paise', (select coalesce(sum(commission_paise + gateway_paise), 0) from day_orders),
    'net_paise', (select coalesce(sum(net_paise), 0) from day_orders),
    'amount_missing', (select count(*) from day_orders where amount_missing),
    'cancelled', (select count(*) from orders o
                  where (o.ordered_at at time zone 'Asia/Kolkata')::date = p_day and o.status = 'cancelled'),
    'same_day_last_week_gross_paise', (select coalesce(sum(gross_paise), 0) from report_orders where day = p_day - 7),
    'channels', coalesce((select jsonb_agg(to_jsonb(c) order by c.gross_paise desc) from by_channel c), '[]'::jsonb),
    'top_items', coalesce((select jsonb_agg(to_jsonb(t)) from top_items t), '[]'::jsonb),
    'peak_hour', (select hour from peak),
    'flagged_settlements', (select count(*) from report_settlements where flagged and period_end >= p_day - 30),
    'low_stock', (select count(*) from ingredients where is_low),
    'items_off', (select count(*) from menu_items where is_active and is_sold_out)
  )
$$;

-- Owner preview on the Reports screen.
create or replace function daily_summary(p_day date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform assert_owner();
  return daily_summary_data(p_day);
end $$;

-- The nightly job (no login): needs REPORT_JOB_KEY.
create or replace function daily_summary_for_job(p_key text, p_day date) returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
declare
  v_hash text;
begin
  select key_hash into v_hash from report_job_key where id = 1;
  if v_hash is null or p_key is null or char_length(p_key) < 32 or crypt(p_key, v_hash) <> v_hash then
    raise exception 'Invalid report job key';
  end if;
  return daily_summary_data(p_day);
end $$;

-- Owner creates (or replaces) the job key. Returns it once; only the hash is kept.
create or replace function new_report_job_key() returns text
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_key text := encode(gen_random_bytes(24), 'hex');
begin
  perform assert_owner();
  insert into report_job_key (id, key_hash) values (1, crypt(v_key, gen_salt('bf', 8)))
  on conflict (id) do update set key_hash = excluded.key_hash, created_at = now();
  return v_key;
end $$;

create or replace function report_job_key_created() returns timestamptz
language plpgsql stable security definer set search_path = public as $$
begin
  perform assert_owner();
  return (select created_at from report_job_key where id = 1);
end $$;

-- ── Grants ───────────────────────────────────────────────────────────────────

grant update (recon_tol_paise) on settings to authenticated;
grant select, insert, update, delete on settlements to authenticated;
grant select on report_orders, report_item_lines, report_sales_daily, report_sales_weekly, report_sales_monthly,
  report_settlements, report_unsettled to authenticated;

revoke execute on function item_food_cost_paise(text), item_unit_cost_paise(text), orders_stamp_fees(),
  order_lines_stamp(), settlements_no_overlap(), daily_summary_data(date), daily_summary(date),
  daily_summary_for_job(text, date), new_report_job_key(), report_job_key_created() from public, anon, authenticated;
revoke execute on function report_sales(date, date, text), report_items(date, date), report_heatmap(date, date),
  report_settlements_in(date, date) from public, anon;
grant execute on function report_sales(date, date, text), report_items(date, date), report_heatmap(date, date),
  report_settlements_in(date, date), daily_summary(date), new_report_job_key(), report_job_key_created() to authenticated;
grant execute on function daily_summary_for_job(text, date) to anon;
