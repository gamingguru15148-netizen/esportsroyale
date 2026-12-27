import { Toaster as Sonner } from "sonner";

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      className="toaster group"
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:border group-[.toaster]:border-black group-[.toaster]:bg-popover group-[.toaster]:font-sans group-[.toaster]:text-foreground group-[.toaster]:shadow-[var(--shadow-card)] group-[.toaster]:ring-1 group-[.toaster]:ring-inset group-[.toaster]:ring-[#65AFFF]/25",
          description: "group-[.toast]:text-muted-foreground",
          actionButton:
            "group-[.toast]:bg-primary group-[.toast]:font-display group-[.toast]:font-bold group-[.toast]:text-primary-foreground",
          cancelButton:
            "group-[.toast]:bg-muted group-[.toast]:font-display group-[.toast]:font-bold group-[.toast]:text-foreground",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
