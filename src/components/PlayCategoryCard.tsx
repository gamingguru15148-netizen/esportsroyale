import type { CSSProperties, ComponentType } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight, Crown, Swords, Trophy } from "lucide-react";

export interface PlayCategory {
  to: "/play/tournaments" | "/play/challenges" | "/play/league";
  title: string;
  description: string;
  action: string;
  icon: ComponentType<{ className?: string }>;
  accent: string;
}

export const PLAY_CATEGORIES: PlayCategory[] = [
  {
    to: "/play/tournaments",
    title: "Tournaments",
    description: "Join matches created by Royale admins.",
    action: "Browse matches",
    icon: Trophy,
    accent: "var(--category-tournaments)",
  },
  {
    to: "/play/challenges",
    title: "Challenges",
    description: "Challenge other players in 1v1 or 2v2.",
    action: "Enter the duel lobby",
    icon: Swords,
    accent: "var(--category-challenges)",
  },
  {
    to: "/play/league",
    title: "League",
    description: "Compete across a full season of matches.",
    action: "View the season",
    icon: Crown,
    accent: "var(--category-league)",
  },
];

export function PlayCategoryCard({ category, index }: { category: PlayCategory; index: number }) {
  const Icon = category.icon;
  return (
    <Link
      to={category.to}
      style={{ "--category-accent": category.accent } as CSSProperties}
      className="group relative flex min-h-[128px] items-center gap-4 overflow-hidden rounded-2xl border border-black bg-card p-4 shadow-[var(--shadow-card)] ring-1 ring-inset ring-[#65AFFF]/25 transition-[transform,background-color,box-shadow] duration-200 hover:-translate-y-0.5 hover:bg-surface hover:shadow-[0_10px_26px_rgba(0,0,0,0.45)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background active:translate-y-0 motion-reduce:transition-none motion-reduce:hover:translate-y-0 sm:min-h-[140px] sm:p-5"
    >
      <span
        className="absolute inset-y-0 left-0 w-1.5 bg-[var(--category-accent)]"
        aria-hidden="true"
      />
      <span
        className="pointer-events-none absolute -right-1 -top-5 select-none font-display text-7xl font-black tabular-nums text-white/[0.055] sm:text-8xl"
        aria-hidden="true"
      >
        {String(index + 1).padStart(2, "0")}
      </span>

      <span
        className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-black bg-[color-mix(in_oklab,var(--category-accent)_18%,var(--muted))] text-[var(--category-accent)] shadow-[var(--shadow-button)] ring-1 ring-inset ring-white/15 transition-transform duration-200 group-hover:scale-[1.04] motion-reduce:transition-none sm:h-16 sm:w-16"
        aria-hidden="true"
      >
        <Icon className="h-7 w-7 sm:h-8 sm:w-8" />
      </span>

      <span className="relative min-w-0 flex-1">
        <span className="block font-display text-xl font-black uppercase leading-tight tracking-tight text-white sm:text-2xl">
          {category.title}
        </span>
        <span className="mt-1 block max-w-[34ch] text-sm leading-snug text-muted-foreground sm:text-[15px]">
          {category.description}
        </span>
        <span className="mt-2 block font-display text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--category-accent)] sm:text-[11px]">
          {category.action}
        </span>
      </span>

      <span
        className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-black bg-muted text-white transition-colors duration-200 group-hover:bg-[var(--category-accent)] group-hover:text-black motion-reduce:transition-none"
        aria-hidden="true"
      >
        <ArrowUpRight className="h-5 w-5 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 motion-reduce:transition-none" />
      </span>
    </Link>
  );
}
