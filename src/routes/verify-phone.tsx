import { useEffect, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CoinIcon } from "@/components/CoinIcon";
import { getMyPhone, sendPhoneOtp, verifyPhoneOtp } from "@/lib/phone.functions";
import { useSession } from "@/hooks/useAuth";

export const Route = createFileRoute("/verify-phone")({
  head: () => ({
    meta: [
      { title: "Verify your phone — Esports Royale" },
      {
        name: "description",
        content: "Confirm your mobile number with a one-time code to unlock deposits, withdrawals and rewards.",
      },
      { property: "og:title", content: "Verify your phone — Esports Royale" },
      { property: "og:description", content: "Confirm your mobile number to activate your account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: VerifyPhonePage,
});

function VerifyPhonePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { userId, loading } = useSession();
  const [code, setCode] = useState("");
  const [phoneInput, setPhoneInput] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loading && !userId) navigate({ to: "/auth", replace: true });
  }, [loading, userId, navigate]);

  const state = useQuery({
    queryKey: ["my-phone", userId],
    enabled: Boolean(userId),
    queryFn: () => getMyPhone({ data: {} }),
  });

  const data = state.data?.ok ? state.data : null;

  useEffect(() => {
    if (data?.verified) navigate({ to: "/play", replace: true });
  }, [data?.verified, navigate]);

  useEffect(() => {
    if (data?.retryInMs) setCooldown(Math.ceil(data.retryInMs / 1000));
  }, [data?.retryInMs]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setInterval(() => setCooldown((s) => (s > 0 ? s - 1 : 0)), 1000);
    return () => clearInterval(t);
  }, [cooldown]);

  async function onSend() {
    setBusy(true);
    try {
      const res = await sendPhoneOtp({ data: { phone: phoneInput || null } });
      if (!res.ok) {
        toast.error(res.error);
        if ("retryInMs" in res && res.retryInMs) setCooldown(Math.ceil(res.retryInMs / 1000));
        return;
      }
      setCooldown(60);
      setPhoneInput("");
      toast.success("Code sent to your phone.");
      state.refetch();
    } catch {
      toast.error("Could not send the code. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function onVerify() {
    setBusy(true);
    try {
      const res = await verifyPhoneOtp({ data: { code } });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Phone number verified!");
      queryClient.invalidateQueries();
      navigate({ to: "/play", replace: true });
    } catch {
      toast.error("Enter the 6-digit code.");
    } finally {
      setBusy(false);
    }
  }

  const phone = data?.phone ?? null;

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-5 py-10">
      <div className="pointer-events-none absolute inset-0 bg-royale" />
      <div className="relative w-full max-w-md">
        <div className="mb-6 flex items-center justify-center gap-2">
          <CoinIcon className="h-9 w-9" />
          <span className="font-display text-xl font-black tracking-wide">ESPORTS ROYALE</span>
        </div>

        <div className="glass-panel space-y-4 rounded-2xl p-6">
          <h1 className="font-display text-lg font-black">Verify your phone number</h1>
          <p className="text-sm text-muted-foreground">
            {phone
              ? `We've sent a 6-digit code to ${phone}. Enter it below to activate your account.`
              : "Add your mobile number to receive a 6-digit verification code."}
          </p>

          {!phone && (
            <div className="space-y-2">
              <Label htmlFor="phone">Mobile number</Label>
              <Input
                id="phone"
                inputMode="numeric"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value.replace(/[^0-9]/g, "").slice(0, 10))}
                placeholder="9876543210"
              />
            </div>
          )}

          {phone && (
            <div className="space-y-2">
              <Label htmlFor="otp">6-digit code</Label>
              <Input
                id="otp"
                inputMode="numeric"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, "").slice(0, 6))}
                placeholder="123456"
                className="text-center font-display text-xl tracking-[0.5em]"
              />
            </div>
          )}

          {phone && (
            <Button variant="glow" className="w-full" disabled={busy || code.length !== 6} onClick={onVerify}>
              {busy ? "Checking…" : "Verify phone"}
            </Button>
          )}

          <Button
            variant="outline"
            className="w-full"
            disabled={busy || cooldown > 0 || (!phone && phoneInput.length !== 10)}
            onClick={onSend}
          >
            {cooldown > 0
              ? `Resend in ${cooldown}s`
              : phone
                ? "Resend code"
                : "Send verification code"}
          </Button>

          <button
            type="button"
            onClick={() => navigate({ to: "/play" })}
            className="w-full text-center text-xs text-muted-foreground hover:text-primary"
          >
            Skip for now — browse without deposits or rewards
          </button>
        </div>
      </div>
    </div>
  );
}
