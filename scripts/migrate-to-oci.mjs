// Copie les photos déjà envoyées (stockage Supabase) vers Oracle Cloud, avec le même nom.
// Usage :  node --env-file=.env.local scripts/migrate-to-oci.mjs
// Nécessite SUPABASE_SERVICE_ROLE_KEY dans .env.local (JAMAIS dans Vercel, JAMAIS sur GitHub).
import { createClient } from "@supabase/supabase-js";
import { S3Client, PutObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";

const need = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "OCI_NAMESPACE",
  "OCI_REGION",
  "OCI_ACCESS_KEY_ID",
  "OCI_SECRET_ACCESS_KEY",
  "OCI_BUCKET",
];
for (const k of need) {
  if (!process.env[k]) {
    console.error("Variable manquante dans .env.local :", k);
    process.exit(1);
  }
}

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false } }
);

const Bucket = process.env.OCI_BUCKET;
const s3 = new S3Client({
  region: process.env.OCI_REGION,
  endpoint: `https://${process.env.OCI_NAMESPACE}.compat.objectstorage.${process.env.OCI_REGION}.oraclecloud.com`,
  forcePathStyle: true,
  credentials: {
    accessKeyId: process.env.OCI_ACCESS_KEY_ID,
    secretAccessKey: process.env.OCI_SECRET_ACCESS_KEY,
  },
  requestChecksumCalculation: "WHEN_REQUIRED",
  responseChecksumValidation: "WHEN_REQUIRED",
});

const keys = new Set();
for (const table of ["memory_photos", "trip_photos"]) {
  const { data, error } = await supabase.from(table).select("storage_path");
  if (error) {
    console.error(`Lecture de ${table} impossible :`, error.message);
    process.exit(1);
  }
  data.forEach((row) => keys.add(row.storage_path));
}

console.log(`${keys.size} photo(s) à vérifier…`);
let copied = 0;
let already = 0;
let failed = 0;

for (const Key of keys) {
  try {
    let exists = false;
    try {
      await s3.send(new HeadObjectCommand({ Bucket, Key }));
      exists = true;
    } catch {
      exists = false;
    }
    if (exists) {
      already++;
      continue;
    }

    const { data, error } = await supabase.storage.from("memories").download(Key);
    if (error) throw error;
    const Body = Buffer.from(await data.arrayBuffer());
    await s3.send(
      new PutObjectCommand({
        Bucket,
        Key,
        Body,
        ContentType: "image/jpeg",
        CacheControl: "private, max-age=31536000, immutable",
      })
    );
    copied++;
    console.log("  copiée :", Key);
  } catch (e) {
    failed++;
    console.error("  ÉCHEC :", Key, e?.message ?? e);
  }
}

console.log(`Terminé : ${copied} copiée(s), ${already} déjà présente(s), ${failed} échec(s).`);
if (failed > 0) process.exitCode = 1;
