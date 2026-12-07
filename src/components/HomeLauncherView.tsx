import React from 'react';
import { FilePlus2, History } from 'lucide-react';
import type { AuthUser } from '../types/report';

interface HomeLauncherViewProps {
  currentUser: AuthUser;
  isGuest: boolean;
  onStartNewReport: () => void;
  onOpenRecords: () => void;
}

export const HomeLauncherView: React.FC<HomeLauncherViewProps> = ({
  currentUser,
  isGuest,
  onStartNewReport,
  onOpenRecords,
}) => {
  const roleLabel = isGuest
    ? 'Modo Convidado'
    : currentUser.role === 'supervisor'
      ? 'Supervisor'
      : 'Líder de Turno';

  return (
    <main className="relative flex-1 flex flex-col items-center justify-center px-4 sm:px-6 py-12 sm:py-16">
      {/* Conteúdo central */}
      <div className="relative z-10 w-full max-w-3xl mx-auto flex flex-col items-center text-center">
        <div className="flex items-center gap-2 text-xs sm:text-sm font-medium text-emerald-100/90 mb-3 drop-shadow-[0_1px_4px_rgba(0,0,0,0.65)]">
          <span>Olá, {currentUser.nome}</span>
          <span aria-hidden="true" className="text-emerald-300/60">
            ·
          </span>
          <span className="text-amber-300 font-semibold">{roleLabel}</span>
        </div>

        <h2 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white text-balance leading-[1.12] mb-10 sm:mb-12 drop-shadow-[0_2px_14px_rgba(0,0,0,0.65)]">
          O que deseja fazer?
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-7 sm:gap-11 w-full max-w-[496px] justify-items-center">
          {/* Opção 1: Novo Registro (Quadrado, 4px radius, borda 5px) */}
          <button
            type="button"
            onClick={onStartNewReport}
            className="group relative w-full max-w-[216px] aspect-square rounded-[4px] bg-emerald-950/95 hover:bg-amber-400 text-white hover:text-emerald-950 border-[5px] border-emerald-700 hover:border-amber-500 shadow-[0_14px_28px_-4px_rgba(0,0,0,0.55)] hover:shadow-[0_18px_32px_-4px_rgba(0,0,0,0.65)] hover:-translate-y-1 transition-all duration-150 p-5 flex flex-col items-center justify-center gap-4 text-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:ring-offset-2 focus-visible:ring-offset-emerald-950"
          >
            <FilePlus2
              className="w-16 h-16 text-amber-300 group-hover:text-emerald-950 transition-colors"
              strokeWidth={1.6}
            />
            <span className="block text-lg sm:text-xl font-bold tracking-tight text-white group-hover:text-emerald-950 leading-snug transition-colors">
              Novo Registro
            </span>
          </button>

          {/* Opção 2: Registros (Quadrado, 4px radius, borda 5px) */}
          <button
            type="button"
            onClick={onOpenRecords}
            className="group relative w-full max-w-[216px] aspect-square rounded-[4px] bg-white hover:bg-amber-400 text-emerald-950 border-[5px] border-slate-200 hover:border-amber-500 shadow-[0_14px_28px_-4px_rgba(0,0,0,0.5)] hover:shadow-[0_18px_32px_-4px_rgba(0,0,0,0.6)] hover:-translate-y-1 transition-all duration-150 p-5 flex flex-col items-center justify-center gap-4 text-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:ring-offset-2 focus-visible:ring-offset-emerald-950"
          >
            <History
              className="w-16 h-16 text-emerald-800 group-hover:text-emerald-950 transition-colors"
              strokeWidth={1.6}
            />
            <span className="block text-lg sm:text-xl font-bold tracking-tight text-emerald-950 leading-snug transition-colors">
              Registros
            </span>
          </button>
        </div>
      </div>
    </main>
  );
};
