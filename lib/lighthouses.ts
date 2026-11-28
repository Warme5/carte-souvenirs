export const LIGHTHOUSES = [
  { name: "Cordouan", lat: 45.5864, lng: -1.1739 },
  { name: "Biarritz", lat: 43.4895, lng: -1.56 },
  { name: "Créac'h", lat: 48.4597, lng: -5.1286 },
  { name: "Fisterra", lat: 42.8827, lng: -9.2726 },
  { name: "Tour d'Hercule", lat: 43.3858, lng: -8.4063 },
  { name: "Fastnet", lat: 51.3894, lng: -9.6036 },
  { name: "Eddystone", lat: 50.184, lng: -4.267 },
  { name: "Portland Head", lat: 43.6231, lng: -70.2079 },
  { name: "Peggy's Cove", lat: 44.4922, lng: -63.9181 },
  { name: "Cap Hatteras", lat: 35.2509, lng: -75.5288 },
  { name: "Pigeon Point", lat: 37.1822, lng: -122.394 },
  { name: "Cap de Bonne-Espérance", lat: -34.3571, lng: 18.4966 },
  { name: "Cap Agulhas", lat: -34.8285, lng: 20.017 },
  { name: "Cape Byron", lat: -28.6387, lng: 153.6365 },
  { name: "Cape Reinga", lat: -34.4296, lng: 172.6819 },
  { name: "Inubōsaki", lat: 35.7075, lng: 140.8695 },
  { name: "Eluanbi", lat: 21.902, lng: 120.8532 },
  { name: "Les Éclaireurs", lat: -54.8737, lng: -68.0962 },
];

export function createLighthouseElement() {
  const el = document.createElement("div");
  el.className = "lh-marker";
  el.style.cssText = "width:24px;height:46px;pointer-events:none;";
  el.setAttribute("aria-hidden", "true");
  el.innerHTML = `<div class="lh-inner">
    <div class="lh-beam"></div>
    <div class="lh-glow"></div>
    <svg viewBox="0 0 24 46" width="24" height="46" style="position:absolute;inset:0;filter:drop-shadow(0 2px 1px rgba(0,0,0,.3))">
      <path d="M7 44 L9 14 H15 L17 44 Z" fill="#fffdf6" stroke="#3a2e28" stroke-width="1"/>
      <path d="M8.2 30 L8.6 22 H15.4 L15.8 30 Z" fill="#b5452f"/>
      <path d="M7.4 42 L7.7 36 H16.3 L16.6 42 Z" fill="#b5452f"/>
      <rect x="7.5" y="9" width="9" height="5" fill="#3a2e28"/>
      <rect x="9" y="4" width="6" height="5" fill="#ffe9a0" stroke="#3a2e28" stroke-width=".8"/>
      <path d="M8.5 4 L12 0 L15.5 4 Z" fill="#b5452f" stroke="#3a2e28" stroke-width=".8"/>
    </svg>
  </div>`;
  return el;
}
