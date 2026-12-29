type IconProps = { className?: string };

export function CubeIcon({ className = "h-10 w-10" }: IconProps) {
  return (
    <svg viewBox="0 0 64 64" className={className} fill="none">
      <polygon points="32,6 54,18.5 32,31 10,18.5" fill="#93C5FD" />
      <polygon points="10,18.5 32,31 32,56 10,43.5" fill="#3B82F6" />
      <polygon points="32,31 54,18.5 54,43.5 32,56" fill="#1D4ED8" />
      <polygon points="21,22 32,28 43,22" stroke="#DBEAFE" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function SwordIcon({ className = "h-10 w-10" }: IconProps) {
  return (
    <svg viewBox="0 0 64 64" className={className} fill="none">
      <path d="M51 8l5 5-26 26-6-6L51 8z" fill="#CBD5E1" />
      <path d="M51 8l5 5-26 26-3-3L51 8z" fill="#E2E8F0" />
      <path d="M25 32l7 7-4 4-7-7 4-4z" fill="#F59E0B" />
      <path d="M21 39l5 5-3 3-5-5 3-3z" fill="#B45309" />
      <path d="M16 47l6 6-4 4-6-6 4-4z" fill="#92400E" />
      <circle cx="13" cy="51" r="4" fill="#FBBF24" />
    </svg>
  );
}

export function CrownIcon({ className = "h-10 w-10" }: IconProps) {
  return (
    <svg viewBox="0 0 64 64" className={className} fill="none">
      <path d="M10 22l10 10 12-18 12 18 10-10-4 28H14L10 22z" fill="#FBBF24" />
      <path d="M14 44h36l-2 8H16l-2-8z" fill="#F59E0B" />
      <circle cx="32" cy="40" r="4" fill="#EF4444" />
      <circle cx="20" cy="40" r="3" fill="#3B82F6" />
      <circle cx="44" cy="40" r="3" fill="#10B981" />
      <circle cx="10" cy="22" r="3.5" fill="#FDE68A" />
      <circle cx="32" cy="13" r="4" fill="#FDE68A" />
      <circle cx="54" cy="22" r="3.5" fill="#FDE68A" />
    </svg>
  );
}

export function RocketIcon({ className = "h-10 w-10" }: IconProps) {
  return (
    <svg viewBox="0 0 64 64" className={className} fill="none">
      <path d="M32 5c9 7 13 18 12 30l-8 6h-8l-8-6C19 23 23 12 32 5z" fill="#F8FAFC" />
      <path d="M32 5c5 4 9 10 11 17H21c2-7 6-13 11-17z" fill="#3B82F6" />
      <circle cx="32" cy="27" r="5" fill="#BFDBFE" stroke="#1D4ED8" strokeWidth="2" />
      <path d="M22 32l-8 9 9-2-1-7z" fill="#EF4444" />
      <path d="M42 32l8 9-9-2 1-7z" fill="#EF4444" />
      <path d="M27 43h10l-5 15-5-15z" fill="#F59E0B" />
      <path d="M29.5 44h5L32 53l-2.5-9z" fill="#FDE047" />
    </svg>
  );
}

export function ControllerIcon({ className = "h-10 w-10" }: IconProps) {
  return (
    <svg viewBox="0 0 64 64" className={className} fill="none">
      <path d="M14 22h36c7 0 11 6 12 14 1 8-1 16-7 16-5 0-8-5-11-8H20c-3 3-6 8-11 8-6 0-8-8-7-16 1-8 5-14 12-14z" fill="#334155" />
      <path d="M17 30h10M22 25v10" stroke="#E2E8F0" strokeWidth="3" strokeLinecap="round" />
      <circle cx="42" cy="28" r="3.2" fill="#EF4444" />
      <circle cx="48.5" cy="33" r="3.2" fill="#FBBF24" />
      <circle cx="38" cy="35" r="3.2" fill="#22D3EE" />
      <circle cx="45" cy="39" r="3.2" fill="#34D399" />
    </svg>
  );
}

export function CoinIcon({ className = "h-10 w-10" }: IconProps) {
  return (
    <svg viewBox="0 0 64 64" className={className} fill="none">
      <ellipse cx="32" cy="35" rx="20" ry="20" fill="#D97706" />
      <ellipse cx="32" cy="31" rx="20" ry="20" fill="#FBBF24" />
      <ellipse cx="32" cy="31" rx="14.5" ry="14.5" fill="#FDE68A" />
      <path d="M23 22l9 19 9-19h-5.5L32 30.5 28.5 22H23z" fill="#B45309" />
    </svg>
  );
}

const DOODLES = [
  { Icon: CubeIcon, cls: "left-[4%] top-[18%]", ring: "bg-blue-100", delay: "0s" },
  { Icon: SwordIcon, cls: "left-[13%] bottom-[16%]", ring: "bg-amber-100", delay: "-1.5s" },
  { Icon: CrownIcon, cls: "right-[6%] top-[20%]", ring: "bg-yellow-100", delay: "-3s" },
  { Icon: RocketIcon, cls: "right-[14%] bottom-[17%]", ring: "bg-rose-100", delay: "-2s" },
  { Icon: ControllerIcon, cls: "left-[1%] top-[52%] hidden xl:flex", ring: "bg-violet-100", delay: "-4s" },
  { Icon: CoinIcon, cls: "right-[1%] top-[52%] hidden xl:flex", ring: "bg-emerald-100", delay: "-0.8s" },
];

/** Plovoucí herní odznaky v jemných kruzích kolem hlavního obsahu. */
export default function GameIllustrations() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 hidden lg:block">
      {DOODLES.map(({ Icon, cls, ring, delay }, i) => (
        <div
          key={i}
          className={`absolute ${cls} flex h-24 w-24 items-center justify-center rounded-full border border-white bg-white/70 shadow-[0_18px_50px_-22px_rgba(15,23,42,0.35)] backdrop-blur-sm animate-float`}
          style={{ animationDelay: delay }}
        >
          <span className={`flex h-16 w-16 items-center justify-center rounded-full ${ring}`}>
            <Icon className="h-10 w-10" />
          </span>
        </div>
      ))}
    </div>
  );
}
