import { Link } from "@tanstack/react-router";
import { ArrowUpRight, Trophy } from "lucide-react";
import {
  ADMIN_GROUPS,
  type AdminBadgeKey,
  type AdminGroup,
  type AdminSection,
} from "@/components/admin/admin-sections";

function SectionButton({
  section,
  accent,
  badge,
}: {
  section: AdminSection;
  accent: string;
  badge?: string;
}) {
  const Icon = section.icon;
  return (
    <Link
      to={section.to}
      className="group flex items-center gap-3 rounded-xl border border-black bg-muted/50 p-3 shadow-[var(--shadow-button)] ring-1 ring-inset ring-[#65AFFF]/25 transition-colors hover:bg-muted/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      <span
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-black"
        style={{ background: accent }}
      >
        <Icon className="h-5 w-5 text-black" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2 font-display text-sm font-black uppercase tracking-wide text-heading">
          {section.title}
          {badge ? (
            <span className="rounded-full border border-black bg-gold px-2 py-0.5 font-display text-[10px] font-bold normal-case tracking-normal text-black">
              {badge}
            </span>
          ) : null}
        </span>
        <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">
          {section.description}
        </span>
      </span>
      <ArrowUpRight
        className="h-4 w-4 shrink-0 text-gold transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 motion-reduce:transition-none"
        aria-hidden="true"
      />
    </Link>
  );
}

function SectionGroup({
  group,
  badgeFor,
}: {
  group: AdminGroup;
  badgeFor: (key?: AdminBadgeKey) => string | undefined;
}) {
  const GroupIcon = group.icon;
  return (
    <section
      aria-labelledby={`admin-group-${group.id}`}
      className="glass-panel rounded-xl p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-black"
            style={{ background: group.accent }}
          >
            <GroupIcon className="h-5 w-5 text-black" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="font-display text-[10px] font-bold uppercase tracking-[0.24em] text-accent">
              {group.label}
            </p>
            <h2
              id={`admin-group-${group.id}`}
              className="font-display text-base font-black uppercase tracking-wide text-heading"
            >
              {group.title}
            </h2>
            <p className="mt-0.5 text-xs leading-snug text-muted-foreground">{group.description}</p>
          </div>
        </div>
        {group.id === "play" && (
          <Link
            to="/leaderboard"
            className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border border-black bg-surface px-3 font-display text-[10px] font-bold uppercase tracking-wider text-accent shadow-[var(--shadow-button)] ring-1 ring-inset ring-[#65AFFF]/25 transition-colors hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
            Leaderboard
          </Link>
        )}
      </div>

      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {group.sections.map((section) => (
          <SectionButton
            key={section.to}
            section={section}
            accent={group.accent}
            badge={badgeFor(section.badge)}
          />
        ))}
      </div>
    </section>
  );
}

export function AdminSectionGroups({
  badgeFor,
}: {
  badgeFor: (key?: AdminBadgeKey) => string | undefined;
}) {
  return (
    <div className="space-y-4">
      {ADMIN_GROUPS.map((group) => (
        <SectionGroup key={group.id} group={group} badgeFor={badgeFor} />
      ))}
    </div>
  );
}
