import React from 'react';
import { CopyPlus, FilePlus2, Loader2 } from 'lucide-react';
import type { AuthUser } from '../types/report';

interface HomeLauncherViewProps {
  currentUser: AuthUser;
  isGuest: boolean;
  loadingPreviousDay?: boolean;
  onStartNewReport: () => void;
  onUsePreviousDayData: () => void;
}

export const HomeLauncherView: React.FC<HomeLauncherViewProps> = ({
  currentUser,
  loadingPreviousDay = false,
  onStartNewReport,
  onUsePreviousDayData,
}) => {
  return (
    <main className="relative flex-1 flex flex-col items-center justify-center px-4 sm:px-6 py-12 sm:py-16">
      {/* Conteúdo central */}
      <div className="relative z-10 w-full max-w-3xl mx-auto flex flex-col items-center text-center">
        <h2 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white text-balance leading-[1.12] mb-9 sm:mb-10 drop-shadow-[0_2px_14px_rgba(0,0,0,0.65)]">
          Olá, <span className="text-amber-300">{currentUser.nome}</span>!
        </h2>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3.5 w-full sm:w-auto">
          <button
            type="button"
            onClick={onStartNewReport}
            disabled={loadingPreviousDay}
            className="inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-emerald-950 text-sm sm:text-base font-bold whitespace-nowrap shadow-lg shadow-black/25 transition-colors duration-150 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200 focus-visible:ring-offset-2 focus-visible:ring-offset-emerald-950"
          >
            <FilePlus2 className="w-4 h-4 shrink-0" />
            <span>Novo Registro</span>
          </button>

          <button
            type="button"
            onClick={onUsePreviousDayData}
            disabled={loadingPreviousDay}
            className="inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-lg bg-white/12 hover:bg-white/20 text-white border border-white/30 hover:border-white/55 backdrop-blur-xs text-sm sm:text-base font-semibold whitespace-nowrap shadow-lg shadow-black/20 transition-colors duration-150 cursor-pointer disabled:opacity-60 disabled:cursor-wait focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200 focus-visible:ring-offset-2 focus-visible:ring-offset-emerald-950"
          >
            {loadingPreviousDay ? (
              <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
            ) : (
              <CopyPlus className="w-4 h-4 shrink-0 text-amber-300" />
            )}
            <span>
              {loadingPreviousDay ? 'Carregando...' : 'Usar Dados do Dia Anterior'}
            </span>
          </button>
        </div>
      </div>
    </main>
  );
};
