-- Feedback capture and analysis.
--
--   * Each order gets a random feedback_code; the sticker QR is /feedback?o=<code> (not the order
--     number, so links can't be guessed and nobody can rate an order they don't hold).
--   * Customers submit through submit_feedback() only (validated, linked to the order and its items).
--     Anonymous users get no direct access to the table.
--   * A phone number is stored only with consent (enforced by a check) and is wiped after N days.
--   * Ratings of 2 or less raise an alert for the owner.
--   * The owner can type in Swiggy / Zomato ratings and reviews.
--   * Rows for the weekly analysis never include phone numbers.

-- ── 1. A code for each order ─────────────────────────────────────────────────

alter table orders add column feedback_code text not null
  default substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
create unique index orders_feedback_code_key on orders (feedback_code);

-- ── 2. The feedback table, extended ──────────────────────────────────────────

-- The old form said "WhatsApp"; orders call it "direct".
update feedback set channel = 'direct' where channel = 'whatsapp';
alter table feedback drop constraint feedback_channel_check;
alter table feedback add constraint feedback_channel_check check (channel in ('direct', 'swiggy', 'zomato', 'other'));

-- A comment is optional now (a tap-only rating is still useful).
alter table feedback alter column message drop not null;
alter table feedback drop constraint feedback_message_check;
alter table feedback add constraint feedback_message_check check (message is null or char_length(message) between 1 and 1000);

alter table feedback
  add column order_id bigint references orders(id) on delete set null,
  add column source text not null default 'website' check (source in ('qr', 'website', 'swiggy', 'zomato')),
  add column taste smallint check (taste between 1 and 5),
  add column crispiness smallint check (crispiness between 1 and 5),
  add column temperature smallint check (temperature between 1 and 5), -- on arrival
  add column packaging smallint check (packaging between 1 and 5),
  add column portion smallint check (portion between 1 and 5),
  add column phone_consent boolean not null default false,
  add column coupon_sent_at timestamptz;

-- Numbers collected under the old form's notice ("to reply to this message") count as agreed.
update feedback set phone_consent = true where phone is not null;
alter table feedback add constraint feedback_phone_needs_consent check (phone is null or phone_consent);

comment on column feedback.name is 'No longer collected (minimal personal data). Old rows may still have one.';
comment on column feedback.phone is 'Only with phone_consent. Wiped after the retention period by purge_feedback_phones().';
comment on column feedback.created_at is 'When the customer gave the feedback. For Swiggy / Zomato reviews typed in later: the review date.';

-- One rating per order from each source (a QR scan and a Swiggy review of the same order can both exist).
create unique index feedback_one_per_order on feedback (order_id, source) where order_id is not null;
create index feedback_created on feedback (created_at desc);

-- Which items a rating is about: copied from the order, or picked by the owner for a partner review.
create table feedback_items (
  feedback_id uuid not null references feedback(id) on delete cascade,
  menu_code text not null references menu_items(code),
  primary key (feedback_id, menu_code)
);

alter table feedback_items enable row level security;
create policy owner_read on feedback_items for select to authenticated using (is_owner());

-- The offer the owner sends to people who leave a number, e.g. "10% off your next WhatsApp order: CRUNCH10".
alter table settings add column coupon_note text check (char_length(coupon_note) <= 300);

-- ── 3. Who can do what ───────────────────────────────────────────────────────

-- Customers no longer insert directly: submit_feedback() does it.
drop policy anyone_insert on feedback;
create policy owner_update on feedback for update to authenticated using (is_owner()) with check (is_owner());
revoke all on feedback from anon, authenticated;
revoke all on feedback_items from anon, authenticated;
grant select, delete on feedback to authenticated;
grant update (coupon_sent_at) on feedback to authenticated;
grant select on feedback_items to authenticated;
grant update (coupon_note) on settings to authenticated;

alter publication supabase_realtime add table feedback;

-- ── 4. Alerts: a new kind for low ratings ────────────────────────────────────

alter table alerts add column feedback_id uuid references feedback(id) on delete cascade;
alter table alerts drop constraint alerts_kind_check;
alter table alerts add constraint alerts_kind_check check (kind in ('item_off', 'item_on', 'low_stock', 'low_rating'));
alter table alerts drop constraint alerts_check;
alter table alerts drop constraint alerts_check1;
alter table alerts add constraint alerts_target_check check (
  case kind
    when 'low_stock' then ingredient_code is not null and menu_code is null and feedback_id is null
    when 'low_rating' then feedback_id is not null and ingredient_code is null and menu_code is null
    else menu_code is not null and ingredient_code is null and feedback_id is null
  end
);

