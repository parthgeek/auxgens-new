export default function SantaCap({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 120 100"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id="santa-cap-red" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#e63946" />
          <stop offset="0.6" stopColor="#c81d2b" />
          <stop offset="1" stopColor="#9d1220" />
        </linearGradient>
        <linearGradient id="santa-cap-fur" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#dde6ee" />
        </linearGradient>
        <radialGradient id="santa-cap-pom" cx="0.38" cy="0.35" r="0.7">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#d6e0ea" />
        </radialGradient>
      </defs>

      {/* Hat body: rises from the band and flops over to the right */}
      <path
        d="M14 72 C 18 44, 36 14, 64 9 C 86 5, 104 20, 108 50 C 101 41, 92 35, 82 36 C 88 48, 92 60, 95 72 Z"
        fill="url(#santa-cap-red)"
      />
      {/* Fold shadow along the inner edge of the flop */}
      <path
        d="M82 36 C 92 35, 101 41, 108 50 C 98 44, 90 42, 84 43 Z"
        fill="#7f0d18"
        opacity="0.45"
      />
      {/* Soft highlight on the crown */}
      <path
        d="M28 58 C 32 40, 44 22, 60 16 C 48 26, 40 42, 36 60 Z"
        fill="#ffffff"
        opacity="0.18"
      />

      {/* Fur band */}
      <rect x="4" y="64" width="100" height="22" rx="11" fill="url(#santa-cap-fur)" />
      <path
        d="M10 70 q 6 -4 12 0 t 12 0 t 12 0 t 12 0 t 12 0 t 12 0 t 12 0"
        stroke="#c9d5e0"
        strokeWidth="1.6"
        fill="none"
        strokeLinecap="round"
        opacity="0.7"
      />

      {/* Pom-pom */}
      <circle cx="108" cy="52" r="10" fill="url(#santa-cap-pom)" />
    </svg>
  );
}
