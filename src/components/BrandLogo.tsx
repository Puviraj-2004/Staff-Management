import Image from "next/image";

export function BrandLogo({
  size = 38,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  return (
    <div
      style={{ width: size, height: size }}
      className={`relative rounded-xl bg-white/95 border border-white shadow-[0_2px_10px_rgba(27,42,128,0.10)] flex items-center justify-center overflow-clip shrink-0 ${className}`}
    >
      <Image
        src="/logo.png"
        alt="Inspire Associates Logo"
        width={size - 4}
        height={size - 4}
        className="object-contain"
        priority
      />
    </div>
  );
}
