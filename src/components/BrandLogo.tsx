export function BrandLogo({ className = "h-9 w-9" }: { className?: string }) {
  return (
    <img
      src="/favicon.png"
      alt="Esports Royale logo"
      className={`${className} rounded-xl object-cover`}
      loading="lazy"
    />
  );
}
