"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { cleanPoints, isTripMode } from "@/lib/trips";
import { deleteKeys } from "@/lib/storage";

// Heure facultative du souvenir (HH:MM) : distingue deux souvenirs d'une même journée
function readTime(formData: FormData): string | null {
  const raw = String(formData.get("memory_time") ?? "");
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(raw) ? raw : null;
}

export async function createMap(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data, error } = await supabase
    .from("maps")
    .insert({ name, created_by: user.id })
    .select("id")
    .single();

  if (error) throw new Error(error.message);
  redirect(`/maps/${data.id}`);
}

export async function createInvitation(mapId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { error } = await supabase
    .from("invitations")
    .insert({ map_id: mapId, created_by: user.id, max_uses: 10 });

  if (error) throw new Error(error.message);
  revalidatePath(`/maps/${mapId}`);
}

export async function joinMap(token: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("accept_invitation", {
    p_token: token,
  });

  if (error || !data) redirect(`/join/${encodeURIComponent(token)}?error=1`);
  redirect(`/maps/${data}`);
}

export async function createMemory(
  formData: FormData
): Promise<{ error?: string; id?: string }> {
  const mapId = String(formData.get("map_id") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const placeName = String(formData.get("place_name") ?? "").trim();
  const memoryDate = String(formData.get("memory_date") ?? "");
  const markerColor = String(formData.get("marker_color") ?? "#e11d48");
  const lat = Number(formData.get("lat"));
  const lng = Number(formData.get("lng"));
  const rawCountry = String(formData.get("country_code") ?? "").toUpperCase();
  const countryCode = /^[A-Z]{2}$/.test(rawCountry) ? rawCountry : null;

  if (!mapId || !title || !memoryDate || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return { error: "Certains champs sont manquants ou invalides." };
  }
  if (!/^#[0-9a-fA-F]{6}$/.test(markerColor)) {
    return { error: "Couleur invalide." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data, error } = await supabase
    .from("memories")
    .insert({
      map_id: mapId,
      author_id: user.id,
      title,
      description: description || null,
      place_name: placeName || null,
      memory_date: memoryDate,
      memory_time: readTime(formData),
      lat,
      lng,
      marker_color: markerColor,
      country_code: countryCode,
    })
    .select("id")
    .single();

  if (error) return { error: error.message };
  return { id: data.id };
}

export async function updateMemory(
  formData: FormData
): Promise<{ error?: string }> {
  const memoryId = String(formData.get("memory_id") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const placeName = String(formData.get("place_name") ?? "").trim();
  const memoryDate = String(formData.get("memory_date") ?? "");
  const markerColor = String(formData.get("marker_color") ?? "#e11d48");
  const rawCountry = String(formData.get("country_code") ?? "").toUpperCase();
  const countryCode = /^[A-Z]{2}$/.test(rawCountry) ? rawCountry : null;
  const removedIds = formData.getAll("removed_photo_ids").map(String);

  if (!memoryId || !title || !memoryDate) {
    return { error: "Certains champs sont manquants ou invalides." };
  }
  if (!/^#[0-9a-fA-F]{6}$/.test(markerColor)) {
    return { error: "Couleur invalide." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: updated, error } = await supabase
    .from("memories")
    .update({
      title,
      description: description || null,
      place_name: placeName || null,
      memory_date: memoryDate,
      memory_time: readTime(formData),
      marker_color: markerColor,
      country_code: countryCode,
    })
    .eq("id", memoryId)
    .select("id");

  if (error) return { error: error.message };
  if (!updated || updated.length === 0) {
    return { error: "Tu n'as pas le droit de modifier ce souvenir." };
  }

  if (removedIds.length > 0) {
    const { data: rows } = await supabase
      .from("memory_photos")
      .select("id, storage_path")
      .eq("memory_id", memoryId)
      .in("id", removedIds);

    if (rows && rows.length > 0) {
      await supabase
        .from("memory_photos")
        .delete()
        .eq("memory_id", memoryId)
        .in("id", rows.map((r: { id: string }) => r.id));
      await deleteKeys(rows.map((r: { storage_path: string }) => r.storage_path));
    }
  }

  return {};
}

export async function deleteMemory(
  memoryId: string
): Promise<{ error?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // On note les fichiers avant de supprimer le souvenir
  const { data: photos } = await supabase
    .from("memory_photos")
    .select("storage_path")
    .eq("memory_id", memoryId);

  const { data: deleted, error } = await supabase
    .from("memories")
    .delete()
    .eq("id", memoryId)
    .select("id");

  if (error) return { error: error.message };
  if (!deleted || deleted.length === 0) {
    return { error: "Tu n'as pas le droit de supprimer ce souvenir." };
  }

  const paths = (photos ?? []).map(
    (p: { storage_path: string }) => p.storage_path
  );
  if (paths.length > 0) {
    await deleteKeys(paths);
  }

  return {};
}

// Lit et vérifie les champs communs à la création et à la modification d'un trajet
function readTripFields(formData: FormData) {
  const mode = String(formData.get("mode") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const tripDate = String(formData.get("trip_date") ?? "");

  let parsed: unknown;
  try {
    parsed = JSON.parse(String(formData.get("points") ?? "[]"));
  } catch {
    return { error: "Tracé invalide." } as const;
  }
  const points = cleanPoints(parsed);

  if (!title || !tripDate || !isTripMode(mode)) {
    return { error: "Certains champs sont manquants ou invalides." } as const;
  }
  if (!Array.isArray(parsed) || points.length < 2 || points.length !== parsed.length) {
    return { error: "Le tracé doit contenir entre 2 et 12 points valides." } as const;
  }
  return { mode, title, description, tripDate, points } as const;
}

export async function createTrip(
  formData: FormData
): Promise<{ error?: string; id?: string }> {
  const mapId = String(formData.get("map_id") ?? "");
  const fields = readTripFields(formData);
  if ("error" in fields) return { error: fields.error };
  if (!mapId) return { error: "Carte introuvable." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data, error } = await supabase
    .from("trips")
    .insert({
      map_id: mapId,
      author_id: user.id,
      mode: fields.mode,
      title: fields.title,
      description: fields.description || null,
      trip_date: fields.tripDate,
      points: fields.points,
    })
    .select("id")
    .single();

  if (error) return { error: error.message };
  return { id: data.id };
}

export async function updateTrip(
  formData: FormData
): Promise<{ error?: string }> {
  const tripId = String(formData.get("trip_id") ?? "");
  const removedIds = formData.getAll("removed_photo_ids").map(String);
  const fields = readTripFields(formData);
  if ("error" in fields) return { error: fields.error };
  if (!tripId) return { error: "Trajet introuvable." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: updated, error } = await supabase
    .from("trips")
    .update({
      mode: fields.mode,
      title: fields.title,
      description: fields.description || null,
      trip_date: fields.tripDate,
      points: fields.points,
    })
    .eq("id", tripId)
    .select("id");

  if (error) return { error: error.message };
  if (!updated || updated.length === 0) {
    return { error: "Tu n'as pas le droit de modifier ce trajet." };
  }

  if (removedIds.length > 0) {
    const { data: rows } = await supabase
      .from("trip_photos")
      .select("id, storage_path")
      .eq("trip_id", tripId)
      .in("id", removedIds);

    if (rows && rows.length > 0) {
      await supabase
        .from("trip_photos")
        .delete()
        .eq("trip_id", tripId)
        .in("id", rows.map((r: { id: string }) => r.id));
      await deleteKeys(rows.map((r: { storage_path: string }) => r.storage_path));
    }
  }

  return {};
}

export async function deleteTrip(tripId: string): Promise<{ error?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // On note les fichiers avant de supprimer le trajet
  const { data: photos } = await supabase
    .from("trip_photos")
    .select("storage_path")
    .eq("trip_id", tripId);

  const { data: deleted, error } = await supabase
    .from("trips")
    .delete()
    .eq("id", tripId)
    .select("id");

  if (error) return { error: error.message };
  if (!deleted || deleted.length === 0) {
    return { error: "Tu n'as pas le droit de supprimer ce trajet." };
  }

  const paths = (photos ?? []).map(
    (p: { storage_path: string }) => p.storage_path
  );
  if (paths.length > 0) {
    await deleteKeys(paths);
  }
  return {};
}

// Mode édition : déplacer un souvenir (tous les membres de la carte peuvent le faire,
// la base de données le vérifie)
export async function moveMemory(
  memoryId: string,
  lat: number,
  lng: number
): Promise<{ error?: string }> {
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    Math.abs(lat) > 90 ||
    Math.abs(lng) > 180
  ) {
    return { error: "Position invalide." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: updated, error } = await supabase
    .from("memories")
    .update({ lat, lng })
    .eq("id", memoryId)
    .select("id");

  if (error) return { error: error.message };
  if (!updated || updated.length === 0) {
    return { error: "Tu n'as pas le droit de déplacer ce souvenir." };
  }
  return {};
}

// Mode édition : déplacer les points d'un trajet
export async function moveTripPoints(
  tripId: string,
  points: [number, number][]
): Promise<{ error?: string }> {
  const clean = cleanPoints(points);
  if (clean.length < 2 || clean.length !== points.length) {
    return { error: "Le tracé doit contenir entre 2 et 12 points valides." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: updated, error } = await supabase
    .from("trips")
    .update({ points: clean })
    .eq("id", tripId)
    .select("id");

  if (error) return { error: error.message };
  if (!updated || updated.length === 0) {
    return { error: "Tu n'as pas le droit de modifier ce trajet." };
  }
  return {};
}
