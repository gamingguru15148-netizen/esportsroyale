import type { ReactNode } from "react";
import { useDepositScreenshotUrl, useTaskProofUrl } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function KPI({ label, value }: { label: string; value: number }) {
  return (
    <div className="glass-panel rounded-xl p-4">
      <p className="font-display text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
        {label}
      </p>
      <p className="font-display text-2xl font-black text-accent tabular-nums">
        {value.toLocaleString("en-IN")}
      </p>
    </div>
  );
}

export function Empty({ text }: { text: string }) {
  return (
    <p className="glass-panel rounded-xl p-6 text-center text-sm text-muted-foreground">{text}</p>
  );
}

export function Row({
  title,
  subtitle,
  status,
  onApprove,
  onReject,
  extra,
}: {
  title: ReactNode;
  subtitle: ReactNode;
  status: string;
  onApprove: () => void;
  onReject: () => void;
  extra?: ReactNode;
}) {
  return (
    <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-xl p-3">
      <div className="min-w-0">
        <p className="truncate font-display text-sm font-bold">{title}</p>
        <p className="truncate text-xs text-muted-foreground">{subtitle}</p>
      </div>
      {status === "pending" ? (
        <div className="flex gap-2">
          <Button size="sm" variant="glow" onClick={onApprove}>
            Approve
          </Button>
          <Button size="sm" variant="outline" onClick={onReject}>
            Reject
          </Button>
        </div>
      ) : (
        <span
          className={`rounded-full border border-black px-2.5 py-1 font-display text-[11px] font-bold uppercase tracking-wider shadow-[var(--shadow-button)] ring-1 ring-inset ring-[#65AFFF]/25 ${
            status === "approved"
              ? "bg-success text-success-foreground"
              : "bg-destructive text-destructive-foreground"
          }`}
        >
          {status}
        </span>
      )}
      {extra ? <div className="basis-full">{extra}</div> : null}
    </div>
  );
}

export function ProofPreview({
  path,
  bucket = "task-proofs",
}: {
  path: string;
  bucket?: "task-proofs" | "deposit-screenshots";
}) {
  const { data: taskUrl } = useTaskProofUrl(bucket === "task-proofs" ? path : null);
  const { data: depositUrl } = useDepositScreenshotUrl(
    bucket === "deposit-screenshots" ? path : null,
  );
  const url = bucket === "deposit-screenshots" ? depositUrl : taskUrl;
  if (!url) return null;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="ml-1 inline-block">
      <img
        src={url}
        alt={bucket === "deposit-screenshots" ? "Payment screenshot" : "Submitted proof screenshot"}
        className="h-20 w-20 rounded-md object-cover"
      />
    </a>
  );
}

export function Field({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <Input value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}
