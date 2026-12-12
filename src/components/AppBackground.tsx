import React from 'react';

interface AppBackgroundProps {
  variant?: 'video' | 'abstract' | 'light';
}

export const AppBackground: React.FC<AppBackgroundProps> = ({ variant = 'abstract' }) => {
  if (variant === 'light') {
    return (
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none no-print bg-[#f1f5f9]"
      >
        {/* Fundo claro arquitetônico */}
        <div className="absolute inset-0 bg-gradient-to-br from-slate-50 via-[#f1f5f9] to-emerald-50/45" />

        {/* Brilhos direcionais sutis na paleta esmeralda + âmbar */}
        <div className="absolute -top-36 -left-32 w-[520px] h-[520px] rounded-full bg-emerald-600/[0.06] blur-3xl" />
        <div className="absolute -bottom-44 -right-32 w-[560px] h-[560px] rounded-full bg-amber-400/[0.08] blur-3xl" />

        {/* Malha técnica discreta */}
        <svg
          className="absolute inset-0 w-full h-full text-emerald-950"
          xmlns="http://www.w3.org/2000/svg"
          preserveAspectRatio="xMidYMid slice"
          viewBox="0 0 1440 900"
        >
          <defs>
            <pattern
              id="app-tech-grid-light"
              width="48"
              height="48"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M 48 0 L 0 0 0 48"
                fill="none"
                stroke="currentColor"
                strokeOpacity="0.045"
                strokeWidth="1"
              />
            </pattern>
          </defs>
          <rect width="1440" height="900" fill="url(#app-tech-grid-light)" />
        </svg>
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none no-print bg-[#03231b]"
    >
      {/* Base verde esmeralda moderna com profundidade suave */}
      <div className="absolute inset-0 bg-[linear-gradient(135deg,#021b15_0%,#05362a_48%,#03251d_100%)]" />

      {/* Iluminação ambiente difusa para profundidade sutil */}
      <div className="absolute -top-48 -right-40 w-[680px] h-[680px] rounded-full bg-emerald-500/[0.11] blur-3xl" />
      <div className="absolute -bottom-56 -left-44 w-[640px] h-[640px] rounded-full bg-teal-400/[0.06] blur-3xl" />

      {/* Arte abstrata minimalista com traços finos quase imperceptíveis */}
      <svg
        className="absolute inset-0 w-full h-full"
        xmlns="http://www.w3.org/2000/svg"
        preserveAspectRatio="xMidYMid slice"
        viewBox="0 0 1440 900"
      >
        <defs>
          <linearGradient id="fine-emerald-stroke-a" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#a7f3d0" stopOpacity="0" />
            <stop offset="35%" stopColor="#a7f3d0" stopOpacity="0.14" />
            <stop offset="70%" stopColor="#6ee7b7" stopOpacity="0.1" />
            <stop offset="100%" stopColor="#a7f3d0" stopOpacity="0" />
          </linearGradient>

          <linearGradient id="fine-emerald-stroke-b" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#d1fae5" stopOpacity="0" />
            <stop offset="45%" stopColor="#a7f3d0" stopOpacity="0.1" />
            <stop offset="100%" stopColor="#d1fae5" stopOpacity="0" />
          </linearGradient>

          <linearGradient id="fine-gold-accent" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#f5e1b9" stopOpacity="0" />
            <stop offset="48%" stopColor="#f5e1b9" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#f5e1b9" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Feixe superior direito — curvas fluidas ultrafinas */}
        <g fill="none" stroke="url(#fine-emerald-stroke-a)">
          <path d="M 420 -80 C 660 220, 1020 320, 1520 140" strokeWidth="1" />
          <path d="M 490 -90 C 720 190, 1060 285, 1520 105" strokeWidth="0.85" opacity="0.8" />
          <path d="M 560 -100 C 780 160, 1100 250, 1520 70" strokeWidth="0.75" opacity="0.6" />
          <path d="M 630 -110 C 840 130, 1140 215, 1520 35" strokeWidth="0.65" opacity="0.45" />
        </g>

        {/* Feixe inferior esquerdo — curvas contrapontas sutis */}
        <g fill="none" stroke="url(#fine-emerald-stroke-b)">
          <path d="M -80 560 C 260 470, 560 640, 920 960" strokeWidth="1" />
          <path d="M -80 610 C 240 520, 520 690, 850 960" strokeWidth="0.85" opacity="0.8" />
          <path d="M -80 660 C 220 570, 480 740, 780 960" strokeWidth="0.75" opacity="0.6" />
          <path d="M -80 710 C 200 620, 440 790, 710 960" strokeWidth="0.65" opacity="0.45" />
        </g>

        {/* Traço diagonal solitário em dourado champanhe quase imperceptível */}
        <path
          d="M -60 880 C 420 620, 920 380, 1500 20"
          fill="none"
          stroke="url(#fine-gold-accent)"
          strokeWidth="1"
        />

        {/* Arco geométrico minimalista de grande raio */}
        <circle
          cx="1260"
          cy="760"
          r="460"
          fill="none"
          stroke="#a7f3d0"
          strokeOpacity="0.06"
          strokeWidth="0.85"
        />
        <circle
          cx="1260"
          cy="760"
          r="520"
          fill="none"
          stroke="#a7f3d0"
          strokeOpacity="0.04"
          strokeWidth="0.75"
        />
      </svg>

      {/* Vinheta delicada para manter foco central */}
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_35%,rgba(1,16,12,0.42)_100%)]" />
    </div>
  );
};
