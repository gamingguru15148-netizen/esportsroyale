import {
  ArrowUpFromLine,
  Banknote,
  Gamepad2,
  Gift,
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
  Wallet,
  type LucideIcon,
} from "lucide-react";

export type AdminSectionRoute =
  | "/admin/banners"
  | "/admin/challenges"
  | "/admin/codes"
  | "/admin/deposits"
  | "/admin/leagues"
  | "/admin/lucky-draws"
  | "/admin/results"
  | "/admin/settings"
  | "/admin/social-links"
  | "/admin/tasks"
  | "/admin/tournaments"
  | "/admin/users"
  | "/admin/withdrawals";

export type AdminBadgeKey = "deposits" | "withdrawals" | "tasks";

export type AdminSection = {
  to: AdminSectionRoute;
  title: string;
  description: string;
  icon: LucideIcon;
  badge?: AdminBadgeKey;
};

export type AdminGroup = {
  id: "play" | "wallet" | "rewards" | "system";
  label: string;
  title: string;
  description: string;
  accent: string;
  icon: LucideIcon;
  sections: readonly AdminSection[];
};

export const ADMIN_GROUPS: readonly AdminGroup[] = [
  {
    id: "play",
    label: "For Play",
    title: "Play & competitions",
    description: "Banners, tournaments, challenges and results shown to players.",
    accent: "#38e0ff",
    icon: Gamepad2,
    sections: [
      {
        to: "/admin/tournaments",
        title: "Tournaments",
        description: "Create, edit and delete tournaments.",
        icon: Trophy,
      },
      {
        to: "/admin/results",
        title: "Results",
        description: "Publish tournament results and winners.",
        icon: Medal,
      },
      {
        to: "/admin/leagues",
        title: "Leagues",
        description: "Create leagues and arrange their tournaments.",
        icon: ListOrdered,
      },
      {
        to: "/admin/challenges",
        title: "Challenges",
        description: "Review player challenges and send room details.",
        icon: Swords,
      },
      {
        to: "/admin/banners",
        title: "Banners",
        description: "Manage the home page banner carousel.",
        icon: ImageIcon,
      },
    ],
  },
  {
    id: "wallet",
    label: "Wallet",
    title: "Money & payouts",
    description: "Deposits and payout requests for player wallets.",
    accent: "#ffd000",
    icon: Wallet,
    sections: [
      {
        to: "/admin/deposits",
        title: "Deposits",
        description: "Review Royal Coin deposits and manage top-up offers.",
        icon: ArrowUpFromLine,
        badge: "deposits",
      },
      {
        to: "/admin/withdrawals",
        title: "Withdrawals",
        description: "Approve or reject payout requests.",
        icon: Banknote,
        badge: "withdrawals",
      },
    ],
  },
  {
    id: "rewards",
    label: "Rewards",
    title: "Codes, tasks & draws",
    description: "Redeem codes, task submissions and lucky draws.",
    accent: "#ffb020",
    icon: Gift,
    sections: [
      {
        to: "/admin/codes",
        title: "Codes",
        description: "Create and manage redeem codes.",
        icon: Ticket,
      },
      {
        to: "/admin/tasks",
        title: "Tasks",
        description: "Create tasks and review submissions.",
        icon: ListChecks,
        badge: "tasks",
      },
      {
        to: "/admin/lucky-draws",
        title: "Lucky Draws",
        description: "Create draws, prizes and winner videos.",
        icon: Gift,
      },
    ],
  },
  {
    id: "system",
    label: "Admin",
    title: "Players & system",
    description: "Player accounts, social links and panel-wide settings.",
    accent: "#4ade80",
    icon: Settings,
    sections: [
      {
        to: "/admin/users",
        title: "Users",
        description: "Adjust Royal Coins and ban or unban players.",
        icon: Users,
      },
      {
        to: "/admin/social-links",
        title: "Social Links",
        description: "Connect With Us links and live stream status shown on Play.",
        icon: Share2,
      },
      {
        to: "/admin/settings",
        title: "Settings",
        description: "Payments, support, terms and leaderboard rewards.",
        icon: Settings,
      },
    ],
  },
];
