import { cn } from "@/lib/utils";

function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "animate-pulse rounded-xl border border-black bg-card/70 ring-1 ring-inset ring-white/10",
        className,
      )}
      {...props}
    />
  );
}

export { Skeleton };
