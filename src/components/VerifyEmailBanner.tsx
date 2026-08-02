import { Link } from "@tanstack/react-router";
import { ShieldAlert } from "lucide-react";
import { useProfile } from "@/hooks/useAuth";

export function VerifyEmailBanner() {
  const { data: profile } = useProfile();
  if (!profile || profile.email_verified) return null;

  return (
    <div className="border-b border-primary/30 bg-primary/10">
      <Link
        to="/verify-email"
        className="mx-auto flex max-w-3xl items-center gap-2 px-4 py-2 text-[11px] font-semibold text-primary"
      >
        <ShieldAlert className="h-4 w-4 shrink-0" />
        <span className="flex-1">
          Verify your email to unlock deposits, withdrawals, and rewards
        </span>
        <span className="underline">Verify</span>
      </Link>
    </div>
  );
}
