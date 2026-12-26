-- DUMMY sales data for trying the Sales Reports: 4 weeks (Mon 23 Nov – Sun 20 Dec 2026) of made-up
-- orders on all three channels, plus Swiggy / Zomato settlements (two of them deliberately off).
--
-- Every dummy row is tagged: orders have note '[dummy]' and settlements a reference starting 'DUMMY-'.
-- Orders are written straight into the tables, so stock is NOT deducted and no alerts are raised.
-- Same numbers every run (fixed random seed). Run it on a test project, or remove it afterwards with
-- the clean-up block at the bottom.
--
-- Supabase: SQL Editor → paste → Run (runs as the database owner, so no owner login is needed).

do $$
declare
  v_day date;
  v_n integer;
  v_i integer;
  v_hour integer;
  v_channel text;
  v_id bigint;
  v_lines integer;
  v_code text;
  v_j integer;
  v_list integer;
  v_amount integer;
  v_status text;
  v_at timestamptz;
  v_seq integer := 0;
  -- Orders per weekday, Monday first.
  c_per_day integer[] := array[12, 11, 13, 14, 20, 26, 24];
  -- Hours 12..21 (open 12 PM – 10 PM): lunch bump, evening peak.
  c_hours integer[] := array[12,12,12,12,13,13,13,13,13,13,14,14,14,15,16,17,17,18,18,18,18,19,19,19,19,19,19,19,
                             20,20,20,20,20,20,20,20,21,21,21,21,21];
  -- Bestsellers twice, so they sell more.
  c_items text[];
begin
  if exists (select 1 from orders where note = '[dummy]') then
    raise exception 'Dummy orders are already loaded. Run the clean-up block first to reload them.';
  end if;
  perform setseed(0.42);

  select array_agg(code order by code) || array_agg(code order by code) filter (where is_bestseller)
  into c_items from menu_items;

  for v_day in select d::date from generate_series(date '2026-11-23', date '2026-12-20', interval '1 day') d loop
    v_n := c_per_day[extract(isodow from v_day)::integer] + floor(random() * 7)::integer - 3;
    for v_i in 1..v_n loop
      v_seq := v_seq + 1;
      v_hour := c_hours[1 + floor(random() * array_length(c_hours, 1))::integer];
      v_at := (v_day + make_time(v_hour, floor(random() * 60)::integer, 0)) at time zone 'Asia/Kolkata';
      v_channel := case when random() < 0.45 then 'swiggy' when random() < 0.65 then 'zomato' else 'direct' end;
      v_status := case when random() < 0.04 then 'cancelled' else 'delivered' end;

      insert into orders (channel, external_order_id, ordered_at, status, source, note, accepted_at, delivered_at, cancelled_at)
      values (v_channel,
              case v_channel when 'direct' then null else 'DUMMY-' || upper(left(v_channel, 2)) || '-' || (100000 + v_seq) end,
              v_at, v_status, 'import', '[dummy]',
              v_at + interval '2 minutes',
              case when v_status = 'delivered' then v_at + interval '35 minutes' end,
              case when v_status = 'cancelled' then v_at + interval '5 minutes' end)
      returning id into v_id;

      v_amount := 0;
      v_lines := 1 + floor(random() * random() * 3)::integer;
      for v_j in 1..v_lines loop
        v_code := c_items[1 + floor(random() * array_length(c_items, 1))::integer];
        insert into order_lines (order_id, menu_code, qty)
        values (v_id, v_code, 1 + floor(random() * random() * 3)::integer)
        on conflict do nothing;
      end loop;

      -- Partners list items ~20% above the direct price; a quarter of partner orders carry a 10% discount.
      select sum(ol.qty * m.benchmark_price_paise) into v_list
      from order_lines ol join menu_items m on m.code = ol.menu_code where ol.order_id = v_id;
      v_amount := case
        when v_channel = 'direct' then v_list
        when random() < 0.25 then round(v_list * 1.2 * 0.9)
        else round(v_list * 1.2) end;
      update orders set amount_paise = v_amount where id = v_id;
    end loop;
  end loop;

  -- Weekly settlements for the first three weeks. Week 4 is left unsettled ("awaiting payout").
  -- Most land within a few rupees of expected; two are deliberately off by more than the tolerance.
  insert into settlements (channel, period_start, period_end, paid_on, amount_paise, reference, note)
  select w.channel, w.ws, w.ws + 6, w.ws + 10,
         coalesce((select sum(r.net_paise) from report_orders r
                   where r.channel = w.channel and r.day between w.ws and w.ws + 6), 0) + w.delta,
         'DUMMY-' || upper(w.channel) || '-' || to_char(w.ws, 'YYYYMMDD'),
         w.note
  from (values
    ('swiggy', date '2026-11-23', -1200, null),
    ('zomato', date '2026-11-23',   800, null),
    ('swiggy', date '2026-11-30', -42000, 'Statement shows an ads deduction we did not expect'),
    ('zomato', date '2026-11-30', -2500, null),
    ('swiggy', date '2026-12-07',     0, null),
    ('zomato', date '2026-12-07', 16500, 'Refund adjustment credited')
  ) as w(channel, ws, delta, note);
end $$;

-- What was loaded:
select channel, count(*) as orders, sum(amount_paise) / 100 as gross_rupees from orders where note = '[dummy]' group by 1;

-- ── Clean-up: remove every dummy row (select these lines and Run) ──
-- delete from settlements where reference like 'DUMMY-%';
-- delete from orders where note = '[dummy]';
