import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  ChevronLeft,
  ChevronRight,
  CopyPlus,
  Edit2,
  Eye,
  FileText,
  History,
  Paperclip,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import type {
  AuthUser,
  ReportsRegistryCounts,
  ReportsRegistryScope,
  ShiftReportDBRow,
  ShiftReportForm,
  ShiftReportRevisionRow,
} from '../types/report';
import { formatDateBR, parseShiftPeriod } from '../utils/formatReport';
import { dbRowToShiftReportForm, formatDateTimeBR } from '../utils/reportMapper';
import { ActionReasonModal } from './ActionReasonModal';
import { PersonAvatar } from './PersonAvatar';
import { ReportAuditModal } from './ReportAuditModal';
import { ReportDocumentModal } from './ReportDocumentModal';

interface ReportsRegistryViewProps {
  authToken: string;
  currentUser: AuthUser;
  isGuest?: boolean;
  guestReports?: ShiftReportDBRow[];
  guestRevisionsMap?: Record<string, ShiftReportRevisionRow[]>;
  onGuestDeleteReport?: (reportId: string, reason: string) => void;
  onGuestRestoreReport?: (reportId: string, reason: string) => void;
  onStatsChange?: (stats: {
    showingCount: number;
    totalCount: number;
    scopeLabel: string;
  }) => void;
  onEditReport: (reportForm: ShiftReportForm) => void;
  onLoadAsNewBase: (reportForm: ShiftReportForm) => void;
  onLoadFleetsOnly: (reportForm: ShiftReportForm) => void;
  onBackToNewReport: () => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

const PAGE_SIZE = 50;

const SCOPE_TABS: { key: ReportsRegistryScope; label: string }[] = [
  { key: 'active', label: 'Todos os Relatórios' },
  { key: 'edited', label: 'Reeditados' },
  { key: 'deleted', label: 'Excluídos (Auditoria)' },
];

const SHIFT_FILTERS = ['', '1º Turno', '2º Turno', '3º Turno'] as const;

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function getPreviousMonthISO(): string {
  const now = new Date();
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`;
}

function getCurrentMonthISO(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export const ReportsRegistryView: React.FC<ReportsRegistryViewProps> = ({
  authToken,
  currentUser,
  isGuest = false,
  guestReports = [],
  guestRevisionsMap = {},
  onGuestDeleteReport,
  onGuestRestoreReport,
  onStatsChange,
  onEditReport,
  onLoadAsNewBase,
  onLoadFleetsOnly,
  onBackToNewReport,
  onNotify,
}) => {
  const [scope, setScope] = useState<ReportsRegistryScope>('active');
  const [monthFilter, setMonthFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [shiftFilter, setShiftFilter] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [offset, setOffset] = useState(0);

  const [reports, setReports] = useState<ShiftReportDBRow[]>([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState<ReportsRegistryCounts>({
    active: 0,
    edited: 0,
    deleted: 0,
  });
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [documentForm, setDocumentForm] = useState<ShiftReportForm | null>(null);
  const [auditReport, setAuditReport] = useState<ShiftReportDBRow | null>(null);
  const [reasonModal, setReasonModal] = useState<{
    mode: 'delete' | 'restore';
    report: ShiftReportDBRow;
  } | null>(null);
  const [submittingAction, setSubmittingAction] = useState(false);

  const canManageDeleted = isGuest || currentUser.role === 'supervisor';

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchTerm.trim());
      setOffset(0);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [searchTerm]);

  const computeGuestResult = useCallback(() => {
    const activeAll = guestReports.filter((r) => !r.deleted_at);
    const editedAll = activeAll.filter((r) => (r.version_count ?? 1) > 1);
    const deletedAll = guestReports.filter((r) => Boolean(r.deleted_at));

    let pool =
      scope === 'deleted' ? deletedAll : scope === 'edited' ? editedAll : activeAll;

    let from = dateFrom;
    let to = dateTo;
    if (!from && !to && /^\d{4}-\d{2}$/.test(monthFilter)) {
      const [y, m] = monthFilter.split('-').map(Number);
      const lastDay = new Date(y, m, 0).getDate();
      from = `${monthFilter}-01`;
      to = `${monthFilter}-${String(lastDay).padStart(2, '0')}`;
    }

    if (from) pool = pool.filter((r) => (r.data_turno || '') >= from);
    if (to) pool = pool.filter((r) => (r.data_turno || '') <= to);
    if (shiftFilter) {
      pool = pool.filter((r) => (r.periodo || '').startsWith(shiftFilter));
    }

    const q = normalizeText(debouncedSearch);
    if (q) {
      pool = pool.filter((r) => {
        const hay = normalizeText(
          [
            r.numero_registro ? `#${r.numero_registro} ${r.numero_registro}` : '',
            r.data_turno,
            r.periodo,
            r.supervisao,
            r.editor_lt,
            r.editor,
            r.last_edited_by_name || '',
            r.last_edit_reason || '',
            r.delete_reason || '',
            r.observacoes_extra,
            ...(r.frotas_fora_servico || []).map((f) => `${f.prefixo} ${f.motivo}`),
            ...(r.frotas_hibernacao || []).map((f) => `${f.prefixo} ${f.motivo}`),
            ...(r.frotas_liberadas || []).map((f) => `${f.prefixo} ${f.motivo}`),
            ...(r.ausencias || []).map((a) => a.nome),
            ...(r.pts_lista || []).map((p) => `${p.numero} ${p.emissor || ''}`),
          ].join(' ')
        );
        return hay.includes(q);
      });
    }

    const sorted = [...pool].sort((a, b) => {
      if (scope === 'deleted') {
        return (b.deleted_at || '').localeCompare(a.deleted_at || '');
      }
      const dateCmp = (b.data_turno || '').localeCompare(a.data_turno || '');
      if (dateCmp !== 0) return dateCmp;
      return (b.created_at || '').localeCompare(a.created_at || '');
    });

    setReports(sorted.slice(offset, offset + PAGE_SIZE));
    setTotal(sorted.length);
    setCounts({
      active: activeAll.length,
      edited: editedAll.length,
      deleted: deletedAll.length,
    });
    setErrorMsg(null);
    setLoading(false);
  }, [
    guestReports,
    scope,
    monthFilter,
    dateFrom,
    dateTo,
    shiftFilter,
    debouncedSearch,
    offset,
  ]);

  const fetchReports = useCallback(async () => {
    if (isGuest) {
      computeGuestResult();
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams();
      params.set('scope', scope);
      params.set('limit', String(PAGE_SIZE));
      params.set('offset', String(offset));
      if (monthFilter && !dateFrom && !dateTo) params.set('month', monthFilter);
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);
      if (shiftFilter) params.set('shift', shiftFilter);
      if (debouncedSearch) params.set('q', debouncedSearch);

      const response = await fetch(`/api/reports?${params.toString()}`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = (await response.json().catch(() => ({}))) as {
        reports?: ShiftReportDBRow[];
        total?: number;
        counts?: ReportsRegistryCounts;
        error?: string;
      };

      if (!response.ok) {
        setErrorMsg(data.error || 'Não foi possível carregar os registros de relatórios.');
        setReports([]);
        setTotal(0);
        return;
      }

      setReports(Array.isArray(data.reports) ? data.reports : []);
      setTotal(typeof data.total === 'number' ? data.total : (data.reports?.length ?? 0));
      if (data.counts) {
        setCounts(data.counts);
      }
    } catch {
      setErrorMsg('Falha de conexão ao consultar os registros de relatórios.');
      setReports([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [
    isGuest,
    computeGuestResult,
    scope,
    offset,
    monthFilter,
    dateFrom,
    dateTo,
    shiftFilter,
    debouncedSearch,
    authToken,
  ]);

  useEffect(() => {
    void fetchReports();
  }, [fetchReports]);

  const activeScopeMeta = useMemo(
    () => SCOPE_TABS.find((t) => t.key === scope) ?? SCOPE_TABS[0],
    [scope]
  );

  useEffect(() => {
    onStatsChange?.({
      showingCount: reports.length,
      totalCount: total,
      scopeLabel: activeScopeMeta.label,
    });
  }, [reports.length, total, activeScopeMeta.label, onStatsChange]);

  const hasActiveFilters = Boolean(
    monthFilter || dateFrom || dateTo || shiftFilter || searchTerm.trim()
  );

  const handleClearFilters = () => {
    setMonthFilter('');
    setDateFrom('');
    setDateTo('');
    setShiftFilter('');
    setSearchTerm('');
    setDebouncedSearch('');
    setOffset(0);
  };

  const handleConfirmReasonAction = async (reason: string) => {
    if (!reasonModal) return;
    const { mode, report } = reasonModal;

    if (isGuest) {
      if (mode === 'delete') {
        onGuestDeleteReport?.(report.id, reason);
        onNotify(
          'success',
          `Registro #${report.numero_registro ?? ''} movido para Excluídos (Auditoria).`
        );
      } else {
        onGuestRestoreReport?.(report.id, reason);
        onNotify('success', `Registro #${report.numero_registro ?? ''} restaurado com log.`);
      }
      setReasonModal(null);
      return;
    }

    setSubmittingAction(true);
    try {
      const endpoint =
        mode === 'delete'
          ? `/api/reports/${encodeURIComponent(report.id)}`
          : `/api/reports/${encodeURIComponent(report.id)}/restore`;

      const response = await fetch(endpoint, {
        method: mode === 'delete' ? 'DELETE' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ reason }),
      });

      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        onNotify('error', data.error || 'Não foi possível concluir a operação.');
        return;
      }

      setReasonModal(null);
      await fetchReports();
      onNotify(
        'success',
        mode === 'delete'
          ? `Registro #${report.numero_registro ?? ''} movido para Excluídos (Auditoria).`
          : `Registro #${report.numero_registro ?? ''} restaurado e registrado na auditoria.`
      );
    } catch {
      onNotify('error', 'Falha de conexão ao executar a ação.');
    } finally {
      setSubmittingAction(false);
    }
  };

  const prevMonthValue = useMemo(() => getPreviousMonthISO(), []);
  const currMonthValue = useMemo(() => getCurrentMonthISO(), []);
  const pageStart = total === 0 ? 0 : offset + 1;
  const pageEnd = Math.min(offset + reports.length, total);
  const canPrevPage = offset > 0;
  const canNextPage = offset + PAGE_SIZE < total;

  return (
    <div className="flex-1 w-full flex flex-col bg-white">
      {/* Navegação de abas em linha contínua (mesmo padrão do Gerenciar) */}
      <div className="w-full bg-white/92 backdrop-blur-[2px] border-b border-slate-200">
        <div className="w-full px-4 sm:px-6 flex items-center gap-1 overflow-x-auto">
          {SCOPE_TABS.map((tab) => {
            const isCurrent = tab.key === scope;
            const tabCount = counts[tab.key];
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setScope(tab.key);
                  setOffset(0);
                }}
                className={`px-4 py-2.5 text-xs sm:text-sm font-semibold whitespace-nowrap border-b-2 transition cursor-pointer inline-flex items-center gap-2 ${
                  isCurrent
                    ? 'border-emerald-800 text-emerald-950 bg-emerald-50/40'
                    : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                <span>{tab.label}</span>
                <span className="text-[11px] font-medium text-slate-400 tabular-nums">
                  {tabCount}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Barra de filtros tabulares flush (Mês/Ano, Período, Turno, Busca) */}
      <div className="w-full px-4 sm:px-6 py-2.5 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
          {/* Busca livre */}
          <div className="relative flex-1 min-w-[210px] max-w-sm">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar nº, supervisor, LT, frota ou ocorrência..."
              className="w-full pl-8 pr-8 py-1.5 text-xs sm:text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => {
                  setSearchTerm('');
                  setDebouncedSearch('');
                }}
                aria-label="Limpar busca"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Seletor de Mês/Ano + atalhos */}
          <div className="flex items-center gap-1">
            <div className="relative">
              <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="month"
                aria-label="Filtrar por mês e ano"
                value={monthFilter}
                onChange={(e) => {
                  setMonthFilter(e.target.value);
                  setDateFrom('');
                  setDateTo('');
                  setOffset(0);
                }}
                className="pl-8 pr-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-700"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                setMonthFilter(monthFilter === currMonthValue ? '' : currMonthValue);
                setDateFrom('');
                setDateTo('');
                setOffset(0);
              }}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-md border transition cursor-pointer whitespace-nowrap ${
                monthFilter === currMonthValue && !dateFrom && !dateTo
                  ? 'bg-emerald-800 text-white border-emerald-800'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
            >
              Este mês
            </button>

            <button
              type="button"
              onClick={() => {
                setMonthFilter(monthFilter === prevMonthValue ? '' : prevMonthValue);
                setDateFrom('');
                setDateTo('');
                setOffset(0);
              }}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-md border transition cursor-pointer whitespace-nowrap ${
                monthFilter === prevMonthValue && !dateFrom && !dateTo
                  ? 'bg-emerald-800 text-white border-emerald-800'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
            >
              Mês passado
            </button>
          </div>

          {/* Período exato (De / Até) */}
          <div className="flex items-center gap-1">
            <input
              type="date"
              aria-label="Data inicial"
              title="Data inicial"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setMonthFilter('');
                setOffset(0);
              }}
              className="px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-700 tabular-nums"
            />
            <span className="text-xs text-slate-400">a</span>
            <input
              type="date"
              aria-label="Data final"
              title="Data final"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setMonthFilter('');
                setOffset(0);
              }}
              className="px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-700 tabular-nums"
            />
          </div>

          {/* Turno */}
          <select
            aria-label="Filtrar por turno"
            value={shiftFilter}
            onChange={(e) => {
              setShiftFilter(e.target.value);
              setOffset(0);
            }}
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-800 font-medium focus:outline-none focus:ring-2 focus:ring-emerald-700"
          >
            {SHIFT_FILTERS.map((s) => (
              <option key={s || 'all'} value={s}>
                {s || 'Todos os turnos'}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleClearFilters}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md transition cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              Limpar filtros
            </button>
          )}

          <button
            type="button"
            onClick={() => void fetchReports()}
            title="Atualizar planilha de registros"
            className="p-2 text-slate-600 hover:text-emerald-800 bg-white border border-slate-300 rounded-md transition cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="w-full px-4 sm:px-6 py-2.5 bg-red-50 border-b border-red-200 flex items-center gap-2 text-xs font-medium text-red-700">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Planilha Full-Width Edge-to-Edge */}
      <div className="w-full flex-1 overflow-x-auto">
        <table className="w-full text-left border-collapse bg-white/92">
          <thead className="bg-emerald-900 text-white">
            <tr className="border-b border-emerald-950">
              <th className="py-2.5 pl-4 sm:pl-6 pr-3 text-[11px] font-semibold uppercase tracking-wider w-20 border-r border-emerald-800/70">
                Reg.
              </th>
              <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider w-28 border-r border-emerald-800/70">
                Data
              </th>
              <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider w-36 border-r border-emerald-800/70">
                Turno
              </th>
              <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider border-r border-emerald-800/70">
                Supervisão / LT / Editor
              </th>
              <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider border-r border-emerald-800/70">
                Resumo Operacional
              </th>
              <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider w-64 border-r border-emerald-800/70">
                Versão e Auditoria
              </th>
              <th className="py-2.5 pl-3 pr-4 sm:pr-6 text-[11px] font-semibold uppercase tracking-wider text-right w-56">
                Ações
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-200 bg-white">
            {loading ? (
              Array.from({ length: 6 }).map((_, idx) => (
                <tr key={`skeleton-${idx}`} className="animate-pulse">
                  <td className="py-3 pl-4 sm:pl-6 pr-3">
                    <div className="h-4 w-10 bg-slate-200 rounded" />
                  </td>
                  <td className="py-3 px-3">
                    <div className="h-4 w-20 bg-slate-200 rounded" />
                  </td>
                  <td className="py-3 px-3">
                    <div className="h-4 w-24 bg-slate-200 rounded" />
                  </td>
                  <td className="py-3 px-3">
                    <div className="h-4 w-48 bg-slate-200 rounded" />
                  </td>
                  <td className="py-3 px-3">
                    <div className="h-4 w-40 bg-slate-200 rounded" />
                  </td>
                  <td className="py-3 px-3">
                    <div className="h-4 w-36 bg-slate-200 rounded" />
                  </td>
                  <td className="py-3 pl-3 pr-4 sm:pr-6">
                    <div className="h-4 w-32 bg-slate-200 rounded ml-auto" />
                  </td>
                </tr>
              ))
            ) : reports.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-14 px-6 text-center">
                  <div className="max-w-md mx-auto space-y-2.5">
                    <FileText className="w-7 h-7 text-slate-300 mx-auto" />
                    <p className="text-sm font-semibold text-slate-700">
                      {hasActiveFilters
                        ? 'Nenhum relatório encontrado para os filtros selecionados.'
                        : scope === 'deleted'
                          ? 'Nenhum relatório excluído na auditoria.'
                          : scope === 'edited'
                            ? 'Nenhum relatório foi reeditado até o momento.'
                            : 'Nenhum relatório salvo ainda.'}
                    </p>
                    <p className="text-xs text-slate-500">
                      {hasActiveFilters
                        ? 'Ajuste o mês, intervalo de datas, turno ou termo de busca para ampliar a consulta.'
                        : isGuest
                          ? 'No Modo Convidado, os relatórios que você concluir nesta sessão aparecerão automaticamente aqui para testes completos.'
                          : 'Os relatórios concluídos no formulário de turno aparecem automaticamente nesta planilha.'}
                    </p>
                    <div className="pt-1 flex items-center justify-center gap-2">
                      {hasActiveFilters ? (
                        <button
                          type="button"
                          onClick={handleClearFilters}
                          className="px-3.5 py-1.5 text-xs font-semibold text-emerald-950 bg-slate-100 hover:bg-emerald-50 border border-slate-300 rounded-md transition cursor-pointer"
                        >
                          Limpar filtros
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={onBackToNewReport}
                          className="px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-md transition cursor-pointer"
                        >
                          Ir para o Relatório
                        </button>
                      )}
                    </div>
                  </div>
                </td>
              </tr>
            ) : (
              reports.map((row) => {
                const parsed = parseShiftPeriod(row.periodo || '');
                const version = row.version_count ?? 1;
                const isEdited = version > 1;
                const isDeleted = Boolean(row.deleted_at);
                const ausenciasCount = Array.isArray(row.ausencias) ? row.ausencias.length : 0;
                const ptsCount = Array.isArray(row.pts_lista) ? row.pts_lista.length : 0;
                const jetCount = Array.isArray(row.vazamentos_lista)
                  ? row.vazamentos_lista.length
                  : 0;
                const frotasCount =
                  (Array.isArray(row.frotas_fora_servico) ? row.frotas_fora_servico.length : 0) +
                  (Array.isArray(row.frotas_hibernacao) ? row.frotas_hibernacao.length : 0) +
                  (Array.isArray(row.frotas_liberadas) ? row.frotas_liberadas.length : 0);
                const anexosCount = Array.isArray(row.anexos) ? row.anexos.length : 0;

                return (
                  <tr
                    key={row.id}
                    className={`transition hover:bg-emerald-50/30 ${
                      isDeleted ? 'bg-red-50/25' : ''
                    }`}
                  >
                    {/* Nº Registro */}
                    <td className="py-2.5 pl-4 sm:pl-6 pr-3 align-top border-r border-slate-100 font-mono text-xs font-bold text-emerald-950 tabular-nums whitespace-nowrap">
                      {row.numero_registro ? `#${row.numero_registro}` : '—'}
                    </td>

                    {/* Data */}
                    <td className="py-2.5 px-3 align-top border-r border-slate-100 text-xs font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      {formatDateBR(row.data_turno)}
                    </td>

                    {/* Turno */}
                    <td className="py-2.5 px-3 align-top border-r border-slate-100 whitespace-nowrap">
                      <div className="text-xs font-semibold text-slate-900">
                        {parsed.turno || row.periodo}
                      </div>
                      {parsed.horarioTurno && (
                        <div className="text-[11px] text-slate-500 tabular-nums">
                          {parsed.horarioTurno}
                        </div>
                      )}
                    </td>

                    {/* Supervisão / LT / Editor */}
                    <td className="p-0 pr-3 align-middle border-r border-slate-100 min-w-[215px]">
                      <div className="flex items-stretch min-h-[56px] gap-2.5">
                        <PersonAvatar
                          name={row.editor || row.editor_lt || row.supervisao || 'Turno'}
                          size="full"
                          shape="square"
                          className="w-12 h-auto self-stretch"
                        />
                        <div className="min-w-0 flex flex-col justify-center py-2 text-xs leading-snug space-y-0.5">
                          <div className="text-slate-900 truncate">
                            <span className="text-slate-500 font-medium">Sup.:</span>{' '}
                            <span className="font-semibold">{row.supervisao || '—'}</span>
                          </div>
                          <div className="text-slate-700 truncate">
                            <span className="text-slate-500">LT:</span> {row.editor_lt || '—'}
                            {row.editor ? (
                              <>
                                <span className="text-slate-300 mx-1">·</span>
                                <span className="text-slate-500">Ed.:</span> {row.editor}
                              </>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Resumo Operacional (zero-pill metadata) */}
                    <td className="py-2.5 px-3 align-top border-r border-slate-100 min-w-[210px]">
                      <div className="text-xs text-slate-700 tabular-nums flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                        <span className={ausenciasCount > 0 ? 'font-semibold text-slate-900' : 'text-slate-500'}>
                          {ausenciasCount} aus.
                        </span>
                        <span className="text-slate-300">·</span>
                        <span className={ptsCount > 0 ? 'font-semibold text-slate-900' : 'text-slate-500'}>
                          {ptsCount} PT
                        </span>
                        <span className="text-slate-300">·</span>
                        <span className={jetCount > 0 ? 'font-semibold text-amber-800' : 'text-slate-500'}>
                          {jetCount} JET
                        </span>
                        <span className="text-slate-300">·</span>
                        <span className={frotasCount > 0 ? 'font-semibold text-slate-900' : 'text-slate-500'}>
                          {frotasCount} frotas
                        </span>
                        {anexosCount > 0 && (
                          <>
                            <span className="text-slate-300">·</span>
                            <span
                              className="inline-flex items-center gap-0.5 font-semibold text-emerald-800"
                              title={`${anexosCount} ${anexosCount === 1 ? 'anexo' : 'anexos'}`}
                            >
                              <Paperclip className="w-3 h-3" />
                              {anexosCount}
                            </span>
                          </>
                        )}
                      </div>
                      {row.observacoes_extra?.trim() && (
                        <div className="text-[11px] text-slate-500 truncate max-w-xs mt-0.5">
                          {row.observacoes_extra.trim()}
                        </div>
                      )}
                    </td>

                    {/* Versão e Auditoria */}
                    <td className="py-2.5 px-3 align-top border-r border-slate-100">
                      {isDeleted ? (
                        <div className="text-xs space-y-0.5">
                          <div className="font-bold text-red-700 tabular-nums">
                            v{version} · Excluído
                          </div>
                          <div className="text-[11px] text-slate-600 tabular-nums">
                            {formatDateTimeBR(row.deleted_at)} ·{' '}
                            {row.deleted_by_name || 'Supervisor'}
                          </div>
                          {row.delete_reason && (
                            <div
                              className="text-[11px] text-red-800/90 truncate max-w-[240px]"
                              title={row.delete_reason}
                            >
                              {row.delete_reason}
                            </div>
                          )}
                        </div>
                      ) : isEdited ? (
                        <div className="text-xs space-y-0.5">
                          <div className="font-bold text-amber-800 tabular-nums">
                            v{version} · Reeditado
                          </div>
                          <div className="text-[11px] text-slate-600 tabular-nums">
                            {formatDateTimeBR(row.last_edited_at)} ·{' '}
                            {row.last_edited_by_name || 'Editor'}
                          </div>
                          {row.last_edit_reason && (
                            <div
                              className="text-[11px] text-slate-500 truncate max-w-[240px]"
                              title={row.last_edit_reason}
                            >
                              {row.last_edit_reason}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="text-xs space-y-0.5">
                          <div className="font-semibold text-emerald-800 tabular-nums">
                            v1 · Original
                          </div>
                          <div className="text-[11px] text-slate-500 tabular-nums">
                            {formatDateTimeBR(row.created_at)}
                            {row.created_by_name ? ` · ${row.created_by_name}` : ''}
                          </div>
                        </div>
                      )}
                    </td>

                    {/* Ações */}
                    <td className="py-2.5 pl-3 pr-4 sm:pr-6 align-top text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => setDocumentForm(dbRowToShiftReportForm(row))}
                          title="Visualizar relatório oficial A4 e baixar PDF"
                          className="p-1.5 text-emerald-900 hover:bg-emerald-50 border border-transparent hover:border-emerald-300 rounded-md transition cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => setAuditReport(row)}
                          title="Ver versões imutáveis e logs de reedição"
                          className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md border transition cursor-pointer ${
                            isEdited || isDeleted
                              ? 'text-amber-900 bg-amber-50 hover:bg-amber-100 border-amber-300'
                              : 'text-slate-700 bg-white hover:bg-slate-100 border-slate-300'
                          }`}
                        >
                          <History className="w-3 h-3" />
                          <span>Logs</span>
                        </button>

                        {!isDeleted && (
                          <>
                            <button
                              type="button"
                              onClick={() => onEditReport(dbRowToShiftReportForm(row))}
                              title="Reeditar relatório (exigirá justificativa ao salvar)"
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-emerald-950 bg-slate-100 hover:bg-emerald-50 border border-slate-300 hover:border-emerald-400 rounded-md transition cursor-pointer"
                            >
                              <Edit2 className="w-3 h-3 text-emerald-800" />
                              <span>Reeditar</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => onLoadFleetsOnly(dbRowToShiftReportForm(row))}
                              title="Importar apenas as frotas para um novo turno"
                              className="p-1.5 text-slate-600 hover:text-emerald-900 hover:bg-slate-100 rounded-md transition cursor-pointer"
                            >
                              <Truck className="w-3.5 h-3.5" />
                            </button>

                            <button
                              type="button"
                              onClick={() => onLoadAsNewBase(dbRowToShiftReportForm(row))}
                              title="Usar como base para novo relatório independente"
                              className="p-1.5 text-slate-600 hover:text-emerald-900 hover:bg-slate-100 rounded-md transition cursor-pointer"
                            >
                              <CopyPlus className="w-3.5 h-3.5" />
                            </button>

                            {canManageDeleted && (
                              <button
                                type="button"
                                onClick={() =>
                                  setReasonModal({ mode: 'delete', report: row })
                                }
                                title="Excluir com log (mantém preservado na auditoria)"
                                className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md transition cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </>
                        )}

                        {isDeleted && canManageDeleted && (
                          <button
                            type="button"
                            onClick={() =>
                              setReasonModal({ mode: 'restore', report: row })
                            }
                            title="Restaurar relatório para a listagem ativa"
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-emerald-950 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-md transition cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3 text-emerald-800" />
                            <span>Restaurar</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Paginação limpa */}
      {total > 0 && (
        <div className="w-full px-4 sm:px-6 py-2.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <span className="tabular-nums">
            Exibindo <strong className="text-slate-900">{pageStart}–{pageEnd}</strong> de{' '}
            <strong className="text-slate-900">{total}</strong> registro(s)
          </span>

          {total > PAGE_SIZE && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={!canPrevPage}
                onClick={() => setOffset((prev) => Math.max(0, prev - PAGE_SIZE))}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Anterior
              </button>
              <button
                type="button"
                disabled={!canNextPage}
                onClick={() => setOffset((prev) => prev + PAGE_SIZE)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Próxima
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Modal de Visualização Oficial A4 / PDF */}
      <ReportDocumentModal
        form={documentForm}
        onClose={() => setDocumentForm(null)}
        onNotify={onNotify}
      />

      {/* Modal de Auditoria, Snapshots e Logs de Reedição */}
      <ReportAuditModal
        report={auditReport}
        authToken={authToken}
        isGuest={isGuest}
        guestRevisions={auditReport ? guestRevisionsMap[auditReport.id] ?? [] : []}
        onClose={() => setAuditReport(null)}
        onInspectSnapshot={(snapForm) => {
          setDocumentForm(snapForm);
        }}
        onNotify={onNotify}
      />

      {/* Modal de Justificativa Obrigatória para Exclusão Auditada ou Restauração */}
      <ActionReasonModal
        isOpen={Boolean(reasonModal)}
        mode={reasonModal?.mode ?? 'delete'}
        reportNumber={reasonModal?.report.numero_registro}
        currentVersion={reasonModal?.report.version_count ?? 1}
        actor={currentUser}
        submitting={submittingAction}
        onCancel={() => {
          if (!submittingAction) setReasonModal(null);
        }}
        onConfirm={handleConfirmReasonAction}
      />
    </div>
  );
};
