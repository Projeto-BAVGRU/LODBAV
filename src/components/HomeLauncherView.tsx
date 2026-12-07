import React from 'react';
import { FilePlus2 } from 'lucide-react';
import type { AuthUser } from '../types/report';

interface HomeLauncherViewProps {
  currentUser: AuthUser;
  isGuest: boolean;
  onStartNewReport: () => void;
  onOpenRecords: () => void;
}

export const HomeLauncherView: React.FC<HomeLauncherViewProps> = ({
  currentUser,
  onStartNewReport,
  onOpenRecords,
}) => {
  return (
    <main className="relative flex-1 flex flex-col items-center justify-center px-4 sm:px-6 py-12 sm:py-16">
      {/* Conteúdo central */}
      <div className="relative z-10 w-full max-w-3xl mx-auto flex flex-col items-center text-center">
        <h2 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white text-balance leading-[1.12] mb-10 sm:mb-12 drop-shadow-[0_2px_14px_rgba(0,0,0,0.65)]">
          Olá, <span className="text-amber-300">{currentUser.nome}</span>!
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-8 sm:gap-12 w-full max-w-[520px] items-center justify-items-center">
          {/* Opção 1: Novo Registro — Moldura / formato de Livro de Ocorrência */}
          <button
            type="button"
            onClick={onStartNewReport}
            aria-label="Novo Registro"
            className="group relative w-[188px] h-[204px] text-left cursor-pointer hover:-translate-y-1.5 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:ring-offset-4 focus-visible:ring-offset-emerald-950 rounded-l-[5px] rounded-r-[12px] drop-shadow-[0_18px_28px_rgba(0,0,0,0.55)]"
          >
            {/* Bloco de páginas (folhas na borda inferior e direita do livro) */}
            <span
              aria-hidden="true"
              className="absolute top-[5px] left-[5px] w-[calc(100%-5px)] h-[calc(100%-5px)] rounded-l-[4px] rounded-r-[11px] bg-gradient-to-b from-slate-100 via-slate-200 to-slate-300 border border-slate-400/70"
            />
            {/* Linhas sutis simulando páginas empilhadas */}
            <span
              aria-hidden="true"
              className="absolute top-[2.5px] left-[2.5px] w-[calc(100%-5px)] h-[calc(100%-5px)] rounded-l-[4px] rounded-r-[11px] bg-white/95 border border-slate-300/80"
            />

            {/* Capa dura do livro */}
            <span className="relative flex w-[calc(100%-5px)] h-[calc(100%-5px)] rounded-l-[5px] rounded-r-[12px] overflow-hidden bg-emerald-950 group-hover:bg-amber-400 border-2 border-emerald-700 group-hover:border-amber-500 transition-colors duration-150">
              {/* Lombada do livro à esquerda */}
              <span
                aria-hidden="true"
                className="relative w-[13px] shrink-0 h-full bg-emerald-900 group-hover:bg-amber-500 border-r border-black/30 shadow-[inset_-3px_0_6px_rgba(0,0,0,0.28)] flex flex-col justify-between py-4 transition-colors duration-150"
              >
                <span className="w-full h-[3px] bg-amber-400/85 group-hover:bg-emerald-950/60" />
                <span className="w-full h-[3px] bg-amber-400/85 group-hover:bg-emerald-950/60" />
              </span>

              {/* Área frontal da capa com moldura gravada */}
              <span className="relative flex-1 p-3 flex">
                <span className="flex-1 rounded-[4px] border border-emerald-700/70 group-hover:border-emerald-950/25 flex flex-col items-center justify-center gap-3.5 px-3 text-center transition-colors duration-150">
                  <FilePlus2
                    className="w-14 h-14 text-amber-300 group-hover:text-emerald-950 transition-colors"
                    strokeWidth={1.6}
                  />
                  <span className="block text-lg font-bold tracking-tight text-white group-hover:text-emerald-950 leading-snug transition-colors">
                    Novo Registro
                  </span>
                </span>
              </span>
            </span>
          </button>

          {/* Opção 2: Registros — Formato de Pasta de Arquivos (estilo Windows) */}
          <button
            type="button"
            onClick={onOpenRecords}
            aria-label="Registros"
            className="group relative w-[228px] h-[204px] text-left cursor-pointer hover:-translate-y-1.5 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:ring-offset-4 focus-visible:ring-offset-emerald-950 drop-shadow-[0_18px_28px_rgba(0,0,0,0.55)]"
          >
            {/* Parte traseira da pasta + aba superior esquerda inclinada (estilo Windows) */}
            <svg
              aria-hidden="true"
              viewBox="0 0 228 204"
              preserveAspectRatio="none"
              className="absolute inset-0 w-full h-full pointer-events-none"
            >
              <path
                d="M 10 2 L 76 2 C 83 2 88 5 92 10 L 106 24 L 216 24 C 222.6 24 228 29.4 228 36 L 228 192 C 228 198.6 222.6 204 216 204 L 12 204 C 5.4 204 0 198.6 0 192 L 0 12 C 0 6.5 4.5 2 10 2 Z"
                className="fill-amber-500 group-hover:fill-amber-600 transition-colors duration-150"
              />
              <path
                d="M 10 2 L 76 2 C 83 2 88 5 92 10 L 106 24 L 216 24 C 222.6 24 228 29.4 228 36"
                fill="none"
                stroke="rgba(255,255,255,0.45)"
                strokeWidth="2"
              />
            </svg>

            {/* Folha de documento branca aparecendo dentro da pasta */}
            <span
              aria-hidden="true"
              className="absolute left-4 right-4 top-[29px] h-8 rounded-t-[4px] bg-white border border-slate-300/90 shadow-xs transition-transform duration-150 group-hover:-translate-y-1"
            />

            {/* Aba frontal da pasta */}
            <span className="absolute left-0 right-0 bottom-0 top-[40px] rounded-tl-[6px] rounded-tr-[10px] rounded-b-[12px] bg-white group-hover:bg-amber-300 border-2 border-amber-500/80 group-hover:border-amber-600 shadow-[inset_0_2px_0_rgba(255,255,255,0.85)] flex flex-col items-center justify-center gap-3.5 px-5 pt-1 text-center transition-colors duration-150">
              <img
                src="/assets/aistudio/vlogo11-removebg-preview_8b4ec160.png"
                alt="Vibra Energia"
                className="h-10 w-auto object-contain block [filter:brightness(0)_saturate(100%)_invert(14%)_sepia(60%)_saturate(1400%)_hue-rotate(128deg)_brightness(92%)_contrast(98%)]"
              />
              <span className="block text-lg sm:text-xl font-bold tracking-tight text-emerald-950 leading-snug transition-colors">
                Registros
              </span>
            </span>
          </button>
        </div>
      </div>
    </main>
  );
};
