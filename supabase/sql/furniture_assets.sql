-- SuperMebelWeb: 3D library and storage. Run in Supabase SQL Editor.
-- The public catalogue can read only published metadata; write operations require catalog.manage.

create table if not exists public.furniture_assets (
  id uuid primary key default gen_random_uuid(),
  title_ru text not null check (char_length(title_ru) between 2 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,90}$'),
  category_slug text not null default 'other',
  description_ru text not null default '',
  model_path text not null,
  preview_path text,
  is_published boolean not null default false,
  sort_order integer not null default 0,
  base_width_cm integer not null default 180 check (base_width_cm between 30 and 600),
  base_height_cm integer not null default 235 check (base_height_cm between 30 and 400),
  base_depth_cm integer not null default 62 check (base_depth_cm between 20 and 250),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists furniture_assets_public_order_idx
  on public.furniture_assets (is_published, sort_order, created_at desc);

alter table public.furniture_assets enable row level security;
grant select on public.furniture_assets to anon, authenticated;
grant insert, update, delete on public.furniture_assets to authenticated;

drop policy if exists "Published furniture models are public" on public.furniture_assets;
create policy "Published furniture models are public"
  on public.furniture_assets for select to anon, authenticated
  using (is_published = true or (select private.has_permission('catalog.manage')));

drop policy if exists "Catalog managers insert furniture models" on public.furniture_assets;
create policy "Catalog managers insert furniture models"
  on public.furniture_assets for insert to authenticated
  with check ((select private.has_permission('catalog.manage')));

drop policy if exists "Catalog managers update furniture models" on public.furniture_assets;
create policy "Catalog managers update furniture models"
  on public.furniture_assets for update to authenticated
  using ((select private.has_permission('catalog.manage')))
  with check ((select private.has_permission('catalog.manage')));

drop policy if exists "Catalog managers delete furniture models" on public.furniture_assets;
create policy "Catalog managers delete furniture models"
  on public.furniture_assets for delete to authenticated
  using ((select private.has_permission('catalog.manage')));

-- The furniture-models bucket is created and configured through the Storage API by
-- the admin-assets-init Edge Function after a verified catalog manager opens the media panel.
-- This avoids direct SQL writes to the Storage metadata schema.

drop policy if exists "Public read furniture models" on storage.objects;
drop policy if exists "Catalog managers list furniture models" on storage.objects;
create policy "Catalog managers list furniture models"
  on storage.objects for select to authenticated
  using (bucket_id = 'furniture-models' and (select private.has_permission('catalog.manage')));

drop policy if exists "Catalog managers upload furniture models" on storage.objects;
create policy "Catalog managers upload furniture models"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'furniture-models' and (select private.has_permission('catalog.manage')));

drop policy if exists "Catalog managers update furniture models" on storage.objects;
create policy "Catalog managers update furniture models"
  on storage.objects for update to authenticated
  using (bucket_id = 'furniture-models' and (select private.has_permission('catalog.manage')))
  with check (bucket_id = 'furniture-models' and (select private.has_permission('catalog.manage')));

drop policy if exists "Catalog managers delete furniture models" on storage.objects;
create policy "Catalog managers delete furniture models"
  on storage.objects for delete to authenticated
  using (bucket_id = 'furniture-models' and (select private.has_permission('catalog.manage')));

-- Additional catalogue sections. Existing slugs are preserved.
insert into public.categories (slug, name_ru, name_kk, description_ru, description_kk, sort_order, is_published)
values
  ('bathroom', 'Мебель для ванной', 'Жуынатын бөлме жиһазы', 'Тумбы, шкафы и системы хранения для ванной комнаты.', 'Жуынатын бөлмеге арналған тумбалар, шкафтар және сақтау жүйелері.', 100, true),
  ('tv-zones', 'ТВ-зоны', 'ТД аймақтары', 'Медиа-зоны, подвесные тумбы и декоративные панели.', 'Медиа-аймақтар, аспалы тумбалар және сәндік панельдер.', 110, true),
  ('laundry', 'Постирочные', 'Кір жуу бөлмелері', 'Шкафы и рабочие поверхности для хозяйственных помещений.', 'Шаруашылық бөлмелеріне арналған шкафтар мен жұмыс беттері.', 120, true),
  ('storage-systems', 'Системы хранения', 'Сақтау жүйелері', 'Стеллажи, ниши и индивидуальные системы хранения.', 'Сөрелер, нишалар және жеке сақтау жүйелері.', 130, true),
  ('reception', 'Ресепшн и стойки', 'Қабылдау орындары', 'Стойки ресепшн и мебель для коммерческих пространств.', 'Ресепшн үстелдері және коммерциялық кеңістікке арналған жиһаз.', 140, true)
on conflict (slug) do nothing;