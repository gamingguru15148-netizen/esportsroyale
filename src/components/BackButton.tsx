import { useNavigate, useRouter } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";

export function BackButton({ fallback = "/play" }: { fallback?: "/play" | "/admin/dashboard" }) {
  const router = useRouter();
  const navigate = useNavigate();

  function goBack() {
    if (router.history.canGoBack()) {
      router.history.back();
    } else {
      void navigate({ to: fallback });
    }
  }

  return (
    <button
      type="button"
      onClick={goBack}
      aria-label="Go back"
      title="Go back"
      className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-black bg-gold text-black shadow-[var(--shadow-button)] transition-[filter,transform] hover:brightness-105 active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-reduce:transition-none"
    >
      <ArrowLeft className="h-5 w-5" strokeWidth={3} aria-hidden="true" />
    </button>
  );
}
