-- Public website: menu display fields, a read-only public view, and a feedback inbox.

alter table categories add column sort_order integer not null default 0;

alter table menu_items
  add column description text check (char_length(description) <= 160),
  add column is_veg boolean not null default false, -- false shows the non-veg mark: the safe default until confirmed
  add column allergens text,                         -- e.g. 'gluten, egg, milk'; null shows "ask us"
  add column is_active boolean not null default false,
  add column is_sold_out boolean not null default false,
  add column is_bestseller boolean not null default false,
  add column photo_url text,                         -- public URL, e.g. Supabase Storage; our own photos only
  add column sort_order integer not null default 0;

-- The site reads this view with the anon key. It runs with the owner's rights, so anon never
-- touches menu_items (costs, benchmark prices) and sees only active items that have a price.
create view public_menu with (security_invoker = false) as
select
  m.code,
  m.name,
  c.name        as category,
  c.sort_order  as category_sort,
  m.sort_order,
  m.description,
  m.is_veg,
  m.portion,
  m.allergens,
  m.direct_price_paise as price_paise,
  m.is_sold_out,
  m.is_bestseller,
  m.photo_url
from menu_items m
join categories c on c.id = m.category_id
where m.is_active and m.direct_price_paise is not null;

comment on view public_menu is
  'Public website menu. Owner-rights view on purpose: exposes only these columns of active, priced items.';

grant usage on schema public to anon;
revoke all on public_menu from anon, authenticated;
grant select on public_menu to anon, authenticated;

create table feedback (
  id uuid primary key default gen_random_uuid(),
  name text check (char_length(name) <= 80),
  phone text check (phone ~ '^[0-9]{10}$'),
  channel text check (channel in ('whatsapp', 'swiggy', 'zomato', 'other')),
  rating smallint not null check (rating between 1 and 5),
  message text not null check (char_length(message) between 5 and 1000),
  created_at timestamptz not null default now()
);

alter table feedback enable row level security;

-- Anyone can send feedback; nobody but the owner can read it.
create policy anyone_insert on feedback for insert to anon, authenticated
  with check (rating between 1 and 5);
create policy owner_read on feedback for select to authenticated
  using ((auth.jwt()->'app_metadata'->>'role') = 'owner');
create policy owner_delete on feedback for delete to authenticated
  using ((auth.jwt()->'app_metadata'->>'role') = 'owner');

revoke all on feedback from anon, authenticated;
grant insert (name, phone, channel, rating, message) on feedback to anon, authenticated;
grant select, delete on feedback to authenticated;
