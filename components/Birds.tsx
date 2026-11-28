const FLOCKS = [
  { top: 12, size: 22, dur: 28, delay: -6, rev: false, n: 3 },
  { top: 27, size: 15, dur: 34, delay: -20, rev: true, n: 2 },
  { top: 44, size: 26, dur: 40, delay: -30, rev: false, n: 1 },
  { top: 58, size: 14, dur: 31, delay: -11, rev: true, n: 3 },
  { top: 72, size: 19, dur: 37, delay: -2, rev: false, n: 2 },
  { top: 84, size: 16, dur: 45, delay: -25, rev: true, n: 1 },
];

export default function Birds({ kind }: { kind: "day" | "night" }) {
  const flocks = kind === "day" ? FLOCKS : FLOCKS.slice(0, 3);

  return (
    <div
      className={`pointer-events-none absolute inset-0 z-[4] overflow-hidden ${
        kind === "day" ? "birds-day" : "birds-night"
      }`}
      aria-hidden="true"
    >
      {flocks.map((f, i) => (
        <div
          key={i}
          className="bird-flock"
          style={{
            top: `${f.top}%`,
            animationDuration: `${f.dur}s`,
            animationDelay: `${f.delay}s`,
            animationDirection: f.rev ? "reverse" : "normal",
          }}
        >
          <div className="bird-bob" style={{ animationDelay: `${-i * 0.9}s` }}>
            {Array.from({ length: f.n }, (_, k) => (
              <svg
                key={k}
                className="bird"
                viewBox="0 0 24 10"
                width={f.size}
                height={(f.size * 10) / 24}
                style={{
                  left: k * f.size * 1.3,
                  top: (k % 2 ? 1 : -1) * f.size * 0.45,
                  animationDelay: `${-k * 0.2}s`,
                }}
              >
                {kind === "day" ? (
                  <path
                    d="M1 9 Q6 -1 12 7 Q18 -1 23 9"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                ) : (
                  <path
                    d="M1 6 L6 1 L9 6 L12 3 L15 6 L18 1 L23 6 Q18 5 15 9 L12 6 L9 9 Q6 5 1 6 Z"
                    fill="currentColor"
                  />
                )}
              </svg>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
