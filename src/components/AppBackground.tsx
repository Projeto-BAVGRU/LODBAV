import React, { useState } from 'react';

const YOUTUBE_VIDEO_ID = 'Y9WRTypSyf4';
const YOUTUBE_EMBED_SRC = `https://www.youtube.com/embed/${YOUTUBE_VIDEO_ID}?autoplay=1&mute=1&controls=0&loop=1&playlist=${YOUTUBE_VIDEO_ID}&playsinline=1&rel=0&modestbranding=1&iv_load_policy=3&disablekb=1&fs=0`;

interface AppBackgroundProps {
  variant?: 'video' | 'light';
}

export const AppBackground: React.FC<AppBackgroundProps> = ({ variant = 'video' }) => {
  const [imgFailed, setImgFailed] = useState(false);

  if (variant === 'light') {
    return (
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none no-print bg-[#f1f5f9]"
      >
        {/* Fundo claro arquitetônico original */}
        <div className="absolute inset-0 bg-gradient-to-br from-slate-50 via-[#f1f5f9] to-emerald-50/45" />

        {/* Brilhos direcionais sutis na paleta Vibra / BR (esmeralda + âmbar) */}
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
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none no-print bg-[#031914]"
    >
      {/* Base imediata e fallback noturno — Pátio de Guarulhos (GRU) com operação BR / Vibra */}
      {!imgFailed && (
        <img
          src="/src/assets/images/guarulhos_br_night_1796677279714.jpg"
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="absolute inset-0 w-full h-full object-cover object-center opacity-80 scale-[1.01]"
        />
      )}

      {/* Vídeo de fundo em loop contínuo, mudo e sem controles */}
      <div className="absolute inset-0 overflow-hidden">
        <iframe
          src={YOUTUBE_EMBED_SRC}
          title="Vídeo de fundo"
          allow="autoplay; encrypted-media; picture-in-picture"
          referrerPolicy="strict-origin-when-cross-origin"
          tabIndex={-1}
          className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[max(100vw,177.78vh)] h-[max(100vh,56.25vw)] min-w-full min-h-full scale-[1.08] pointer-events-none border-0 opacity-85"
        />
      </div>

      {/* Véu escuro equilibrado para profundidade e contraste nítido dos cartões */}
      <div className="absolute inset-0 bg-gradient-to-b from-slate-950/65 via-emerald-950/45 to-slate-950/75" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(2,44,34,0.18)_0%,rgba(2,12,9,0.68)_100%)]" />

      {/* Brilhos direcionais sutis na paleta Vibra / BR (esmeralda + âmbar) */}
      <div className="absolute -top-36 -left-32 w-[520px] h-[520px] rounded-full bg-emerald-500/[0.08] blur-3xl" />
      <div className="absolute -bottom-44 -right-32 w-[560px] h-[560px] rounded-full bg-amber-400/[0.08] blur-3xl" />

      {/* Malha técnica discreta */}
      <svg
        className="absolute inset-0 w-full h-full text-emerald-200"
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
              strokeOpacity="0.04"
              strokeWidth="1"
            />
          </pattern>
        </defs>
        <rect width="1440" height="900" fill="url(#app-tech-grid)" />
      </svg>
    </div>
  );
};
