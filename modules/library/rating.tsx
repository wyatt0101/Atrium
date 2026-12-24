import { useState } from "react";
import { cn } from "@/core/ui";

// 所有尺寸共用同一条轮廓。半星从中间裁切，空白部分保持与未选星星一致。
const outline =
  "M12 1.4C12.66 1.4 13.1 1.8 13.47 2.59L15.76 7.5L21.04 8.13C22.74 8.34 23.15 9.7 21.9 10.91L17.96 14.66L18.98 19.93C19.29 21.56 18.12 22.42 16.68 21.61L12 19L7.32 21.61C5.88 22.42 4.71 21.56 5.02 19.93L6.04 14.66L2.1 10.91C0.85 9.7 1.26 8.34 2.96 8.13L8.24 7.5L10.53 2.59C10.9 1.8 11.34 1.4 12 1.4Z";
const steps = [1, 2, 3, 4, 5];

function StarShape({ fill, large = false }: { fill: number; large?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={cn(
        "block aspect-square w-full overflow-visible",
        large && "motion-safe:transition-transform motion-safe:duration-150",
        large && fill > 0 && "scale-105",
      )}
    >
      <path
        d={outline}
        fill="currentColor"
        className={large ? "text-[#dcdee9] dark:text-[#404150]" : "text-[#d7dae5] dark:text-[#414353]"}
      />
      <path
        d={outline}
        fill="currentColor"
        className={cn(
          "text-[#f5a623] dark:text-[#ffbe48]",
          large && "motion-safe:transition-[clip-path] motion-safe:duration-150",
        )}
        style={{ clipPath: "inset(0 " + (100 - fill * 100) + "% 0 0)" }}
      />
    </svg>
  );
}
function fraction(score: number, n: number) {
  return Math.max(0, Math.min(1, score - n + 1));
}

export function RatingLine({ rating }: { rating: number }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1" aria-label={rating + " 星"}>
      <span className="grid w-[68px] min-w-0 grid-cols-5 sm:w-[74px]">
        {steps.map((n) => (
          <StarShape key={n} fill={fraction(rating, n)} />
        ))}
      </span>
      <span className="text-[11px] font-medium tabular-nums text-foreground/75 sm:text-xs">
        {rating.toFixed(1)}
      </span>
    </span>
  );
}

export function RatingControl({
  rating,
  onChange,
  minimum = false,
}: {
  rating: number | null;
  onChange: (n: number | null) => void;
  minimum?: boolean;
}) {
  const [hover, preview] = useState<number | null>(null);
  const display = hover ?? rating ?? 0;
  const label = minimum ? "最低评分" : "我的评分";
  const empty = minimum ? "不限" : "未评分";
  return (
    <div className="rounded-2xl border border-border/70 bg-background/60 px-3.5 py-3 sm:px-5">
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-medium">{label}</span>
        <button
          type="button"
          disabled={!rating}
          className="text-xs text-muted px-1 py-1 enabled:hover:text-primary disabled:invisible"
          onClick={() => onChange(null)}
        >
          {minimum ? "不限" : "清除评分"}
        </button>
      </div>
      <div className="flex items-center justify-between gap-2">
        <div
          role="radiogroup"
          aria-label={label}
          className="flex h-12 w-full min-w-0 max-w-[246px] touch-manipulation"
          onPointerLeave={() => preview(null)}
          onKeyDown={(e) => {
            const dir =
              e.key === "ArrowRight" || e.key === "ArrowUp"
                ? 1
                : e.key === "ArrowLeft" || e.key === "ArrowDown"
                ? -1
                : 0;
            if (!dir && e.key !== "Home" && e.key !== "End") return;
            e.preventDefault();
            const value =
              e.key === "Home"
                ? 0.5
                : e.key === "End"
                ? 5
                : Math.min(5, Math.max(0.5, (rating ?? 0) + dir * 0.5));
            preview(null);
            onChange(value);
            e.currentTarget.querySelectorAll("button")[value * 2 - 1]?.focus();
          }}
        >
          {steps.map((n) => (
            <div key={n} className="relative flex flex-1 min-w-0 items-center justify-center">
              <span className="pointer-events-none absolute w-[79%] max-w-9">
                <StarShape large fill={fraction(display, n)} />
              </span>
              {[n - 0.5, n].map((value) => (
                <button
                  key={value}
                  aria-label={value + " 星"}
                  role="radio"
                  aria-checked={value === rating}
                  tabIndex={value === (rating ?? 0.5) ? 0 : -1}
                  type="button"
                  className="relative h-full w-1/2 rounded-md cursor-pointer focus-visible:outline-2 focus-visible:outline-primary"
                  onPointerEnter={(e) => {
                    if (e.pointerType === "mouse") preview(value);
                  }}
                  onClick={() => {
                    preview(null);
                    onChange(value);
                  }}
                />
              ))}
            </div>
          ))}
        </div>
        <span
          aria-live="polite"
          className={cn(
            "w-14 shrink-0 text-center font-semibold tabular-nums",
            display ? "text-[24px] tracking-tight text-[#a95a0e] dark:text-amber-300" : "text-xs text-muted",
          )}
        >
          {display ? display.toFixed(1) : empty}
        </span>
      </div>
    </div>
  );
}
