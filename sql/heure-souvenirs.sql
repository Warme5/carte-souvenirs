-- Heure facultative d'un souvenir (HH:MM), pour distinguer deux souvenirs du même jour
alter table public.memories add column if not exists memory_time time;
