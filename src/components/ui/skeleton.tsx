import { cn } from "@/lib/utils";

function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "animate-pulse rounded-xl border border-black bg-card/70 ring-1 ring-inset ring-[#65AFFF]/25",
        className,
      )}
      {...props}
    />
  );
}

export { Skeleton };
