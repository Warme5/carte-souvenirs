const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a: number[], b: number[], k: number) => a.map((v, i) => v + (b[i] - v) * k);

// phase : 0 = minuit, 0.25 = lever, 0.5 = midi, 0.75 = coucher
export function dayNight(phase: number) {
  const sun = Math.sin((phase - 0.25) * 2 * Math.PI); // -1 minuit … 1 midi
  const night = 1 - smooth(-0.3, 0.15, sun);
  const twilight = Math.exp(-Math.pow(sun / 0.22, 2)); // pic à l'horizon

  let rgb = mix([255, 255, 255], [78, 96, 160], night);
  rgb = mix(rgb, [255, 168, 110], twilight * 0.55);

  return {
    night,
    sunUp: sun > 0,
    tint: `rgb(${rgb.map(Math.round).join(",")})`,
  };
}

export function clockText(phase: number) {
  const m = Math.floor(phase * 1440);
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}
