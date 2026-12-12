import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Download,
  Eye,
  History,
  Loader2,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {
  ShiftReportDBRow,
  ShiftReportForm,
  ShiftReportRevisionRow,
} from '../types/report';
import { formatDateBR } from '../utils/formatReport';
import { downloadReportPdf } from '../utils/generateReportPdf';
import { formatDateTimeBR, snapshotToShiftReportForm } from '../utils/reportMapper';
import { PersonAvatar } from './PersonAvatar';

interface ReportAuditModalProps {
  report: ShiftReportDBRow | null;
  authToken: string;
  isGuest: boolean;
  guestRevisions?: ShiftReportRevisionRow[];
  onClose: () => void;
  onInspectSnapshot: (snapshotForm: ShiftReportForm) => void;
  onNotify?: (type: 'success' | 'error', message: string) => void;
}

function getActionLabel(action: ShiftReportRevisionRow['action']): {
  label: string;
  textClass: string;
  borderClass: string;
} {
  if (action === 'created') {
    return {
      label: 'Emissão Original',
      textClass: 'text-emerald-800',
      borderClass: 'border-emerald-200 bg-emerald-50/50',
    };
  }
  if (action === 'edited') {
    return {
      label: 'Reedição',
      textClass: 'text-amber-800',
      borderClass: 'border-amber-200 bg-amber-50/50',
    };
  }
  if (action === 'deleted') {
    return {
      label: 'Exclusão Auditada',
      textClass: 'text-red-700',
      borderClass: 'border-red-200 bg-red-50/50',
    };
  }
  return {
    label: 'Restauração',
    textClass: 'text-sky-800',
    borderClass: 'border-sky-200 bg-sky-50/50',
  };
}

