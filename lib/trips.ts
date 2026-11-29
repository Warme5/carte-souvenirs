export type TripMode = "plane" | "train" | "bus" | "ferry" | "car";
export type LngLat = [number, number];

export const TRIP_MODES: Record<
  TripMode,
  { label: string; emoji: string; color: string; seconds: number }
> = {
  plane: { label: "Avion", emoji: "✈️", color: "#2563eb", seconds: 10 },
  train: { label: "Train", emoji: "🚆", color: "#b5452f", seconds: 12 },
  bus: { label: "Bus", emoji: "🚌", color: "#16a34a", seconds: 14 },
  ferry: { label: "Ferry", emoji: "⛴️", color: "#0891b2", seconds: 16 },
  car: { label: "Voiture", emoji: "🚗", color: "#7c3aed", seconds: 12 },
};

export type Trip = {
  id: string;
  author_id: string;
  author_name: string;
  mode: TripMode;
  title: string;
  description: string | null;
  trip_date: string;
  points: LngLat[];
  photos: { id: string; url: string }[];
};

export function isTripMode(value: unknown): value is TripMode {
  return typeof value === "string" && Object.keys(TRIP_MODES).includes(value);
}

// Ne jamais faire confiance aveuglément aux points reçus de la base
export function cleanPoints(raw: unknown): LngLat[] {
  if (!Array.isArray(raw)) return [];
  const out: LngLat[] = [];
  for (const p of raw.slice(0, 12)) {
    if (
      Array.isArray(p) &&
      p.length === 2 &&
      typeof p[0] === "number" &&
      typeof p[1] === "number" &&
      Math.abs(p[0]) <= 180 &&
      Math.abs(p[1]) <= 90
    ) {
      out.push([p[0], p[1]]);
    }
  }
  return out;
}

// Courbe lisse passant par les points : arc pour 2 points, spline au-delà
export function smoothPath(points: LngLat[], steps = 24): LngLat[] {
  if (points.length < 2) return points;

  if (points.length === 2) {
    const [a, b] = points;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const c: LngLat = [(a[0] + b[0]) / 2 - dy * 0.18, (a[1] + b[1]) / 2 + dx * 0.18];
    const out: LngLat[] = [];
    const n = steps * 2;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const u = 1 - t;
      out.push([
        u * u * a[0] + 2 * u * t * c[0] + t * t * b[0],
        u * u * a[1] + 2 * u * t * c[1] + t * t * b[1],
      ]);
    }
    return out;
  }

  const p = [points[0], ...points, points[points.length - 1]];
  const out: LngLat[] = [];
  for (let i = 1; i < p.length - 2; i++) {
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const pt = [0, 1].map(
        (k) =>
          0.5 *
          (2 * p[i][k] +
            (-p[i - 1][k] + p[i + 1][k]) * t +
            (2 * p[i - 1][k] - 5 * p[i][k] + 4 * p[i + 1][k] - p[i + 2][k]) * t2 +
            (-p[i - 1][k] + 3 * p[i][k] - 3 * p[i + 1][k] + p[i + 2][k]) * t3)
      );
      out.push([pt[0], pt[1]]);
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

export type Track = { path: LngLat[]; cum: number[]; total: number };

export function buildTrack(path: LngLat[]): Track {
  const cum = [0];
  for (let i = 1; i < path.length; i++) {
    cum.push(
      cum[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1])
    );
  }
  return { path, cum, total: cum[cum.length - 1] };
}

const mercX = (lng: number) => (lng + 180) / 360;
const mercY = (lat: number) =>
  (1 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / Math.PI) / 2;

// Position et cap (degrés, sens horaire depuis l'est) à l'avancement t (0 à 1)
export function pointAt(track: Track, t: number): { lngLat: LngLat; angle: number } {
  const { path, cum, total } = track;
  const d = Math.min(Math.max(t, 0), 1) * total;
  let i = 1;
  while (i < path.length - 1 && cum[i] < d) i++;
  const a = path[i - 1];
  const b = path[i];
  const seg = cum[i] - cum[i - 1] || 1;
  const f = (d - cum[i - 1]) / seg;
  const dx = mercX(b[0]) - mercX(a[0]);
  const dy = mercY(b[1]) - mercY(a[1]);
  return {
    lngLat: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f],
    angle: (Math.atan2(dy, dx) * 180) / Math.PI,
  };
}
