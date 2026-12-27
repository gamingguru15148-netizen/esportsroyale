import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-black ring-1 ring-inset ring-[#65AFFF]/25 px-4 font-display text-sm font-bold tracking-wide shadow-[var(--shadow-button)] cursor-pointer transition-[filter,background-color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 disabled:cursor-not-allowed active:translate-y-px [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:brightness-110",
        destructive: "bg-destructive text-destructive-foreground hover:brightness-110",
        outline: "bg-surface text-foreground hover:bg-card",
        secondary: "bg-secondary text-secondary-foreground hover:bg-surface",
        ghost:
          "border-transparent bg-transparent text-muted-foreground shadow-none ring-0 hover:bg-white/10 hover:text-foreground",
        link: "border-transparent bg-transparent text-primary shadow-none ring-0 underline-offset-4 hover:underline",
        glow: "glow bg-primary text-primary-foreground hover:brightness-110",
        success: "glow-success bg-success text-success-foreground hover:brightness-110",
        violet: "glow-violet bg-violet text-violet-foreground hover:brightness-110",
        cyan: "glow-cyan bg-cyan text-accent-foreground hover:brightness-110",
        cancel:
          "border border-destructive/40 bg-destructive/10 text-destructive hover:bg-destructive/20",
      },
      size: {
        default: "h-11 px-4 py-2",
        sm: "h-9 rounded-md px-3 text-xs",
        lg: "h-12 rounded-lg px-8 text-base",
        icon: "h-11 w-11 px-0",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />
    );
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
