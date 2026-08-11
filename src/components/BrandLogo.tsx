import logoAsset from "@/assets/er-logo.png.asset.json";

export function BrandLogo({ className = "h-9 w-9" }: { className?: string }) {
  return (
    <img
      src={logoAsset.url}
      alt="Esports Royale logo"
      className={`${className} rounded-xl object-cover`}
      loading="lazy"
    />
  );
}
