"use client";

export default function CompassRose({
  bearing,
  onReset,
}: {
  bearing: number;
  onReset: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onReset}
      title="Remettre le nord en haut"
      aria-label="Rose des vents : remettre le nord en haut"
      className="absolute bottom-8 right-2 z-[6] h-14 w-14 rounded-full bg-paper/85 shadow-lg ring-1 ring-ink/30 sm:bottom-10 sm:right-3 sm:h-20 sm:w-20"
    >
      <svg
        viewBox="-56 -56 112 112"
        className="h-full w-full transition-transform duration-150"
        style={{ transform: `rotate(${-bearing}deg)` }}
      >
        <circle r="46" fill="none" stroke="#3a2e28" strokeWidth="1.5" />
        <circle r="40" fill="none" stroke="#3a2e28" strokeWidth=".6" strokeDasharray="2 3" />
        {/* pointes intermédiaires */}
        <g fill="#c9a66b" stroke="#3a2e28" strokeWidth=".6">
          <path d="M0 -28 L5 0 L-5 0 Z" transform="rotate(45)" />
          <path d="M0 -28 L5 0 L-5 0 Z" transform="rotate(135)" />
          <path d="M0 -28 L5 0 L-5 0 Z" transform="rotate(225)" />
          <path d="M0 -28 L5 0 L-5 0 Z" transform="rotate(315)" />
        </g>
        {/* pointes cardinales */}
        <g stroke="#3a2e28" strokeWidth=".8">
          <path d="M0 -42 L8 0 L-8 0 Z" fill="#b5452f" />
          <path d="M0 42 L8 0 L-8 0 Z" fill="#3a2e28" />
          <path d="M42 0 L0 8 L0 -8 Z" fill="#3a2e28" />
          <path d="M-42 0 L0 8 L0 -8 Z" fill="#3a2e28" />
        </g>
        <circle r="3" fill="#f3e9d2" stroke="#3a2e28" strokeWidth=".8" />
        <text
          y="-49"
          textAnchor="middle"
          fontSize="13"
          fill="#b5452f"
          style={{ fontFamily: "var(--font-caveat), cursive" }}
        >
          N
        </text>
      </svg>
    </button>
  );
}
