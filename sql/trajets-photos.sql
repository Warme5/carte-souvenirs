-- Photos des trajets (même fonctionnement que les photos des souvenirs)
create table public.trip_photos (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  storage_path text not null,
  position int not null default 0,
  created_at timestamptz not null default now()
);

create index trip_photos_trip_idx on public.trip_photos (trip_id);

alter table public.trip_photos enable row level security;

create policy "membres lisent les photos de trajets" on public.trip_photos
  for select to authenticated
  using (exists (
    select 1 from public.trips t
    where t.id = trip_id and public.is_member(t.map_id)
  ));

create policy "auteur ajoute des photos de trajet" on public.trip_photos
  for insert to authenticated
  with check (exists (
    select 1 from public.trips t
    where t.id = trip_id and t.author_id = auth.uid()
  ));

create policy "auteur ou propriétaire supprime des photos de trajet" on public.trip_photos
  for delete to authenticated
  using (exists (
    select 1 from public.trips t
    where t.id = trip_id
      and (t.author_id = auth.uid() or public.is_owner(t.map_id))
  ));

alter publication supabase_realtime add table public.trip_photos;
