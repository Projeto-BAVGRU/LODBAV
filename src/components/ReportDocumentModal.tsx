import React, { useEffect, useState } from 'react';
import { Download, Loader2, Printer, X } from 'lucide-react';
import type { ReportAttachment, ShiftReportForm } from '../types/report';
import { formatDateBR } from '../utils/formatReport';
import { downloadReportPdf, printReportPdf } from '../utils/generateReportPdf';
import { AttachmentLightbox } from './ReportAttachmentsManager';
import { ReportSheetBody } from './ReportSheetBody';

interface ReportDocumentModalProps {
  form: ShiftReportForm | null;
  onClose: () => void;
  onNotify?: (type: 'success' | 'error', message: string) => void;
}

export const ReportDocumentModal: React.FC<ReportDocumentModalProps> = ({
  form,
  onClose,
  onNotify,
}) => {
  const [busyAction, setBusyAction] = useState<'print' | 'pdf' | null>(null);
  const [zoomedAttachment, setZoomedAttachment] = useState<ReportAttachment | null>(null);

  useEffect(() => {
    if (!form) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (zoomedAttachment) {
          setZoomedAttachment(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [form, onClose, zoomedAttachment]);

  if (!form) return null;

  const activeVersion = form.viewingVersion ?? form.versionCount ?? 1;
  const regTitle = form.numeroRegistro ? `Registro #${form.numeroRegistro}` : 'Relatório de Turno';

  const handleDownload = async () => {
    setBusyAction('pdf');
    try {
      const { filename } = await downloadReportPdf(form);
      onNotify?.('success', `PDF baixado: ${filename}`);
    } catch {
      onNotify?.('error', 'Não foi possível gerar o PDF do relatório.');
    } finally {
      setBusyAction(null);
    }
  };

  const handlePrint = async () => {
    setBusyAction('print');
    try {
      await printReportPdf(form);
    } catch {
      onNotify?.('error', 'Não foi possível abrir o PDF para impressão.');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Visualização do ${regTitle}`}
      className="fixed inset-0 z-50 flex flex-col bg-slate-950/75 backdrop-blur-[1px]"
    >
      <div className="shrink-0 bg-emerald-950 text-white border-b border-emerald-800 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-bold leading-tight truncate">
            {regTitle} · Versão {activeVersion}
          </h3>
          <p className="text-xs text-emerald-200 truncate mt-0.5 tabular-nums">
            {formatDateBR(form.dataTurno)} · {form.periodo}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => void handlePrint()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-900 hover:bg-emerald-800 border border-emerald-700 rounded-md transition cursor-pointer disabled:opacity-60"
          >
            {busyAction === 'print' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Printer className="w-3.5 h-3.5 text-amber-300" />
            )}
            <span>Imprimir</span>
          </button>

          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => void handleDownload()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-950 bg-amber-400 hover:bg-amber-300 rounded-md transition cursor-pointer disabled:opacity-60"
          >
            {busyAction === 'pdf' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            <span>Baixar PDF</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar visualização"
            className="p-1.5 rounded-md text-emerald-200 hover:text-white hover:bg-emerald-900 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-auto p-4 sm:p-8 flex justify-center items-start bg-slate-200/95">
        <div className="w-full max-w-[210mm] min-h-[297mm] bg-white shadow-2xl border border-slate-300 flex flex-col justify-between">
          {/* Cabeçalho timbrado Vibra */}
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

          <div className="flex-1 px-5 sm:px-[12mm] py-4">
            <h4 className="text-center font-bold text-sm sm:text-[15px] tracking-wide uppercase text-slate-900 mb-3.5">
              LIVRO DE OCORRÊNCIA DIGITAL — RELATÓRIO DE TURNO
            </h4>
            <ReportSheetBody
              form={form}
              onPreviewAttachment={setZoomedAttachment}
            />
          </div>

          {/* Rodapé timbrado Vibra */}
          <div className="shrink-0">
            <div className="mx-[12mm] pt-1.5 pb-2 border-t border-emerald-900/25 flex items-center justify-between gap-2 text-[10px]">
              <span className="font-semibold uppercase tracking-wider text-emerald-900">
                {form.numeroRegistro
                  ? `Registro #${form.numeroRegistro} · Versão ${activeVersion}`
                  : `Versão ${activeVersion}`}
              </span>
              <span className="text-slate-500">Consulta oficial de registro</span>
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
      </div>
      <AttachmentLightbox
        attachment={zoomedAttachment}
        onClose={() => setZoomedAttachment(null)}
      />
    </div>
  );
};
