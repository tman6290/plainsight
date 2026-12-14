// Decorative waveform. Live: animated bars. Still: the recorded clip.

const HEIGHTS = [
  16, 22, 12, 30, 18, 8, 26, 14, 34, 20, 10, 28, 16, 6, 22, 32, 14, 18, 26, 12,
  20, 10, 24, 8,
] as const;

export function Waveform({ live }: { live: boolean }) {
  return (
    <svg
      className={live ? "wave wave--live" : "wave"}
      viewBox="0 0 200 40"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {live ? (
        HEIGHTS.map((height, index) => (
          <rect
            key={index}
            className="wave__bar"
            x={4 + index * 8}
            y={(40 - height) / 2}
            width={3}
            height={height}
            rx={1.5}
          />
        ))
      ) : (
        <path
          className="wave__still"
          d="M4 16v8M12 10v20M20 14v12M28 6v28M36 12v16M44 17v6M52 9v22M60 13v14M68 4v32M76 11v18M84 15v10M92 8v24M100 14v12M108 18v4M116 10v20M124 6v28M132 13v14M140 16v8M148 9v22M156 14v12M164 18v4M172 12v16M180 15v10M188 17v6M196 18v4"
        />
      )}
    </svg>
  );
}
