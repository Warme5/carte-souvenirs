import { TRIP_MODES, type TripMode } from "@/lib/trips";

type Part = {
  x: number; // position le long du véhicule (avant = +)
  y: number; // position latérale
  z: number; // hauteur de la base
  l: number; // longueur
  w: number; // largeur
  h: number; // hauteur
  color: string;
  windows?: boolean;
};

type Face = {
  el: HTMLDivElement;
  normal: number | "top";
  color: string;
  windows: boolean;
};

const GLASS = "#cfe8f5";
const LIGHT = 225; // lumière venant du haut gauche de l'écran

const wheels = (dx: number, dy: number, l = 6, w = 3, h = 5): Part[] =>
  ([[dx, dy], [dx, -dy], [-dx, dy], [-dx, -dy]] as [number, number][]).map(([x, y]) => ({
    x, y, z: 0, l, w, h, color: "#222",
  }));

const MODELS: Record<
  TripMode,
  { lift: number; shadow: [number, number, number, number]; parts: Part[] }
> = {
  train: {
    lift: 0,
    shadow: [52, 16, 3, 4],
    parts: [
      { x: -2, y: 0, z: 0, l: 50, w: 12, h: 2, color: "#2b211c" },
      { x: 8, y: 0, z: 2, l: 24, w: 11, h: 9, color: "#b5452f" },
      { x: -10, y: 0, z: 2, l: 10, w: 13, h: 14, color: "#8a3524", windows: true },
      { x: 15, y: 0, z: 11, l: 4, w: 4, h: 6, color: "#3a2e28" },
      { x: -21, y: 0, z: 2, l: 12, w: 11, h: 7, color: "#3a2e28" },
    ],
  },
  plane: {
    lift: 12,
    shadow: [30, 40, 8, 12],
    parts: [
      { x: 0, y: 0, z: 0, l: 40, w: 7, h: 7, color: "#f5efe0", windows: true },
      { x: 22, y: 0, z: 1, l: 5, w: 5, h: 5, color: "#2563eb" },
      { x: 3, y: 0, z: 3, l: 9, w: 46, h: 1.5, color: "#2563eb" },
      { x: -17, y: 0, z: 7, l: 6, w: 1.5, h: 8, color: "#2563eb" },
      { x: -17, y: 0, z: 4, l: 5, w: 16, h: 1.2, color: "#2563eb" },
    ],
  },
  bus: {
    lift: 0,
    shadow: [42, 18, 3, 4],
    parts: [
      { x: 0, y: 0, z: 2, l: 38, w: 15, h: 12, color: "#16a34a", windows: true },
      { x: 0, y: 0, z: 14, l: 32, w: 13, h: 2, color: "#0f7a35" },
      { x: 19, y: 0, z: 6, l: 2, w: 13, h: 6, color: GLASS },
      ...wheels(12, 8, 7, 3, 6),
    ],
  },
  car: {
    lift: 0,
    shadow: [34, 18, 3, 4],
    parts: [
      { x: 0, y: 0, z: 2, l: 30, w: 15, h: 6, color: "#7c3aed" },
      { x: -2, y: 0, z: 8, l: 15, w: 13, h: 6, color: "#6d2fd0", windows: true },
      ...wheels(9, 8),
    ],
  },
  ferry: {
    lift: 0,
    shadow: [52, 22, 3, 5],
    parts: [
      { x: 0, y: 0, z: 0, l: 44, w: 16, h: 6, color: "#0891b2" },
      { x: 23, y: 0, z: 0, l: 8, w: 9, h: 6, color: "#0891b2" },
      { x: -1, y: 0, z: 6, l: 34, w: 13, h: 2, color: "#f5efe0" },
      { x: -3, y: 0, z: 8, l: 15, w: 10, h: 7, color: "#fffdf6", windows: true },
      { x: 6, y: 0, z: 8, l: 5, w: 5, h: 6, color: "#b5452f" },
    ],
  },
};

