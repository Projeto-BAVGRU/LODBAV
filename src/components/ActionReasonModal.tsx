import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, History, Loader2, RotateCcw, ShieldAlert, X } from 'lucide-react';
import type { AuthUser } from '../types/report';

export type ActionReasonMode = 'edit' | 'delete' | 'restore';

interface ActionReasonModalProps {
  isOpen: boolean;
  mode: ActionReasonMode;
  reportNumber?: number;
  currentVersion?: number;
  actor: AuthUser;
  submitting?: boolean;
  onCancel: () => void;
  onConfirm: (reason: string) => void | Promise<void>;
}

export const ActionReasonModal: React.FC<ActionReasonModalProps> = ({
  isOpen,
  mode,
  reportNumber,
  currentVersion = 1,
  actor,
  submitting = false,
  onCancel,
  onConfirm,
}) => {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setReason('');
    setError(null);
    const id = window.setTimeout(() => textareaRef.current?.focus(), 40);
    return () => window.clearTimeout(id);
  }, [isOpen, mode]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onCancel();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, submitting, onCancel]);

  if (!isOpen) return null;

  const regLabel = reportNumber ? `#${reportNumber}` : 'selecionado';
  const nextVersion = currentVersion + 1;

  const meta =
    mode === 'edit'
      ? {
          title: `Confirmar Reedição do Registro ${regLabel}`,
          subtitle: `Será gravada a Versão ${nextVersion} preservando a Versão ${currentVersion} intacta na auditoria.`,
          headerBg: 'bg-emerald-950',
          icon: <History className="w-4 h-4 text-amber-400" />,
          notice:
            'O relatório original permanece imutável no histórico de versões. Informe o motivo da alteração para constar no log e no selo do PDF.',
          placeholder:
            'Ex.: Inclusão de PT emitida após encerramento ou correção do prefixo da frota liberada...',
          confirmLabel: `Gravar Versão ${nextVersion}`,
          confirmClass: 'bg-emerald-800 hover:bg-emerald-900 text-white',
        }
      : mode === 'delete'
        ? {
            title: `Excluir Registro ${regLabel} (Auditoria)`,
            subtitle:
              'O registro não será apagado do banco de dados; ele será movido para a aba Excluídos (Auditoria).',
            headerBg: 'bg-red-950',
            icon: <ShieldAlert className="w-4 h-4 text-red-300" />,
            notice:
              'Por segurança anti-adulteração, todas as versões anteriores e o motivo desta exclusão permanecem permanentemente registrados.',
            placeholder:
              'Ex.: Registro lançado em duplicidade para o mesmo turno e mesma data...',
            confirmLabel: 'Confirmar Exclusão Auditada',
            confirmClass: 'bg-red-700 hover:bg-red-800 text-white',
          }
        : {
            title: `Restaurar Registro ${regLabel}`,
            subtitle:
              'O relatório voltará para a listagem ativa mantendo todo o histórico de auditoria.',
            headerBg: 'bg-emerald-950',
            icon: <RotateCcw className="w-4 h-4 text-amber-400" />,
            notice:
              'A restauração gera uma nova entrada permanente no log de atividades com data, hora e responsável.',
            placeholder: 'Ex.: Exclusão realizada por engano; relatório válido para o turno...',
            confirmLabel: 'Restaurar Registro',
            confirmClass: 'bg-emerald-800 hover:bg-emerald-900 text-white',
          };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = reason.trim();
    if (cleaned.length < 5) {
      setError('Descreva a justificativa com pelo menos 5 caracteres.');
      textareaRef.current?.focus();
      return;
    }
    setError(null);
    await onConfirm(cleaned);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={meta.title}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[1px]"
    >
      <div
        onClick={() => {
          if (!submitting) onCancel();
        }}
        className="absolute inset-0"
      />
      <div className="relative w-full max-w-lg bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden">
        <div
          className={`px-5 py-3.5 ${meta.headerBg} text-white flex items-center justify-between gap-3`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {meta.icon}
            <div className="min-w-0">
              <h3 className="text-sm font-bold leading-tight truncate">{meta.title}</h3>
              <p className="text-[11px] text-white/80 truncate mt-0.5">{meta.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onCancel}
            aria-label="Fechar modal"
            className="p-1.5 rounded-lg text-white/75 hover:text-white hover:bg-white/10 transition cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4">
          <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 leading-relaxed">
            {meta.notice}
          </div>

          <div className="flex items-center justify-between text-xs text-slate-500 border-b border-slate-200 pb-2">
            <span>
              Responsável:{' '}
              <strong className="text-slate-900">{actor.nome}</strong> (
              {actor.role === 'superadmin'
                ? 'Superadministrador'
                : actor.role === 'admin'
                  ? 'Administrador'
                  : 'Usuário Comum'}
              )
            </span>
            <span className="tabular-nums">
              {new Date().toLocaleString('pt-BR', {
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
          </div>

          <div>
            <label
              htmlFor="audit-reason-input"
              className="block text-xs font-semibold text-slate-800 mb-1.5"
            >
              Justificativa obrigatória <span className="text-red-600">*</span>
            </label>
            <textarea
              id="audit-reason-input"
              ref={textareaRef}
              rows={3}
              maxLength={500}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                if (error) setError(null);
              }}
              placeholder={meta.placeholder}
              disabled={submitting}
              className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700 resize-y"
            />
            <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
              <span>Mínimo de 5 caracteres</span>
              <span className="tabular-nums">{reason.trim().length}/500</span>
            </div>
          </div>

          {error && (
            <div className="flex items-center gap-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="pt-1 flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={onCancel}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md transition cursor-pointer disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md transition cursor-pointer disabled:opacity-60 ${meta.confirmClass}`}
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{meta.confirmLabel}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