-- The two-platform checklist closes item alerts only.
create or replace function alerts_autoresolve() returns trigger language plpgsql as $$
begin
  if new.kind in ('item_off', 'item_on') and new.resolved_at is null and new.swiggy_done and new.zomato_done then
    new.resolved_at := now();
    new.resolution := 'done';
  end if;
  return new;
end $$;

-- ── 5. After each rating: link the items, and alert on 2 or less ─────────────

create or replace function feedback_after_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_ref text;
  v_where text;
begin
  if new.order_id is not null then
    insert into feedback_items (feedback_id, menu_code)
    select new.id, menu_code from order_lines where order_id = new.order_id
    on conflict do nothing;
    select external_order_id into v_ref from orders where id = new.order_id;
  end if;

  if new.rating <= 2 then
    v_where := case new.channel when 'direct' then 'WhatsApp' when 'other' then null else initcap(new.channel) end;
    insert into alerts (kind, feedback_id, message)
    values (
      'low_rating',
      new.id,
      new.rating || '-star feedback' || coalesce(' on ' || v_where, '') || coalesce(' (order ' || v_ref || ')', '')
        || coalesce(': "' || left(new.message, 120) || '"', '')
    );
  end if;
  return null;
end $$;

create trigger feedback_after_insert after insert on feedback
  for each row execute function feedback_after_insert();

-- ── 6. Customer submission (the only way in for the public) ──────────────────

create or replace function submit_feedback(
  p_code text default null,
  p_rating integer default null,
  p_taste integer default null,
  p_crispiness integer default null,
  p_temperature integer default null,
  p_packaging integer default null,
  p_portion integer default null,
  p_message text default null,
  p_phone text default null,
  p_consent boolean default false,
  p_channel text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_order orders%rowtype;
  v_source text := 'website';
  v_channel text;
  v_phone text := nullif(trim(p_phone), '');
  v_id uuid;
begin
  if p_rating is null or p_rating not between 1 and 5 then raise exception 'Pick an overall rating from 1 to 5'; end if;
  if v_phone is not null then
    if not coalesce(p_consent, false) then raise exception 'Tick the box to let us keep your number'; end if;
    if v_phone !~ '^[6-9][0-9]{9}$' then raise exception 'Use a 10-digit mobile number'; end if;
  end if;

  if nullif(trim(p_code), '') is not null then
    select * into v_order from orders where feedback_code = lower(trim(p_code));
    if found then
      if exists (select 1 from feedback where order_id = v_order.id and source = 'qr') then
        return jsonb_build_object('duplicate', true);
      end if;
      v_source := 'qr';
      v_channel := v_order.channel;
    end if; -- an unknown code is treated as plain website feedback
  end if;

  if v_source = 'website' then
    -- Public endpoint without an order code: cap the flood.
    if (select count(*) from feedback where source = 'website' and created_at > now() - interval '1 hour') >= 30 then
      raise exception 'Too many messages right now. Try again later.';
    end if;
    v_channel := case when p_channel in ('direct', 'swiggy', 'zomato', 'other') then p_channel end;
  end if;

  insert into feedback (source, channel, order_id, rating, taste, crispiness, temperature, packaging, portion,
                        message, phone, phone_consent)
  values (v_source, v_channel, case when v_source = 'qr' then v_order.id end, p_rating, p_taste, p_crispiness,
          p_temperature, p_packaging, p_portion, nullif(trim(p_message), ''), v_phone, v_phone is not null)
  returning id into v_id;

  -- Goes back to our server (for the instant alert), never to the browser.
  return jsonb_build_object(
    'id', v_id,
    'rating', p_rating,
    'source', v_source,
    'channel', v_channel,
    'has_phone', v_phone is not null,
    'order_ref', v_order.external_order_id,
    'items', coalesce((select jsonb_agg(m.name order by m.code)
                       from feedback_items fi join menu_items m on m.code = fi.menu_code
                       where fi.feedback_id = v_id), '[]'::jsonb)
  );
end $$;

-- ── 7. Owner: type in a Swiggy / Zomato rating and review ───────────────────

create or replace function add_partner_review(
  p_channel text,
  p_rating integer,
  p_message text default null,
  p_date date default null,
  p_external_order_id text default null,
  p_items text[] default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_ext text := nullif(trim(p_external_order_id), '');
  v_order_id bigint;
  v_id uuid;
begin
  perform assert_owner();
  if p_channel not in ('swiggy', 'zomato') then raise exception 'Choose Swiggy or Zomato'; end if;
  if p_rating is null or p_rating not between 1 and 5 then raise exception 'The rating must be 1 to 5'; end if;

  if v_ext is not null then
    -- An order we haven't entered is fine: the review still counts for the platform.
    select id into v_order_id from orders where channel = p_channel and external_order_id = v_ext;
    if v_order_id is not null and exists (select 1 from feedback where order_id = v_order_id and source = p_channel) then
      raise exception '% review for order % is already entered', initcap(p_channel), v_ext;
    end if;
  end if;

  insert into feedback (source, channel, order_id, rating, message, created_at)
  values (p_channel, p_channel, v_order_id, p_rating, nullif(trim(p_message), ''),
          case when p_date is null then now() else least(now(), (p_date + time '12:00') at time zone 'Asia/Kolkata') end)
  returning id into v_id;

  -- Items come from the order when we have it (trigger); otherwise the ones the owner picked.
  if v_order_id is null and p_items is not null then
    insert into feedback_items (feedback_id, menu_code)
    select v_id, c from unnest(p_items) as c on conflict do nothing;
  end if;
  return v_id;
end $$;

-- ── 8. Rows for the weekly analysis (no phone numbers) ───────────────────────

create or replace function feedback_rows_data(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', f.id,
    'created_at', f.created_at,
    'day', (f.created_at at time zone 'Asia/Kolkata')::date,
    'source', f.source,
    'channel', f.channel,
    'rating', f.rating,
    'taste', f.taste,
    'crispiness', f.crispiness,
    'temperature', f.temperature,
    'packaging', f.packaging,
    'portion', f.portion,
    'message', f.message,
    'items', coalesce((select jsonb_agg(jsonb_build_object('code', m.code, 'name', m.name) order by m.code)
                       from feedback_items fi join menu_items m on m.code = fi.menu_code
                       where fi.feedback_id = f.id), '[]'::jsonb)
  ) order by f.created_at), '[]'::jsonb)
  from feedback f
  where (f.created_at at time zone 'Asia/Kolkata')::date between p_from and p_to
