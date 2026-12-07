import React from 'react';
import { ShiftReportForm } from '../types/report';
import { ReportSheetBody } from './ReportSheetBody';

interface PrintSheetProps {
  form: ShiftReportForm;
}

export const PrintSheet: React.FC<PrintSheetProps> = ({ form }) => {
  return (
    <div className="hidden print-only print-letterhead-page bg-white text-slate-900 min-h-[297mm] w-full flex-col justify-between">
      <div className="shrink-0">
        <div className="relative w-full">
          <div className="relative w-full aspect-[896/48] overflow-hidden">
            <img
              src="/assets/aistudio/papel_timbrado_vibra_3711311a.jpeg"
              alt="Faixa decorativa Papel Timbrado Vibra"
              className="absolute top-0 left-0 w-full h-auto max-w-none block"
            />
            <div className="absolute inset-y-0 left-0 w-[31%] bg-white" />
          </div>
          <div className="absolute left-[12mm] top-[4.8mm]">
            <img
              src="/assets/vibra-logo.png"
              alt="Vibra Energia"
              className="h-[8.5mm] w-auto object-contain block"
            />
          </div>
        </div>
        <div className="mx-[12mm] mt-[3.7mm] border-b border-emerald-900/25" />
      </div>

      <div className="flex-1 px-[12mm] pt-[3.5mm] pb-[3mm]">
        <h3 className="text-center font-bold text-[15px] tracking-wide uppercase text-slate-900 mb-3.5">
          LIVRO DE OCORRÊNCIA DIGITAL — RELATÓRIO DE TURNO
        </h3>

        <ReportSheetBody form={form} />
      </div>

      <div className="shrink-0">
        <div className="mx-[12mm] pt-1.5 pb-2 border-t border-emerald-900/25 flex items-center justify-between gap-2">
          {form.numeroRegistro ? (
            <p className="text-[9.5px] font-semibold uppercase tracking-wider text-emerald-900">
              Registro #{form.numeroRegistro}
              {(form.viewingVersion ?? form.versionCount ?? 1) > 1 || form.viewingVersion
                ? ` · Versão ${form.viewingVersion ?? form.versionCount ?? 1}`
                : ''}
            </p>
          ) : (
            <span />
          )}
          <p className="text-[9.5px] text-slate-500 whitespace-nowrap">
            Gerado em {new Date().toLocaleString('pt-BR')}
          </p>
        </div>
        <div className="relative w-full aspect-[896/60] overflow-hidden">
          <img
            src="/assets/aistudio/papel_timbrado_vibra_3711311a.jpeg"
            alt="Rodapé Papel Timbrado Vibra"
            className="absolute bottom-0 left-0 w-full h-auto max-w-none block"
          />
        </div>
      </div>
    </div>
  );
};
