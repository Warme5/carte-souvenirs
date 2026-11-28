import type { SupabaseClient } from "@supabase/supabase-js";
import { compressImage } from "@/lib/image";

// Envoie les photos dans le stockage et les rattache au souvenir.
// Renvoie le nombre de photos qui ont échoué.
export async function uploadPhotos(
  supabase: SupabaseClient,
  mapId: string,
  memoryId: string,
  files: File[],
  startPosition: number
): Promise<number> {
  let failed = 0;
  const rows: { memory_id: string; storage_path: string; position: number }[] = [];

  for (let i = 0; i < files.length; i++) {
    try {
      const blob = await compressImage(files[i]);
      const path = `${mapId}/${memoryId}/${crypto.randomUUID()}.jpg`;
      const { error } = await supabase.storage
        .from("memories")
        .upload(path, blob, { contentType: "image/jpeg" });
      if (error) throw error;
      rows.push({ memory_id: memoryId, storage_path: path, position: startPosition + i });
    } catch {
      failed++;
    }
  }

  if (rows.length > 0) {
    const { error } = await supabase.from("memory_photos").insert(rows);
    if (error) failed = files.length;
  }
  return failed;
}