function shade(hex: string, k: number) {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.min(255, Math.round(v * k));
  return `rgb(${c((n >> 16) & 255)},${c((n >> 8) & 255)},${c(n & 255)})`;
}

// Recalcule l'éclairage de chaque face selon le cap du véhicule
function paint(faces: Face[], heading: number) {
  for (const f of faces) {
    let k = 1.08;
    if (f.normal !== "top") {
      const a = ((f.normal + heading - LIGHT) * Math.PI) / 180;
      k = 0.52 + 0.4 * Math.max(0, Math.cos(a));
    }
    const c = shade(f.color, k);
    f.el.style.background = f.windows
      ? `linear-gradient(to bottom, ${c} 0 24%, transparent 24% 68%, ${c} 68% 100%), repeating-linear-gradient(90deg, ${shade(GLASS, k)} 0 5px, ${c} 5px 9px)`
      : c;
  }
}

// Un bloc = 5 faces (le dessous n'est jamais visible)
function buildBox(part: Part, lift: number, faces: Face[]) {
  const { x, y, z, l, w, h } = part;
  const box = document.createElement("div");
  box.style.cssText = `position:absolute;left:28px;top:28px;width:0;height:0;transform-style:preserve-3d;transform:translate3d(${x}px,${y}px,${lift + z + h / 2}px);`;

  const defs: [number | "top", number, number, string][] = [
    ["top", l, w, `translateZ(${h / 2}px)`],
    [0, h, w, `rotateY(90deg) translateZ(${l / 2}px)`],
    [180, h, w, `rotateY(-90deg) translateZ(${l / 2}px)`],
    [90, l, h, `rotateX(-90deg) translateZ(${w / 2}px)`],
    [270, l, h, `rotateX(90deg) translateZ(${w / 2}px)`],
  ];

  for (const [normal, fw, fh, tf] of defs) {
    const el = document.createElement("div");
    el.style.cssText = `position:absolute;left:${-fw / 2}px;top:${-fh / 2}px;width:${fw}px;height:${fh}px;transform:${tf};backface-visibility:hidden;`;
    box.appendChild(el);
    faces.push({
      el,
      normal,
      color: part.color,
      windows: !!part.windows && (normal === 90 || normal === 270),
    });
  }
  return box;
}

export function createVehicle(mode: TripMode) {
  void TRIP_MODES[mode];
  const model = MODELS[mode];
  const faces: Face[] = [];

  const el = document.createElement("div");
  el.style.cssText = "width:56px;height:56px;perspective:300px;pointer-events:none;";

  const scene = document.createElement("div");
  scene.style.cssText =
    "position:absolute;inset:0;transform-style:preserve-3d;transform:rotateX(58deg) scale(1.15);";

  // Ombre portée : décalée vers le bas-droite, mais orientée comme le véhicule
  const [sl, sw, dx, dy] = model.shadow;
  const shadowWrap = document.createElement("div");
  shadowWrap.style.cssText = `position:absolute;left:28px;top:28px;width:0;height:0;transform:translate3d(${dx}px,${dy}px,0);`;
  const shadow = document.createElement("div");
  shadow.style.cssText = `position:absolute;left:${-sl / 2}px;top:${-sw / 2}px;width:${sl}px;height:${sw}px;border-radius:50%;background:rgba(0,0,0,.3);filter:blur(3px);`;
  shadowWrap.appendChild(shadow);

  const body = document.createElement("div");
  body.style.cssText = "position:absolute;inset:0;transform-style:preserve-3d;";
  model.parts.forEach((p) => body.appendChild(buildBox(p, model.lift, faces)));

  scene.append(shadowWrap, body);
  el.appendChild(scene);

  let last = NaN;
  paint(faces, 0);

  return {
    el,
    setHeading: (deg: number) => {
      body.style.transform = `rotateZ(${deg}deg)`;
      shadow.style.transform = `rotateZ(${deg}deg)`;
      if (!(Math.abs(deg - last) < 3)) {
        last = deg;
        paint(faces, deg);
      }
    },
  };
}
