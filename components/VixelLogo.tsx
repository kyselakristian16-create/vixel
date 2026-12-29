type Props = {
  className?: string;
  showText?: boolean;
  textClassName?: string;
};

/** Vixel logo – voxelové V v gradientu modrá → fialová → tyrkysová. */
export default function VixelLogo({ className = "h-9 w-9", showText = true, textClassName = "" }: Props) {
  return (
    <span className="inline-flex items-center gap-2.5">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/vixel-logo.svg" alt="Vixel" className={className} />
      {showText && (
        <span className={`text-lg font-extrabold tracking-tight ${textClassName}`}>Vixel</span>
      )}
    </span>
  );
}
