import type { ReactNode } from "react";

export type SlideDirection = "forward" | "backward";

export function PageTransition({
  children,
  direction = "forward",
  animate = true,
  className,
}: {
  children: ReactNode;
  direction?: SlideDirection;
  animate?: boolean;
  className?: string;
}) {
  const animation = animate
    ? direction === "backward"
      ? "page-slide-in-left"
      : "page-slide-in-right"
    : "";

  return (
    <div className={`page-transition ${animation} ${className ?? ""}`.trim()}>{children}</div>
  );
}
