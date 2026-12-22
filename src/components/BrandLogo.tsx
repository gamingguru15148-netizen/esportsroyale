export function BrandLogo({ className = "h-9 w-9" }: { className?: string }) {
  return (
    <img
      src="/favicon.png"
      alt="Esports Royale logo"
      className={`${className} rounded-lg border border-black object-cover shadow-[var(--shadow-button)] ring-1 ring-inset ring-[#65AFFF]/25`}
      loading="lazy"
    />
  );
}
