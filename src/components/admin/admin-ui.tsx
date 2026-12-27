import type { ReactNode } from "react";
import { useTaskProofUrl } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const KPI_COLOR = {
  yellow: "text-yellow ring-yellow/30",
  red: "text-red ring-red/30",
  cyan: "text-cyan ring-cyan/30",
  green: "text-green ring-green/30",
  violet: "text-violet ring-violet/30",
} as const;

export function KPI({
  label,
  value,
  color = "yellow",
}: {
  label: string;
  value: number;
  color?: keyof typeof KPI_COLOR;
}) {
  return (
    <div className={`glass-panel rounded-xl p-4 ring-1 ring-inset ${KPI_COLOR[color]}`}>
      <p className="font-display text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
        {label}
      </p>
      <p className={`font-display text-2xl font-black tabular-nums ${KPI_COLOR[color].split(" ")[0]}`}>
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
}: {
  title: ReactNode;
  subtitle: ReactNode;
  status: string;
  onApprove: () => void;
  onReject: () => void;
}) {
  return (
    <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-xl p-3">
      <div className="min-w-0">
        <p className="truncate font-display text-sm font-bold">{title}</p>
        <p className="truncate text-xs text-muted-foreground">{subtitle}</p>
      </div>
      {status === "pending" ? (
        <div className="flex gap-2">
          <Button size="sm" variant="success" onClick={onApprove}>
            Approve
          </Button>
          <Button size="sm" variant="cancel" onClick={onReject}>
            Reject
          </Button>
        </div>
      ) : (
        <span
          className={`rounded-full border border-black px-2.5 py-1 font-display text-[11px] font-bold uppercase tracking-wider shadow-[var(--shadow-button)] ${
            status === "approved"
              ? "bg-success text-success-foreground"
              : status === "pending"
                ? "bg-violet text-violet-foreground"
                : "bg-destructive text-destructive-foreground"
          }`}
        >
          {status}
        </span>
      )}
    </div>
  );
}

export function ProofPreview({ path }: { path: string }) {
  const { data: url } = useTaskProofUrl(path);
  if (!url) return null;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="ml-1 inline-block">
      <img
        src={url}
        alt="Submitted proof screenshot"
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
