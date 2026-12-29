import type { SupabaseClient } from "@supabase/supabase-js";
import { compressImage } from "@/lib/image";

// Compresse chaque photo, l'envoie au serveur (qui la range sur Oracle Cloud), puis
// enregistre son chemin dans la base pour la rattacher à un souvenir ou à un trajet.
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

      const body = new FormData();
      body.append("map_id", mapId);
      body.append("folder", folder);
      body.append("file", blob, "photo.jpg");

      const res = await fetch("/api/photos", { method: "POST", body });
      if (!res.ok) throw new Error(`Envoi refusé (${res.status})`);
      const { key } = (await res.json()) as { key: string };

      rows.push({ [column]: ownerId, storage_path: key, position: startPosition + i });
    } catch (e) {
      console.error("Photo non envoyée :", files[i].name, e);
      failed++;
    }
  }

  if (rows.length > 0) {
    const { error } = await supabase.from(table).insert(rows);
    if (error) failed = files.length;
  }
  return failed;
}
