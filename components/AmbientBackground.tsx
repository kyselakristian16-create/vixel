/**
 * Herní 3D pozadí pro dashboard a profil: hluboký fialovo-modrý prostor,
 * plovoucí 3D voxelové krychle, zlaté hexagonální herní mince a jemné logo Vixel.
 */
const CUBES = [
  { x: 130, y: 150, s: 62, d: "0s", o: 0.95, hue: "violet" },
  { x: 360, y: 620, s: 48, d: "-2.4s", o: 0.85, hue: "blue" },
  { x: 1210, y: 170, s: 72, d: "-1.2s", o: 0.95, hue: "blue" },
  { x: 1420, y: 640, s: 54, d: "-3.1s", o: 0.85, hue: "violet" },
  { x: 760, y: 90, s: 38, d: "-0.7s", o: 0.7, hue: "violet" },
  { x: 1020, y: 760, s: 44, d: "-4s", o: 0.75, hue: "blue" },
  { x: 610, y: 780, s: 32, d: "-1.8s", o: 0.6, hue: "violet" },
  { x: 1490, y: 340, s: 36, d: "-2.9s", o: 0.7, hue: "blue" },
];

const COINS = [
  { x: 250, y: 360, r: 34, d: "0s" },
  { x: 1120, y: 330, r: 42, d: "-1.5s" },
  { x: 1380, y: 180, r: 26, d: "-3s" },
  { x: 520, y: 180, r: 22, d: "-2.2s" },
  { x: 880, y: 640, r: 30, d: "-0.8s" },
  { x: 120, y: 720, r: 24, d: "-3.6s" },
  { x: 1480, y: 780, r: 28, d: "-2.6s" },
];

function IsoCube({ x, y, s, hue }: { x: number; y: number; s: number; hue: string }) {
  const top = hue === "violet" ? "#a78bfa" : "#60a5fa";
  const left = hue === "violet" ? "#6d28d9" : "#1d4ed8";
  const right = hue === "violet" ? "#4c1d95" : "#1e3a8a";
  const h = s * 0.58;
  const hh = s * 0.5;
  return (
    <g transform={`translate(${x} ${y})`}>
      <polygon
        points={`0,${-h} ${s},0 0,${h} ${-s},0`}
        transform={`translate(0 ${-hh})`}
        fill={top}
        opacity="0.92"
      />
      <polygon points={`${-s},${-hh} 0,${h - hh} 0,${h + hh} ${-s},${hh - hh + h}`} fill={left} opacity="0.9" />
      <polygon points={`${s},${-hh} 0,${h - hh} 0,${h + hh} ${s},${hh - hh + h}`} fill={right} opacity="0.9" />
      <polyline
        points={`${-s},${-hh} 0,${h - hh} ${s},${-hh}`}
        fill="none"
        stroke="rgba(255,255,255,0.35)"
        strokeWidth="1.5"
      />
    </g>
  );
}

function HexCoin({ x, y, r }: { x: number; y: number; r: number }) {
  const pts = (rad: number) =>
    Array.from({ length: 6 }, (_, i) => {
      const a = (Math.PI / 3) * i + Math.PI / 6;
      return `${(Math.cos(a) * rad).toFixed(2)},${(Math.sin(a) * rad).toFixed(2)}`;
    }).join(" ");
  return (
    <g transform={`translate(${x} ${y})`}>
      <polygon points={pts(r)} fill="#f59e0b" opacity="0.22" transform="scale(1.25)" />
      <polygon points={pts(r)} fill="#fbbf24" stroke="#fde68a" strokeWidth="2" />
      <polygon points={pts(r * 0.72)} fill="none" stroke="#b45309" strokeWidth="1.6" opacity="0.8" />
      <polygon points={pts(r * 0.34)} fill="#fef3c7" opacity="0.85" />
    </g>
  );
}

export default function AmbientBackground() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      {/* Hluboký fialovo-modrý prostor */}
      <div className="absolute inset-0 bg-[radial-gradient(120%_100%_at_50%_0%,#1b1145_0%,#0b1030_45%,#04060f_100%)]" />
      <div className="ambient-orb left-[-12%] top-[-18%] h-[520px] w-[520px] bg-violet-600/35" />
      <div
        className="ambient-orb ambient-orb-rev right-[-10%] top-[8%] h-[460px] w-[460px] bg-blue-600/30"
        style={{ animationDelay: "-4s" }}
      />
      <div
        className="ambient-orb bottom-[-22%] left-[28%] h-[560px] w-[560px] bg-fuchsia-600/20"
        style={{ animationDelay: "-8s" }}
      />

      {/* 3D scéna: voxelové krychle, zlaté hex mince, jemné logo */}
      <svg
        viewBox="0 0 1600 900"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 h-full w-full"
        style={{ filter: "blur(0.8px)" }}
      >
        <defs>
          <radialGradient id="vx-vignette" cx="50%" cy="45%" r="72%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.06" />
            <stop offset="60%" stopColor="#000000" stopOpacity="0.15" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0.65" />
          </radialGradient>
        </defs>

        {COINS.map((c, i) => (
          <g key={`c-${i}`} className="vx-float" style={{ animationDelay: c.d, animationDuration: `${8 + (i % 3) * 2}s` }}>
            <HexCoin x={c.x} y={c.y} r={c.r} />
          </g>
        ))}

        {CUBES.map((c, i) => (
          <g
            key={`b-${i}`}
            className="vx-float"
            opacity={c.o}
            style={{ animationDelay: c.d, animationDuration: `${9 + (i % 4) * 2}s` }}
          >
            <IsoCube x={c.x} y={c.y} s={c.s} hue={c.hue} />
          </g>
        ))}

        <rect width="1600" height="900" fill="url(#vx-vignette)" />
      </svg>

      {/* Jemné logo Vixel v prostoru */}
      <div className="absolute inset-0 flex items-center justify-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/vixel-logo.svg"
          alt=""
          className="vx-float h-[46vmin] w-[46vmin] opacity-[0.07]"
          style={{ filter: "blur(3px) drop-shadow(0 0 60px rgba(139,92,246,0.8))" }}
        />
      </div>

      {/* Jemné rozostření a tmavé sklo */}
      <div className="absolute inset-0 bg-[#050914]/45 backdrop-blur-md" />
      <div className="absolute inset-0 bg-gradient-to-b from-[#050914]/40 via-transparent to-[#050914]/80" />
    </div>
  );
}
