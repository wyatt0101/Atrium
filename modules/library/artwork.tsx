import { useId } from "react";
import type { Kind } from "./model";

const palettes = [
  ["#253267", "#b76677", "#ffbb76", "#fff0bf", "#7c415d", "#472c51", "#211d40"],
  ["#163640", "#3d948a", "#e0c687", "#fff3ca", "#327372", "#184956", "#0d2936"],
  ["#202343", "#665894", "#d69bb0", "#ffe6d1", "#625082", "#43366a", "#211d41"],
  ["#3a1e2c", "#a3423e", "#efa464", "#fff0cd", "#ac513b", "#792f32", "#401c2b"],
  ["#12243a", "#32609c", "#96c2da", "#f7edd9", "#476699", "#24416e", "#14233a"],
  ["#332934", "#915961", "#e4aa83", "#fff1cf", "#9f6358", "#623a49", "#382436"],
];

// 没有上传封面时，同一个标题始终使用同一幅插画。
export function Artwork({ title, kind }: { title: string; kind: Kind }) {
  const id = useId();
  let seed = 0;
  for (const c of title || kind) seed = (Math.imul(seed, 31) + c.charCodeAt(0)) >>> 0;
  const [sky, mid, light, sun, far, near, ink] = palettes[seed % palettes.length];
  const scene = Math.floor(seed / 7) % 4;
  const x = 36 + (seed % 51);
  return (
    <div aria-hidden className="absolute inset-0 overflow-hidden text-white [container-type:inline-size]">
      <svg viewBox="0 0 120 180" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full">
        <defs>
          <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
            <stop stopColor={sky} />
            <stop offset=".46" stopColor={mid} />
            <stop offset=".74" stopColor={light} />
            <stop offset="1" stopColor={near} />
          </linearGradient>
        </defs>
        <path d="M0 0H120V180H0Z" fill={"url(#" + id + ")"} />
        {Array.from({ length: 17 }, (_, i) => (
          <circle
            key={i}
            cx={(i * i * 7 + seed) % 119}
            cy={4 + ((i * 43 + seed) % 94)}
            r={i % 4 === 0 ? 0.65 : 0.3}
            fill="white"
            opacity=".62"
          />
        ))}
        <circle cx={x} cy={101} r={scene === 3 ? 30 : 17} fill={sun} />
        {scene === 0 ? (
          <g>
            <path d="M0 118L21 103 37 112 61 90 79 110 91 107 120 122V180H0Z" fill={far} />
            <path d="M0 104L32 122 50 116 71 131 120 101V180H0Z" fill={near} />
            <path d="M0 137Q33 125 69 144L120 124V180H0Z" fill={ink} />
            {Array.from({ length: 32 }, (_, i) => (
              <path
                key={i}
                d="M-3 0L0 -13L3 0Z"
                fill={ink}
                transform={
                  "translate(" +
                  i * 4 +
                  " " +
                  (145 - 12 * Math.cos(i / 5)) +
                  ") scale(1 " +
                  (1 + ((i * 11) % 9) / 10) +
                  ")"
                }
              />
            ))}
          </g>
        ) : scene === 1 ? (
          <g>
            <path d="M0 114H120V180H0Z" fill={far} />
            {Array.from({ length: 19 }, (_, i) => (
              <rect
                key={i}
                x={x - 14 + ((i * 17) % 16)}
                y={116 + i * 2.6}
                width={16 + ((i * 13) % 15)}
                height=".9"
                rx=".45"
                fill={sun}
                opacity={0.85 - i * 0.039}
              />
            ))}
            <path d="M0 120Q30 122 56 151T120 145V180H0Z" fill={near} />
            <path d="M0 160L23 152 45 156 75 162 100 141 120 132V180H0Z" fill={ink} />
            <path d="M25 136H43L40 139H29ZM34 119V134H26ZM36 126V134H41Z" fill={ink} />
          </g>
        ) : scene === 2 ? (
          <g>
            {Array.from({ length: 15 }, (_, i) => {
              const h = 15 + ((i * 13 + seed) % 42);
              return (
                <g key={i} fill={i % 2 ? far : near}>
                  <rect x={i * 9} y={145 - h} width={10} height={h} />
                  <path d={"M" + (i * 9 + 3) + " " + (145 - h) + "v-6"} stroke={near} />
                  {Array.from({ length: 4 }, (_, j) => (
                    <rect
                      key={j}
                      x={i * 9 + 2}
                      y={149 - h + 4 * j}
                      width={2 + (j % 2)}
                      height="1.5"
                      fill={sun}
                      opacity={(i + j) % 3 ? 0.75 : 0.2}
                    />
                  ))}
                </g>
              );
            })}
            <path d="M0 120L26 127V140H54V135H78V145H99V115H120V180H0Z" fill={ink} />
            <path d="M0 156Q70 158 120 132" fill="none" stroke={light} strokeWidth="1.2" />
            <path d="M0 160Q70 162 120 138" fill="none" stroke={mid} strokeWidth=".7" />
          </g>
        ) : (
          <g>
            <path d="M0 110Q40 150 120 92V180H0Z" fill={far} />
            <path d="M0 150Q40 89 120 128V180H0Z" fill={near} />
            <path d="M0 130Q45 159 120 136V180H0Z" fill={ink} />
            <path d="M50 180Q35 155 64 144T73 125Q95 132 74 144T83 180Z" fill={light} opacity=".64" />
          </g>
        )}
      </svg>
      <div className="absolute inset-x-[9%] top-[11%] text-center">
        <div className="mb-[6%] text-[5.4cqw] tracking-[.24em] text-white/80">
          {kind === "book" ? "BOOK" : kind === "tv" ? "SERIES" : "FILM"}
        </div>
        <div className="line-clamp-3 break-words font-serif font-bold leading-[1.32] tracking-wider text-balance text-[11cqw] drop-shadow-sm">
          {title}
        </div>
      </div>
    </div>
  );
}
