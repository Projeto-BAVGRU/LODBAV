import React, { useEffect, useRef, useState } from 'react';

const BACKGROUND_VIDEO_SRC = '/assets/aistudio/Timelapseaeroporto_1__4cecb625.mp4';

interface AppBackgroundProps {
  variant?: 'video' | 'light';
}

export const AppBackground: React.FC<AppBackgroundProps> = ({ variant = 'video' }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (variant !== 'video') return;
    const video = videoRef.current;
    if (!video) return;

    video.defaultMuted = true;
    video.muted = true;
    const playPromise = video.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        // Alguns navegadores móveis aguardam o primeiro frame para iniciar o autoplay mudo
      });
    }
  }, [variant]);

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

      {/* Vídeo de fundo local em loop contínuo, mudo e sem controles */}
      {!videoFailed && (
        <div className="absolute inset-0 overflow-hidden">
          <video
            ref={videoRef}
            src={BACKGROUND_VIDEO_SRC}
            autoPlay
            loop
            muted
            playsInline
            preload="auto"
            disablePictureInPicture
            tabIndex={-1}
            onLoadedData={() => setVideoReady(true)}
            onCanPlay={() => {
              setVideoReady(true);
              const video = videoRef.current;
              if (video && video.paused) {
                video.muted = true;
                video.play().catch(() => {});
              }
            }}
            onError={() => setVideoFailed(true)}
            className={`absolute inset-0 w-full h-full object-cover object-center scale-[1.03] pointer-events-none transition-opacity duration-700 ${
              videoReady ? 'opacity-85' : 'opacity-0'
            }`}
          />
        </div>
      )}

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
