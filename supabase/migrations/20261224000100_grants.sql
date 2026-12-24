grant usage on schema public to authenticated;

grant select on
  public.categories, public.menu_items, public.ingredients,
  public.recipes, public.channels, public.settings
to authenticated;

grant update on public.menu_items, public.ingredients to authenticated;