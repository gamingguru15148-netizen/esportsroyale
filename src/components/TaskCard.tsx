import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { CoinAmount } from "@/components/CoinIcon";

export function TaskCard({
  title,
  reward,
  children,
}: {
  title: string;
  reward: number;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <article className="glass-panel rounded-xl p-2">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex min-h-12 w-full items-center justify-between gap-3 rounded-lg px-2 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="min-w-0 flex-1 truncate font-display text-sm font-bold">{title}</span>
        <span className="flex shrink-0 items-center gap-2">
          <CoinAmount value={reward} className="text-accent" />
          <ChevronDown
            aria-hidden="true"
            className={`h-4 w-4 text-muted-foreground transition-transform duration-150 ${open ? "rotate-180" : ""}`}
          />
        </span>
      </button>
      {open && <div className="px-2 pb-2 pt-1">{children}</div>}
    </article>
  );
}
