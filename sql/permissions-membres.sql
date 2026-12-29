-- Les membres invités peuvent MODIFIER tous les souvenirs, trajets et photos de leur carte.
-- (Supprimer un souvenir ou un trajet reste réservé à son auteur et au propriétaire de la carte.)

-- 1. Empêche de changer l'auteur ou la carte d'un élément en le modifiant
create or replace function public.keep_immutable_columns() returns trigger
language plpgsql as $$
begin
  new.author_id := old.author_id;
  new.map_id := old.map_id;
  return new;
end;
$$;

drop trigger if exists memories_keep_immutable on public.memories;
create trigger memories_keep_immutable
  before update on public.memories
  for each row execute function public.keep_immutable_columns();

drop trigger if exists trips_keep_immutable on public.trips;
create trigger trips_keep_immutable
  before update on public.trips
  for each row execute function public.keep_immutable_columns();

-- 2. Souvenirs
drop policy if exists "auteur modifie son souvenir" on public.memories;
create policy "membres modifient les souvenirs" on public.memories
  for update to authenticated
  using (public.is_member(map_id))
  with check (public.is_member(map_id));

drop policy if exists "auteur ajoute des photos" on public.memory_photos;
create policy "membres ajoutent des photos aux souvenirs" on public.memory_photos
  for insert to authenticated
  with check (exists (
    select 1 from public.memories m
    where m.id = memory_id and public.is_member(m.map_id)
  ));

drop policy if exists "auteur ou propriétaire supprime des photos" on public.memory_photos;
create policy "membres retirent des photos de souvenirs" on public.memory_photos
  for delete to authenticated
  using (exists (
    select 1 from public.memories m
    where m.id = memory_id and public.is_member(m.map_id)
  ));

-- 3. Trajets
drop policy if exists "auteur modifie son trajet" on public.trips;
create policy "membres modifient les trajets" on public.trips
  for update to authenticated
  using (public.is_member(map_id))
  with check (public.is_member(map_id));

drop policy if exists "auteur ajoute des photos de trajet" on public.trip_photos;
create policy "membres ajoutent des photos aux trajets" on public.trip_photos
  for insert to authenticated
  with check (exists (
    select 1 from public.trips t
    where t.id = trip_id and public.is_member(t.map_id)
  ));

drop policy if exists "auteur ou propriétaire supprime des photos de trajet" on public.trip_photos;
create policy "membres retirent des photos de trajets" on public.trip_photos
  for delete to authenticated
  using (exists (
    select 1 from public.trips t
    where t.id = trip_id and public.is_member(t.map_id)
  ));

-- 4. Stockage Supabase (seulement utile si les photos y sont rangées)
drop policy if exists "auteur supprime ses fichiers (storage)" on storage.objects;
create policy "membres suppriment les fichiers de leur carte (storage)" on storage.objects
  for delete to authenticated
  using (bucket_id = 'memories'
         and public.is_member(((storage.foldername(name))[1])::uuid));
