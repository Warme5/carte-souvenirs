// Stockage des photos sur Oracle Cloud (OCI Object Storage), via son API compatible S3.
// Fichier réservé au serveur : il lit des clés secrètes qui ne doivent JAMAIS arriver
// dans le navigateur (variables d'environnement sans NEXT_PUBLIC_).
import {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

let cached: { s3: S3Client; bucket: string } | null = null;

function oci() {
  if (cached) return cached;

  const namespace = process.env.OCI_NAMESPACE;
  const region = process.env.OCI_REGION;
  const accessKeyId = process.env.OCI_ACCESS_KEY_ID;
  const secretAccessKey = process.env.OCI_SECRET_ACCESS_KEY;
  const bucket = process.env.OCI_BUCKET;
  if (!namespace || !region || !accessKeyId || !secretAccessKey || !bucket) {
    throw new Error("Configuration Oracle Cloud incomplète (variables OCI_*).");
  }

  cached = {
    bucket,
    s3: new S3Client({
      region, // identifiant de région OCI, par exemple eu-paris-1
      endpoint: `https://${namespace}.compat.objectstorage.${region}.oraclecloud.com`,
      forcePathStyle: true, // le nom du bucket est dans le chemin de l'adresse
      credentials: { accessKeyId, secretAccessKey },
      // Évite les sommes de contrôle automatiques des versions récentes du SDK,
      // que les stockages compatibles S3 ne gèrent pas toujours
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    }),
  };
  return cached;
}

// Les adresses de lecture sont signées à la journée (et non à la seconde) : tant que le
// jour ne change pas, une photo garde la MÊME adresse, donc le navigateur la garde en
// cache au lieu de la retélécharger à chaque visite (important pour le quota gratuit
// de requêtes). Elles restent valables entre 24 h et 48 h.
const DAY_MS = 24 * 60 * 60 * 1000;
const READ_VALIDITY_S = 48 * 60 * 60;

// Adresses temporaires pour AFFICHER des photos privées
export async function signGetUrls(keys: string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  if (keys.length === 0) return out;

  try {
    const { s3, bucket } = oci();
    const signingDate = new Date(Math.floor(Date.now() / DAY_MS) * DAY_MS);
    await Promise.all(
      keys.map(async (key) => {
        out[key] = await getSignedUrl(
          s3,
          new GetObjectCommand({ Bucket: bucket, Key: key }),
          { expiresIn: READ_VALIDITY_S, signingDate }
        );
      })
    );
  } catch (e) {
    console.error("Oracle : impossible de signer les adresses de lecture", e);
  }
  return out;
}

// Envoie une photo (déjà vérifiée par le serveur) dans le bucket
export async function putObject(key: string, body: Uint8Array): Promise<void> {
  const { s3, bucket } = oci();
  await s3.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: body,
      ContentType: "image/jpeg",
      CacheControl: "private, max-age=31536000, immutable",
    })
  );
}

export async function deleteKeys(keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  try {
    const { s3, bucket } = oci();
    for (let i = 0; i < keys.length; i += 10) {
      await Promise.all(
        keys
          .slice(i, i + 10)
          .map((Key) => s3.send(new DeleteObjectCommand({ Bucket: bucket, Key })))
      );
    }
  } catch (e) {
    console.error("Oracle : suppression de fichiers impossible", e);
  }
}
