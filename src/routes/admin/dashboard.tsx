import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowUpFromLine,
  ArrowUpRight,
  Banknote,
  Image as ImageIcon,
  ListChecks,
  ListOrdered,
  Medal,
  Settings,
  Share2,
  Swords,
  Ticket,
  Trophy,
  Users,
  type LucideIcon,
} from "lucide-react";
import { AdminPage } from "@/components/admin/AdminShell";
import { KPI } from "@/components/admin/admin-ui";

export const Route = createFileRoute("/admin/dashboard")({
  ssr: false,
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Admin Dashboard — Esports Royale" },
      {
        name: "description",
        content: "Manage tournaments, tasks, deposits, withdrawals, users and settings.",
      },
      { property: "og:title", content: "Admin Dashboard — Esports Royale" },
      { property: "og:description", content: "Esports Royale administration." },
      { property: "robots", content: "noindex" },
    ],
  }),
  component: AdminDashboard,
});

const SECTIONS = [
  {
    to: "/admin/deposits",
    title: "Deposits",
    description: "Review and approve Royal Coin deposits.",
    icon: Banknote,
    accent: "#ffd400",
    badge: "deposits",
  },
  {
    to: "/admin/withdrawals",
    title: "Withdrawals",
    description: "Approve or reject payout requests.",
    icon: ArrowUpFromLine,
    accent: "#22c55e",
    badge: "withdrawals",
  },
  {
    to: "/admin/tournaments",
    title: "Tournaments",
    description: "Create, edit and delete tournaments.",
    icon: Trophy,
    accent: "#22d3ee",
  },
  {
    to: "/admin/leagues",
    title: "Leagues",
    description: "Create leagues and arrange their tournaments.",
    icon: ListOrdered,
    accent: "#a855f7",
  },
  {
    to: "/admin/social-links",
    title: "Social Links",
    description: "Manage the Connect With Us links on profiles.",
    icon: Share2,
    accent: "#22d3ee",
  },
  {
    to: "/admin/challenges",
    title: "Challenges",
    description: "Moderate challenges and send room details.",
    icon: Swords,
    accent: "#ff4d4d",
  },
  {
    to: "/admin/banners",
    title: "Banners",
    description: "Manage the home page banner carousel.",
    icon: ImageIcon,
    accent: "#ffd400",
  },
  {
    to: "/admin/results",
    title: "Results",
    description: "Publish tournament results and winners.",
    icon: Medal,
    accent: "#ffd400",
  },
  {
    to: "/admin/tasks",
    title: "Tasks",
    description: "Create tasks and review submissions.",
    icon: ListChecks,
    accent: "#22c55e",
    badge: "tasks",
  },
  {
    to: "/admin/users",
    title: "Users",
    description: "Adjust Royal Coins and ban users.",
    icon: Users,
    accent: "#22c55e",
  },
  {
    to: "/admin/codes",
    title: "Codes",
    description: "Create and manage redeem codes.",
    icon: Ticket,
    accent: "#ff4d4d",
  },
  {
    to: "/admin/settings",
    title: "Settings",
    description: "Payments, support, terms and rewards.",
    icon: Settings,
    accent: "#a855f7",
  },
] as const satisfies ReadonlyArray<{
  to: string;
  title: string;
  description: string;
  icon: LucideIcon;
  accent: string;
  badge?: "deposits" | "withdrawals" | "tasks";
}>;

function SectionButton({
  to,
  title,
  description,
  icon: Icon,
  accent,
  badge,
}: {
  to: (typeof SECTIONS)[number]["to"];
  title: string;
  description: string;
  icon: LucideIcon;
  accent: string;
  badge?: string;
}) {
  return (
    <Link
      to={to}
      className="group flex items-center gap-3 rounded-2xl border-2 border-black bg-card p-4 shadow-[var(--shadow-card)] transition-[filter,transform,box-shadow] hover:brightness-110 focus-visible:shadow-[0_0_0_2px_var(--ring)] active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-reduce:transition-none"
    >
      <span
        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border-2 border-black"
        style={{ background: accent }}
      >
        <Icon className="h-6 w-6 text-black" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2 font-display text-base font-black uppercase tracking-wide">
          {title}
          {badge ? (
            <span className="rounded-full border border-black bg-gold px-2 py-0.5 font-display text-[11px] font-bold normal-case tracking-normal text-black">
              {badge}
            </span>
          ) : null}
        </span>
        <span className="block text-xs text-muted-foreground">{description}</span>
      </span>
      <ArrowUpRight className="h-5 w-5 shrink-0" style={{ color: accent }} aria-hidden="true" />
    </Link>
  );
}

function AdminDashboard() {
  return (
    <AdminPage title="Overview" description="Choose a section to manage." backFallback="/play">
      {(d) => {
        const pendingDeposits = d.deposits.filter((x) => x.status === "pending").length;
        const pendingPayouts = d.withdrawals.filter((x) => x.status === "pending").length;
        const pendingTasks = d.submissions.filter((x) => x.status === "pending").length;
        const badgeFor = (key?: "deposits" | "withdrawals" | "tasks") => {
          if (key === "deposits")
            return pendingDeposits > 0 ? `${pendingDeposits} pending` : undefined;
          if (key === "withdrawals")
            return pendingPayouts > 0 ? `${pendingPayouts} pending` : undefined;
          if (key === "tasks") return pendingTasks > 0 ? `${pendingTasks} pending` : undefined;
          return undefined;
        };

        return (
          <>
            <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
              <KPI label="Users" value={d.profiles.length} color="cyan" />
              <KPI label="Pending deposits" value={pendingDeposits} color="yellow" />
              <KPI label="Pending payouts" value={pendingPayouts} color="red" />
              <KPI label="Tournaments" value={d.tournaments.length} color="violet" />
              <KPI
                label="Tasks approved"
                value={d.submissions.filter((x) => x.status === "approved").length}
                color="green"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {SECTIONS.map((section) => (
                <SectionButton
                  key={section.to}
                  {...section}
                  badge={badgeFor("badge" in section ? section.badge : undefined)}
                />
              ))}
            </div>
          </>
        );
      }}
    </AdminPage>
  );
}
