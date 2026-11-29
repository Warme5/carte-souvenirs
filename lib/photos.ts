import type { SupabaseClient } from "@supabase/supabase-js";
import { compressImage } from "@/lib/image";

// Envoie les photos dans le stockage et les rattache à un souvenir ou à un trajet.
// Renvoie le nombre de photos qui ont échoué.
export async function uploadPhotos(
  supabase: SupabaseClient,
  mapId: string,
  ownerId: string,
  files: File[],
  startPosition: number,
  kind: "memory" | "trip" = "memory"
): Promise<number> {
  const table = kind === "trip" ? "trip_photos" : "memory_photos";
  const column = kind === "trip" ? "trip_id" : "memory_id";
  const folder = kind === "trip" ? `trip-${ownerId}` : ownerId;

  let failed = 0;
  const rows: Record<string, string | number>[] = [];

  for (let i = 0; i < files.length; i++) {
    try {
      const blob = await compressImage(files[i]);
      const path = `${mapId}/${folder}/${crypto.randomUUID()}.jpg`;
      const { error } = await supabase.storage
        .from("memories")
        .upload(path, blob, { contentType: "image/jpeg" });
      if (error) throw error;
      rows.push({ [column]: ownerId, storage_path: path, position: startPosition + i });
    } catch {
      failed++;
    }
  }

  if (rows.length > 0) {
    const { error } = await supabase.from(table).insert(rows);
    if (error) failed = files.length;
  }
  return failed;
}
