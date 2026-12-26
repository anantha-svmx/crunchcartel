-- DUMMY feedback for trying the weekly summary. Run supabase/samples/dummy_sales.sql FIRST: this adds ratings
-- to those orders (23 Nov – 20 Dec 2026). Same numbers every run. No phone numbers.
--
-- Every dummy row has name = '[dummy]' (a column the real form no longer fills), so the clean-up is exact.
-- Rows are written straight into the tables, so ratings of 2 or less do raise the low-rating alerts, as in real use.
--
-- The story hidden in the data (so the summary has something to find):
--   * Loaded Fries: fine for three weeks, then in the week of 14 Dec the fries arrive soggy, mostly on Swiggy
--   * Zomato orders arrive cold from 7 Dec on
--   * Chicken Wings: "only 4 wings for the price", all four weeks (portion)
--   * Chicken Momos: gravy leaks in the week of 7 – 13 Dec (packaging)
--   * One 1-star "found a hair" on 18 Dec (the urgent, food-safety case)
--
-- Supabase: SQL Editor → paste → Run.

do $$
declare
  o record;
  v_hair boolean := false;
  v_forced boolean;
  v_soggy boolean; v_cold boolean; v_small boolean; v_leak boolean;
  r_taste integer; r_crisp integer; r_temp integer; r_pack integer; r_port integer; v_overall integer;
  v_msg text;
  v_source text;
  v_aspects boolean;
  c_happy text[] := array['loved it', 'crispy and hot, great', 'tasty, will order again', 'good portion and good taste'];
  -- A rating around a mean, whole stars from 1 to 5.
  -- (inline below: greatest(1, least(5, round(mean + (random() + random() - 1) * 1.2))))
begin
  if exists (select 1 from feedback where name = '[dummy]') then
    raise exception 'Dummy feedback is already loaded. Run the clean-up line first to reload it.';
  end if;
  if not exists (select 1 from orders where note = '[dummy]') then
    raise exception 'Load supabase/samples/dummy_sales.sql first: this adds ratings to those orders.';
  end if;
  perform setseed(0.7);

  for o in
    select ord.id, ord.channel, ord.ordered_at,
           (ord.ordered_at at time zone 'Asia/Kolkata')::date as day,
           array(select menu_code from order_lines where order_id = ord.id) as codes
    from orders ord
    where ord.note = '[dummy]' and ord.status = 'delivered'
    order by ord.id
  loop
    v_forced := false;
    if o.day = date '2026-12-18' and not v_hair then
      v_hair := true;
      v_forced := true;
    end if;

    v_soggy := o.day >= date '2026-12-14' and 'CC010' = any(o.codes) and random() < 0.75;
    v_cold  := o.channel = 'zomato' and o.day >= date '2026-12-07' and random() < 0.5;
    v_small := 'CC007' = any(o.codes) and random() < 0.6;
    v_leak  := 'CC017' = any(o.codes) and o.day between date '2026-12-07' and date '2026-12-13' and random() < 0.7;

    -- About half of the delivered orders leave feedback, and unhappy customers answer far more often.
    continue when not v_forced and random() > case when v_soggy or v_cold or v_small or v_leak then 0.9 else 0.5 end;

    r_taste := greatest(1, least(5, round(4.6 + (random() + random() - 1) * 1.0)::integer));
    r_crisp := greatest(1, least(5, round(case when v_soggy then 1.6 else 4.5 end + (random() + random() - 1) * 1.2)::integer));
    r_temp  := greatest(1, least(5, round(case when v_cold  then 1.6 else 4.5 end + (random() + random() - 1) * 1.2)::integer));
    r_pack  := greatest(1, least(5, round(case when v_leak  then 1.4 else 4.6 end + (random() + random() - 1) * 1.2)::integer));
    r_port  := greatest(1, least(5, round(case when v_small then 1.9 else 4.5 end + (random() + random() - 1) * 1.2)::integer));

    -- Overall is half the average and half the worst thing: one bad aspect drags the whole rating down.
    v_overall := greatest(1, least(5, round(
      0.5 * (0.35 * r_taste + 0.2 * r_crisp + 0.2 * r_temp + 0.1 * r_pack + 0.15 * r_port)
      + 0.5 * least(r_taste, r_crisp, r_temp, r_pack, r_port)
      + (random() - 0.5) * 0.3)::integer));

    v_msg := case
      when v_forced then 'found a hair in the food, very unhappy'
      when v_soggy and random() < 0.7 then 'soggy by the time it came'
      when v_cold and random() < 0.7 then 'arrived cold'
      when v_small and random() < 0.6 then 'only 4 wings for the price'
      when v_leak and random() < 0.8 then 'gravy leaked all over the bag'
      when v_overall >= 4 and random() < 0.25 then c_happy[1 + floor(random() * 4)::integer]
      else null end;
    if v_forced then v_overall := 1; end if;

    -- A quarter of partner orders are Swiggy / Zomato reviews typed in by the owner (stars and text only);
    -- the rest came through the QR sticker, and 7 in 10 of those used the quick taps.
    v_source := case when o.channel <> 'direct' and not v_forced and random() < 0.25 then o.channel else 'qr' end;
    v_aspects := v_source = 'qr' and not v_forced and random() < 0.7;

    insert into feedback (name, source, channel, order_id, rating, taste, crispiness, temperature, packaging, portion, message, created_at)
    values ('[dummy]', v_source, o.channel, o.id, v_overall,
            case when v_aspects then r_taste end, case when v_aspects then r_crisp end, case when v_aspects then r_temp end,
            case when v_aspects then r_pack end, case when v_aspects then r_port end,
            v_msg,
            o.ordered_at + interval '45 minutes' + random() * interval '5 hours');
  end loop;
end $$;

-- What was loaded:
select source, count(*) as ratings, round(avg(rating), 2) as average from feedback where name = '[dummy]' group by 1 order by 1;

-- ── Clean-up: remove every dummy rating (select this line and Run). Do it BEFORE removing the dummy orders. ──
-- delete from feedback where name = '[dummy]';
