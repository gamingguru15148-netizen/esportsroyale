import { useCallback, useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RefreshCw } from "lucide-react";

export type CaptchaState = { a: number; b: number; answer: string };

export function newCaptcha(): CaptchaState {
  return {
    a: Math.floor(Math.random() * 9) + 1,
    b: Math.floor(Math.random() * 9) + 1,
    answer: "",
  };
}

export function isCaptchaValid(c: CaptchaState) {
  return Number(c.answer) === c.a + c.b;
}

export function MathCaptcha({
  value,
  onChange,
}: {
  value: CaptchaState;
  onChange: (next: CaptchaState) => void;
}) {
  const refresh = useCallback(() => onChange(newCaptcha()), [onChange]);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  return (
    <div className="space-y-2">
      <Label htmlFor="captcha">Captcha</Label>
      <div className="flex items-center gap-2">
        <div className="flex h-11 min-w-24 items-center justify-center rounded-lg border border-black bg-muted px-3 font-display text-base font-bold tracking-widest text-accent shadow-[var(--shadow-button)] ring-1 ring-inset ring-[#65AFFF]/25 select-none">
          {mounted ? `${value.a} + ${value.b}` : "? + ?"}
        </div>
        <button
          type="button"
          onClick={refresh}
          aria-label="New question"
          className="flex h-11 w-11 items-center justify-center rounded-lg border border-black bg-secondary text-muted-foreground shadow-[var(--shadow-button)] ring-1 ring-inset ring-[#65AFFF]/25 transition-colors hover:bg-surface hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <RefreshCw className="h-4 w-4" />
        </button>
        <Input
          id="captcha"
          inputMode="numeric"
          autoComplete="off"
          placeholder="Answer"
          value={value.answer}
          onChange={(e) => onChange({ ...value, answer: e.target.value.replace(/[^0-9-]/g, "") })}
          className="flex-1"
        />
      </div>
    </div>
  );
}
