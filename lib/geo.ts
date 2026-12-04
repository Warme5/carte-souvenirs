// Distance en kilomètres entre deux points [longitude, latitude] (formule de haversine)
export function distanceKm(a: [number, number], b: [number, number]): number {
  const R = 6371;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b[1] - a[1]);
  const dLng = rad(b[0] - a[0]);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

// Niveau de zoom adapté à la distance avec le souvenir précédent :
// très proches = zoom quasi maximal, très éloignés = vue large
export function zoomForDistance(km: number): number {
  if (km < 0.3) return 17.5;
  if (km < 1.5) return 16;
  if (km < 6) return 14;
  if (km < 30) return 11.5;
  if (km < 150) return 9;
  if (km < 800) return 6.5;
  return 5;
}
