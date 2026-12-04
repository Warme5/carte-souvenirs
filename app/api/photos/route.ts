import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { putObject } from "@/lib/storage";

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const MAP_ID = new RegExp(`^${UUID}$`);
const FOLDER = new RegExp(`^(trip-)?${UUID}$`);
const MAX_BYTES = 2 * 1024 * 1024; // 2 Mo par photo

// Reçoit UNE photo déjà compressée, vérifie qu'elle est valide et que la personne est
// membre de la carte, puis la range dans le bucket. Le nom du fichier est choisi ici.
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Connexion requise." }, { status: 401 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Envoi invalide." }, { status: 400 });
  }

  const mapId = String(form.get("map_id") ?? "");
  const folder = String(form.get("folder") ?? "");
  const file = form.get("file");
  if (!MAP_ID.test(mapId) || !FOLDER.test(folder) || !(file instanceof File)) {
    return NextResponse.json({ error: "Demande invalide." }, { status: 400 });
  }
  if (file.size < 1 || file.size > MAX_BYTES) {
    return NextResponse.json({ error: "Photo trop lourde (2 Mo maximum)." }, { status: 413 });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (!isJpeg) {
    return NextResponse.json({ error: "Seules les photos JPEG sont acceptées." }, { status: 415 });
  }

  const { data: member } = await supabase
    .from("map_members")
    .select("user_id")
    .eq("map_id", mapId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!member) {
    return NextResponse.json({ error: "Tu n'es pas membre de cette carte." }, { status: 403 });
  }

  const key = `${mapId}/${folder}/${crypto.randomUUID()}.jpg`;
  try {
    await putObject(key, bytes);
  } catch (e) {
    console.error("Oracle : envoi impossible", e);
    return NextResponse.json({ error: "Le stockage des photos n'est pas disponible." }, { status: 502 });
  }
  return NextResponse.json({ key });
}