$$;

create or replace function feedback_rows(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform assert_owner();
  return feedback_rows_data(p_from, p_to);
end $$;

-- ── 9. The weekly job (own narrow key, as for the daily summary) ─────────────

create or replace function check_job_key(p_key text) returns void
language plpgsql stable security definer set search_path = public, extensions as $$
declare
  v_hash text;
begin
  select key_hash into v_hash from report_job_key where id = 1;
  if v_hash is null or p_key is null or char_length(p_key) < 32 or crypt(p_key, v_hash) <> v_hash then
    raise exception 'Invalid report job key';
  end if;
end $$;

create or replace function feedback_rows_for_job(p_key text, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform check_job_key(p_key);
  return feedback_rows_data(p_from, p_to);
end $$;

-- Wipes phone numbers older than p_days. Returns how many were wiped.
create or replace function purge_feedback_phones_data(p_days integer) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_n integer;
begin
  if p_days is null or p_days not between 1 and 365 then raise exception 'p_days must be 1 to 365'; end if;
  update feedback set phone = null, phone_consent = false
  where phone is not null and created_at < now() - make_interval(days => p_days);
  get diagnostics v_n = row_count;
  return v_n;
end $$;

create or replace function purge_feedback_phones_for_job(p_key text, p_days integer default 30) returns integer
language plpgsql security definer set search_path = public as $$
begin
  perform check_job_key(p_key);
  return purge_feedback_phones_data(p_days);
end $$;

-- ── 10. Function permissions ─────────────────────────────────────────────────

revoke execute on function feedback_after_insert(), submit_feedback(text, integer, integer, integer, integer, integer, integer, text, text, boolean, text),
  add_partner_review(text, integer, text, date, text, text[]), feedback_rows_data(date, date), feedback_rows(date, date),
  check_job_key(text), feedback_rows_for_job(text, date, date), purge_feedback_phones_data(integer),
  purge_feedback_phones_for_job(text, integer) from public, anon, authenticated;

grant execute on function submit_feedback(text, integer, integer, integer, integer, integer, integer, text, text, boolean, text) to anon, authenticated;
grant execute on function add_partner_review(text, integer, text, date, text, text[]), feedback_rows(date, date) to authenticated;
grant execute on function feedback_rows_for_job(text, date, date), purge_feedback_phones_for_job(text, integer) to anon;
