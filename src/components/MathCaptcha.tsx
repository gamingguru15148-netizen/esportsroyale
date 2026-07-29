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
      <Label htmlFor="captcha">Security check</Label>
      <div className="flex items-center gap-2">
        <div className="flex h-10 min-w-24 items-center justify-center rounded-md border border-border bg-secondary px-3 font-display text-base tracking-widest text-accent select-none">
          {mounted ? `${value.a} + ${value.b}` : "? + ?"}
        </div>
        <button
          type="button"
          onClick={refresh}
          aria-label="New question"
          className="flex h-10 w-10 items-center justify-center rounded-md border border-border bg-secondary text-muted-foreground transition-colors hover:text-primary"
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
