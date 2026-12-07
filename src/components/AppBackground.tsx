import React from 'react';

export const AppBackground: React.FC = () => {
  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none no-print bg-gradient-to-br from-slate-50 via-emerald-50/45 to-slate-100"
    >
      {/* Brilhos suaves direcionais (paleta Vibra: verde esmeralda + âmbar discreto) */}
      <div className="absolute -top-36 -left-32 w-[520px] h-[520px] rounded-full bg-emerald-600/[0.08] blur-3xl" />
      <div className="absolute -bottom-44 -right-32 w-[560px] h-[560px] rounded-full bg-amber-400/[0.09] blur-3xl" />
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[780px] h-[420px] rounded-full bg-emerald-900/[0.04] blur-3xl" />

      {/* Malha técnica + arcos geométricos de operação aeronáutica */}
      <svg
        className="absolute inset-0 w-full h-full text-emerald-900"
        xmlns="http://www.w3.org/2000/svg"
        preserveAspectRatio="xMidYMid slice"
        viewBox="0 0 1440 900"
      >
        <defs>
          <pattern
            id="app-tech-grid"
            width="48"
            height="48"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M 48 0 L 0 0 0 48"
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.055"
              strokeWidth="1"
            />
          </pattern>
          <linearGradient id="app-diag-band" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#065f46" stopOpacity="0.07" />
            <stop offset="50%" stopColor="#059669" stopOpacity="0.02" />
            <stop offset="100%" stopColor="#022c22" stopOpacity="0.06" />
          </linearGradient>
        </defs>

        <rect width="1440" height="900" fill="url(#app-tech-grid)" />

        {/* Faixas diagonais arquitetônicas */}
        <polygon
          points="0,0 520,0 240,900 0,900"
          fill="url(#app-diag-band)"
        />
        <polygon
          points="1160,0 1440,0 1440,900 940,900"
          fill="url(#app-diag-band)"
        />

        {/* Arcos concêntricos de precisão */}
        <circle
          cx="720"
          cy="450"
          r="260"
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.06"
          strokeWidth="1"
        />
        <circle
          cx="720"
          cy="450"
          r="390"
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.045"
          strokeWidth="1"
          strokeDasharray="6 10"
        />
        <circle
          cx="720"
          cy="450"
          r="540"
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.035"
          strokeWidth="1"
        />

        {/* Linhas de eixo discretas */}
        <line
          x1="0"
          y1="450"
          x2="1440"
          y2="450"
          stroke="currentColor"
          strokeOpacity="0.04"
          strokeWidth="1"
        />
        <line
          x1="720"
          y1="0"
          x2="720"
          y2="900"
          stroke="currentColor"
          strokeOpacity="0.04"
          strokeWidth="1"
        />
      </svg>
    </div>
  );
};
