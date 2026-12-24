// 首页横幅右侧的山湖插画。左侧留给问候语，窄屏时保持日轮和远山在画面中。
export function Landscape() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 840 240"
      preserveAspectRatio="xMaxYMid slice"
      className="pointer-events-none absolute inset-y-0 right-0 h-full w-full sm:w-[80%] sm:[mask-image:linear-gradient(to_right,transparent,#000_40%)]"
    >
      <defs>
        <linearGradient id="sky" x2="0" y2="1">
          <stop stopColor="#aebdff" />
          <stop offset=".44" stopColor="#f2d9ef" />
          <stop offset=".7" stopColor="#ffdeb6" />
        </linearGradient>
        <linearGradient id="lake" x2="0" y2="1">
          <stop stopColor="#fcdecd" />
          <stop offset=".45" stopColor="#bcbbef" />
          <stop offset="1" stopColor="#838bdb" />
        </linearGradient>
        <linearGradient id="ridge" x2="0" y2="1">
          <stop stopColor="#7775c6" />
          <stop offset="1" stopColor="#ada5e6" />
        </linearGradient>
        <radialGradient id="halo">
          <stop stopColor="#fffbdc" />
          <stop offset="1" stopColor="#ffe6cd" stopOpacity="0" />
        </radialGradient>
        <path id="pine" d="M0 0l-4 11 2-1-5 10 4-1-6 12 8-2v6h2v-6l8 2-6-12 4 1-5-10 2 1Z" />
      </defs>
      <path fill="url(#sky)" d="M0 0h840v240H0z" />
      <circle fill="url(#halo)" cx="596" cy="101" r="126" />
      <circle fill="#fff9dd" cx="596" cy="101" r="38" />
      <g fill="#fff" opacity=".44">
        <path d="M320 60q25-5 52-5 24-20 53-4 13-2 28 6l41 4Z" />
        <path d="M628 43l35-4q34-26 69-3 35 1 61 7Z" />
        <path d="M519 89l50-4 25 4Z" />
      </g>
      <path
        fill="#c5b1e1"
        d="M0 144L265 95l85 31 61-19 33 6 61-25 15 3 27-9 49 36 20-3 37-19 46-5 52 8 89-20v92H0Z"
      />
      <path
        fill="#a29ad9"
        d="M360 147l104-31 32 7 35-23 17 8 18-4 40 26 62-29 29-18 16-2 34-19 15 5 28-12 50 17v101H360Z"
      />
      <path
        fill="url(#ridge)"
        d="M0 155l280-70 36 7 41-17 65 35 29 5 29 21 22-4 46 19 71-14 46-27 37-2 67-22 71-20v104H0Z"
      />
      <path fill="#7376bf" d="M276 151l88-42 39 6 74 31 61 16 133-28 49-21 42-10 78-46v122H276Z" />
      <path fill="url(#lake)" d="M0 158h840v82H0z" />
      <g stroke="#fff7e2" strokeLinecap="round" opacity=".8">
        <path d="M546 161h90m-70 3h68m-99 3h65m-3 5h26m-67 3h47m-21 4h29m23 3h23m-85 3h25m-12 6h46m-91 5h22m44 5h19m-49 6h28m-11 7h40m-53 11h23M444 178h32m-7 7h47m157-13h38m-46 24h24" />
      </g>
      <g fill="#52599f">
        <path d="M0 124l310-20 80 38 77 7 64 14 26 5H0ZM645 164l84-19 111-49v68Z" />
        {Array.from({ length: 42 }, (_, i) => (
          <use
            key={i}
            href="#pine"
            transform={
              "translate(" +
              (695 + i * 4) +
              " " +
              (145 - i * 1.2 - ((i * 13) % 15)) +
              ") scale(" +
              (0.45 + (i % 7) * 0.065) +
              ")"
            }
          />
        ))}
      </g>
      <path fill="#474d90" d="M0 176l248-54 84 27 118 32 59 10H0ZM624 212q63-9 91-34l125-46v86Z" />
      <g fill="#383e7b">
        <path d="M619 240q78-34 123-45l98-39v84Z" />
        {Array.from({ length: 35 }, (_, i) => {
          const size = 0.7 + ((i * 17) % 11) * 0.105 + i * 0.023;
          return (
            <use
              key={i}
              href="#pine"
              transform={
                "translate(" + (700 + i * 4.5) + " " + (216 - i * 1.2 - 32 * size) + ") scale(" + size + ")"
              }
            />
          );
        })}
        <path d="M0 240V163l282-14 147 46 80 45Z" />
        {[1, 1.3, 0.8, 1.9, 1.15, 0.72, 1.2, 0.6].map((size, i) => (
          <use
            key={i}
            href="#pine"
            transform={
              "translate(" + (355 + i * 14) + " " + (196 + 4 * i - 33 * size) + ") scale(" + size + ")"
            }
          />
        ))}
      </g>
      <g fill="#262e64">
        {[2, 2.9, 1.6, 3.4, 4.2, 2.8].map((size, i) => (
          <use
            key={i}
            href="#pine"
            transform={
              "translate(" + (753 + i * 19) + " " + (246 - i * 4 - 34 * size) + ") scale(" + size + ")"
            }
          />
        ))}
      </g>
      <g fill="none" stroke="#494884" strokeWidth="1.6" strokeLinecap="round">
        <path d="M465 39q8 0 11 6 3-8 12-9m12 25q5-1 8 3 3-6 8-6m-65 8q5-1 9 3 1-5 7-6" />
      </g>
      <g transform="translate(624 171)">
        <path d="M0 11h19l-5 4H4z" fill="#454680" />
        <path d="M10-9V9H0Z" fill="#fff9e6" />
        <path d="M12-5V9h6Z" fill="#e78668" />
      </g>
    </svg>
  );
}
