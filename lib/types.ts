export type MemoryPhoto = { id: string; url: string };

export type Memory = {
  id: string;
  author_id: string;
  title: string;
  description: string | null;
  memory_date: string;
  memory_time: string | null;
  lat: number;
  lng: number;
  place_name: string | null;
  country_code: string | null;
  marker_color: string;
  author_name: string;
  photos: MemoryPhoto[];
};