export const ReportAuditModal: React.FC<ReportAuditModalProps> = ({
  report,
  authToken,
  isGuest,
  guestRevisions = [],
  onClose,
  onInspectSnapshot,
  onNotify,
}) => {
  const [revisions, setRevisions] = useState<ShiftReportRevisionRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [downloadingRevId, setDownloadingRevId] = useState<string | null>(null);

  useEffect(() => {
    if (!report) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [report, onClose]);

  useEffect(() => {
    if (!report) return;
    if (isGuest) {
      setRevisions(guestRevisions);
      setLoading(false);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    fetch(`/api/reports/${encodeURIComponent(report.id)}/revisions`, {
      headers: { Authorization: `Bearer ${authToken}` },
    })
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as {
          revisions?: ShiftReportRevisionRow[];
          error?: string;
        };
        if (cancelled) return;
        if (!res.ok) {
          setError(data.error || 'Não foi possível carregar o histórico de auditoria.');
          setRevisions([]);
          return;
        }
        setRevisions(Array.isArray(data.revisions) ? data.revisions : []);
      })
      .catch(() => {
        if (!cancelled) {
          setError('Falha de conexão ao consultar a trilha de auditoria.');
          setRevisions([]);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [report, authToken, isGuest, guestRevisions]);

  if (!report) return null;

  const regLabel = report.numero_registro ? `#${report.numero_registro}` : '';

  const handleDownloadSnapshotPdf = async (rev: ShiftReportRevisionRow) => {
    setDownloadingRevId(rev.id);
    try {
      const snapForm = snapshotToShiftReportForm(report, rev);
      const { filename } = await downloadReportPdf(snapForm);
      onNotify?.('success', `PDF da Versão ${rev.version_number} baixado: ${filename}`);
    } catch {
      onNotify?.('error', 'Não foi possível gerar o PDF desta versão.');
    } finally {
      setDownloadingRevId(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Auditoria e versões do Registro ${regLabel}`}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[1px]"
    >
      <div onClick={onClose} className="absolute inset-0" />
      <div className="relative w-full max-w-3xl max-h-[88vh] bg-white rounded-xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 bg-emerald-950 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <History className="w-4 h-4 text-amber-400 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-bold leading-tight truncate">
                Auditoria e Versões — Registro {regLabel}
              </h3>
              <p className="text-xs text-emerald-200 truncate mt-0.5 tabular-nums">
                {formatDateBR(report.data_turno)} · {report.periodo} · Versão atual:{' '}
                v{report.version_count ?? 1}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar auditoria"
            className="p-1.5 rounded-lg text-emerald-200 hover:text-white hover:bg-emerald-900 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center gap-2 text-xs text-slate-600 shrink-0">
          <ShieldCheck className="w-4 h-4 text-emerald-800 shrink-0" />
          <span>
            Trilha imutável: a Versão 1 original e todas as atividades ficam preservadas no banco
            sem possibilidade de alteração ou apagamento.
          </span>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-200">
          {loading ? (
            <div className="p-10 flex items-center justify-center gap-2 text-xs font-medium text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin text-emerald-800" />
              <span>Carregando linha do tempo de auditoria...</span>
            </div>
          ) : error ? (
            <div className="p-6 flex items-center gap-2 text-xs font-medium text-red-700 bg-red-50">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : revisions.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Nenhum registro de atividade encontrado para este relatório.
            </div>
          ) : (
            revisions.map((rev) => {
              const meta = getActionLabel(rev.action);
              const changes = Array.isArray(rev.changed_fields) ? rev.changed_fields : [];

              return (
                <div key={rev.id} className="px-5 py-4 hover:bg-slate-50/70 transition space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-stretch h-12 pr-3 rounded-lg bg-slate-50 border border-slate-200 overflow-hidden gap-3 min-w-0 flex-1">
                      <PersonAvatar
                        name={rev.actor_name || 'Sistema'}
                        size="full"
                        shape="square"
                        className="h-full w-12"
                      />
                      <div className="min-w-0 flex flex-col justify-center space-y-0.5">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                          <span className={`font-bold ${meta.textClass}`}>
                            {meta.label}
                          </span>
                          <span className="text-slate-300">·</span>
                          <span className="font-mono font-semibold text-slate-900 tabular-nums">
                            Versão {rev.version_number}
                          </span>
                          <span className="text-slate-300">·</span>
                          <span className="text-slate-600 tabular-nums">
                            {formatDateTimeBR(rev.created_at)}
                          </span>
                        </div>

                        <div className="text-xs text-slate-700 truncate">
                          Responsável:{' '}
                          <strong className="text-slate-900">
                            {rev.actor_name || 'Não identificado'}
                          </strong>{' '}
                          <span className="text-slate-500">
                            (
                            {rev.actor_role === 'admin' || rev.actor_role === 'superadmin'
                              ? 'Administrador'
                              : rev.actor_role === 'editor'
                                ? 'Editor'
                                : rev.actor_role === 'none'
                                  ? 'Sem Acesso'
                                  : rev.actor_role === 'user'
                                    ? 'Colaborador'
                                    : rev.actor_role === 'supervisor'
                                      ? 'Supervisor'
                                      : 'LT'}
                            )
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          onInspectSnapshot(snapshotToShiftReportForm(report, rev))
                        }
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-emerald-950 bg-slate-100 hover:bg-emerald-50 border border-slate-300 hover:border-emerald-400 rounded-md transition cursor-pointer"
                        title={`Visualizar documento da Versão ${rev.version_number}`}
                      >
                        <Eye className="w-3.5 h-3.5 text-emerald-800" />
                        <span>Ver v{rev.version_number}</span>
                      </button>

                      <button
                        type="button"
                        disabled={downloadingRevId === rev.id}
                        onClick={() => void handleDownloadSnapshotPdf(rev)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md transition cursor-pointer disabled:opacity-60"
                        title={`Baixar PDF da Versão ${rev.version_number}`}
                      >
                        {downloadingRevId === rev.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Download className="w-3.5 h-3.5 text-slate-600" />
                        )}
                        <span>PDF</span>
                      </button>
                    </div>
                  </div>

                  {(rev.reason || changes.length > 0) && (
                    <div className="min-w-0 space-y-2">
                      {rev.reason && (
                        <div
                          className={`px-3 py-1.5 text-xs text-slate-800 border rounded-md ${meta.borderClass}`}
                        >
                          <span className="font-semibold text-slate-900">Motivo: </span>
                          {rev.reason}
                        </div>
                      )}

                      {changes.length > 0 && (
                        <div className="pt-2 border-t border-slate-100">
                          <div className="text-[11px] font-semibold text-slate-500 mb-1">
                            Campos alterados nesta reedição:
                          </div>
                          <ul className="space-y-0.5 text-xs text-slate-700">
                            {changes.map((c, idx) => (
                              <li key={`${rev.id}-${c.field}-${idx}`}>
                                <span className="font-semibold text-slate-900">{c.label}:</span>{' '}
                                <span className="text-slate-600">{c.summary}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500 shrink-0">
          <span className="tabular-nums">{revisions.length} evento(s) registrados</span>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md transition cursor-pointer"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};
