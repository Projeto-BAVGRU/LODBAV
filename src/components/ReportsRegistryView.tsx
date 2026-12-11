import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  CopyPlus,
  Edit2,
  Eye,
  FileText,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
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
import { dbRowToShiftReportForm } from '../utils/reportMapper';
import { ActionReasonModal } from './ActionReasonModal';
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
  subheaderPortalTarget?: HTMLElement | null;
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

const SHIFT_FILTERS = ['', 'Manhã', 'Tarde', 'Madrugada'] as const;

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function formatShortDateFromISO(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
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
  subheaderPortalTarget = null,
  onEditReport,
  onLoadAsNewBase,
  onLoadFleetsOnly,
  onBackToNewReport,
  onNotify,
}) => {
  const [scope, setScope] = useState<ReportsRegistryScope>('active');
  const [selectedDate, setSelectedDate] = useState('');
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
  const [selectedRowId, setSelectedRowId] = useState<string | null>(null);

  const canManageDeleted = isGuest || currentUser.role === 'superadmin';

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

    if (selectedDate) {
      pool = pool.filter((r) => (r.data_turno || '') === selectedDate);
    }
    if (shiftFilter) {
      const normalizedShift = normalizeText(shiftFilter);
      pool = pool.filter((r) =>
        normalizeText(r.periodo || '').startsWith(normalizedShift)
      );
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
    selectedDate,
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
      if (selectedDate) {
        params.set('dateFrom', selectedDate);
        params.set('dateTo', selectedDate);
      }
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
    selectedDate,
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
    selectedDate || shiftFilter || searchTerm.trim()
  );

  const handleClearFilters = () => {
    setSelectedDate('');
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

  const pageStart = total === 0 ? 0 : offset + 1;
  const pageEnd = Math.min(offset + reports.length, total);
  const canPrevPage = offset > 0;
  const canNextPage = offset + PAGE_SIZE < total;

  const filterBarContent = (
    <>
      <div className="flex flex-wrap items-center justify-end gap-2 flex-1 min-w-0">
        {/* Busca livre */}
        <div className="relative w-full sm:w-64 lg:w-72">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar nº, supervisor, LT, frota ou ocorrência..."
            className="w-full pl-8 pr-8 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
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

        {/* Lista unificada de escopo (Todos / Reeditados / Excluídos) */}
        <select
          aria-label="Filtrar tipo de listagem"
          value={scope}
          onChange={(e) => {
            setScope(e.target.value as ReportsRegistryScope);
            setOffset(0);
            setSelectedRowId(null);
          }}
          className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-emerald-950 font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-700 cursor-pointer"
        >
          {SCOPE_TABS.map((tab) => (
            <option key={tab.key} value={tab.key}>
              {tab.label} ({counts[tab.key]})
            </option>
          ))}
        </select>

        {/* Turno */}
        <select
          aria-label="Filtrar por turno"
          value={shiftFilter}
          onChange={(e) => {
            setShiftFilter(e.target.value);
            setOffset(0);
          }}
          className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-800 font-medium focus:outline-none focus:ring-2 focus:ring-emerald-700 cursor-pointer"
        >
          {SHIFT_FILTERS.map((s) => (
            <option key={s || 'all'} value={s}>
              {s || 'Todos os turnos'}
            </option>
          ))}
        </select>

        {/* Seletor único de calendário */}
        <input
          type="date"
          aria-label="Filtrar por data"
          title="Filtrar por data"
          value={selectedDate}
          onChange={(e) => {
            setSelectedDate(e.target.value);
            setOffset(0);
          }}
          className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-700 tabular-nums cursor-pointer"
        />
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
          className="p-1.5 text-slate-600 hover:text-emerald-800 bg-white border border-slate-300 rounded-md transition cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>
    </>
  );

  return (
    <div className="flex-1 w-full flex flex-col bg-white">
      {subheaderPortalTarget ? (
        createPortal(filterBarContent, subheaderPortalTarget)
      ) : (
        <div className="w-full px-4 sm:px-6 py-2.5 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
          {filterBarContent}
        </div>
      )}

      {errorMsg && (
        <div className="w-full px-4 sm:px-6 py-2.5 bg-red-50 border-b border-red-200 flex items-center gap-2 text-xs font-medium text-red-700">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Planilha Full-Width Edge-to-Edge */}
      <div className="w-full flex-1 overflow-x-auto">
        <table className="w-full text-left border-collapse bg-white/92">
          <thead className="bg-slate-50/80 text-slate-700">
            <tr className="border-b border-slate-200">
              <th className="py-2.5 pl-4 sm:pl-6 pr-3 text-[11px] font-semibold uppercase tracking-wider w-20 border-r border-slate-200">
                Reg.
              </th>
              <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider w-28 border-r border-slate-200">
                Data
              </th>
              <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider w-36 border-r border-slate-200">
                Turno
              </th>
              <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider min-w-[130px] border-r border-slate-200">
                Supervisão
              </th>
              <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider min-w-[130px] border-r border-slate-200">
                LT
              </th>
              <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider min-w-[130px] border-r border-slate-200">
                Editor
              </th>
              <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider border-r border-slate-200">
                Resumo Operacional
              </th>
              <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider w-64 border-r border-slate-200">
                Versão e Auditoria
              </th>
              <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-center w-56">
                Ações
              </th>
            </tr>
          </thead>

          <tbody className="bg-white">
            {loading ? (
              Array.from({ length: 6 }).map((_, idx) => (
                <tr
                  key={`skeleton-${idx}`}
                  className="animate-pulse [&>td]:border-b [&>td]:border-slate-200"
                >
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
                    <div className="h-4 w-24 bg-slate-200 rounded" />
                  </td>
                  <td className="py-3 px-3">
                    <div className="h-4 w-24 bg-slate-200 rounded" />
                  </td>
                  <td className="py-3 px-3">
                    <div className="h-4 w-24 bg-slate-200 rounded" />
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
                <td colSpan={9} className="py-14 px-6 text-center">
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
                        ? 'Ajuste a data, turno ou termo de busca para ampliar a consulta.'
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
                const totalEvents = ausenciasCount + ptsCount + jetCount + frotasCount;
                const summaryParts: string[] = [];
                if (ausenciasCount > 0) summaryParts.push(`${ausenciasCount} aus.`);
                if (ptsCount > 0) summaryParts.push(`${ptsCount} PT`);
                if (jetCount > 0) summaryParts.push(`${jetCount} JET`);
                if (frotasCount > 0) summaryParts.push(`${frotasCount} frotas`);
                if (anexosCount > 0) {
                  summaryParts.push(`${anexosCount} ${anexosCount === 1 ? 'anexo' : 'anexos'}`);
                }
                const obsPreview = row.observacoes_extra?.trim();
                const summaryTooltip =
                  summaryParts.length > 0 || obsPreview
                    ? [
                        summaryParts.join(' · '),
                        obsPreview ? `Obs.: ${obsPreview}` : '',
                      ]
                        .filter(Boolean)
                        .join(' — ')
                    : 'Sem ocorrências registradas no turno.';

                const summaryLabel =
                  jetCount > 0
                    ? totalEvents === jetCount
                      ? `${jetCount} ${jetCount === 1 ? 'alerta' : 'alertas'} JET`
                      : `${totalEvents} registros (${jetCount} JET)`
                    : totalEvents > 0
                      ? `${totalEvents} ${totalEvents === 1 ? 'registro' : 'registros'}`
                      : 'Normal';

                const summaryClass =
                  jetCount > 0
                    ? 'text-amber-800 font-semibold'
                    : totalEvents > 0
                      ? 'text-slate-800 font-semibold'
                      : 'text-emerald-800 font-medium';

                const isSelected = selectedRowId === row.id;
                const rowStateClasses = isSelected
                  ? 'bg-emerald-100/75 hover:bg-emerald-100/85'
                  : isDeleted
                    ? 'bg-red-50/25 hover:bg-red-50/55'
                    : 'bg-white hover:bg-emerald-50/75';

                return (
                  <tr
                    key={row.id}
                    aria-selected={isSelected}
                    onClick={() =>
                      setSelectedRowId((prev) => (prev === row.id ? null : row.id))
                    }
                    className={`cursor-pointer transition-colors [&>td]:border-b [&>td]:border-slate-300/80 ${rowStateClasses}`}
                  >
                    {/* Nº Registro */}
                    <td
                      className={`py-2.5 pl-4 sm:pl-6 pr-3 align-top border-r border-slate-100 font-mono text-xs font-bold text-emerald-950 tabular-nums whitespace-nowrap ${
                        isSelected ? 'shadow-[inset_3px_0_0_0_#065f46]' : ''
                      }`}
                    >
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
                    </td>

                    {/* Supervisão */}
                    <td className="py-2.5 px-3 align-top border-r border-slate-100 text-xs font-semibold text-slate-900 whitespace-nowrap">
                      {row.supervisao || <span className="text-slate-300 font-normal">—</span>}
                    </td>

                    {/* LT */}
                    <td className="py-2.5 px-3 align-top border-r border-slate-100 text-xs text-slate-700 whitespace-nowrap">
                      {row.editor_lt || <span className="text-slate-300">—</span>}
                    </td>

                    {/* Editor */}
                    <td className="py-2.5 px-3 align-top border-r border-slate-100 text-xs text-slate-700 whitespace-nowrap">
                      {row.editor || <span className="text-slate-300">—</span>}
                    </td>

                    {/* Resumo Operacional (resumo único com detalhamento no hover) */}
                    <td className="py-2.5 px-3 align-top border-r border-slate-100 whitespace-nowrap">
                      <span
                        title={summaryTooltip}
                        className={`text-xs tabular-nums ${summaryClass}`}
                      >
                        {summaryLabel}
                      </span>
                    </td>

                    {/* Versão e Auditoria */}
                    <td className="py-2.5 px-3 align-top border-r border-slate-100 whitespace-nowrap">
                      {isDeleted ? (
                        <span className="text-xs font-semibold text-red-700 tabular-nums">
                          V{version}-{formatShortDateFromISO(row.deleted_at)} - Excluído
                        </span>
                      ) : isEdited ? (
                        <span className="text-xs font-semibold text-amber-800 tabular-nums">
                          V{version}-{formatShortDateFromISO(row.last_edited_at || row.updated_at || row.created_at)} - Reeditado
                        </span>
                      ) : (
                        <span className="text-xs font-semibold text-emerald-800 tabular-nums">
                          V1-{formatShortDateFromISO(row.created_at)}
                        </span>
                      )}
                    </td>

                    {/* Ações */}
                    <td
                      onClick={(e) => e.stopPropagation()}
                      className="p-0 h-px align-top whitespace-nowrap cursor-default border-l border-slate-200"
                    >
                      <div className="flex items-stretch h-full w-full divide-x divide-white/25">
                        <button
                          type="button"
                          onClick={() => setDocumentForm(dbRowToShiftReportForm(row))}
                          aria-label="Visualizar relatório oficial A4 e baixar PDF"
                          title="Visualizar relatório oficial A4 e baixar PDF"
                          className="flex-1 min-w-[36px] px-2 inline-flex items-center justify-center bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                        </button>

                        {!isDeleted && (
                          <>
                            <button
                              type="button"
                              onClick={() => onEditReport(dbRowToShiftReportForm(row))}
                              aria-label="Reeditar relatório"
                              title="Reeditar relatório (exigirá justificativa ao salvar)"
                              className="flex-1 min-w-[36px] px-2 inline-flex items-center justify-center bg-yellow-400 hover:bg-yellow-500 text-slate-900 transition-colors cursor-pointer"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>

                            <button
                              type="button"
                              onClick={() => onLoadAsNewBase(dbRowToShiftReportForm(row))}
                              aria-label="Usar como base (frotas fora de serviço/hibernação, ausências e PTs)"
                              title="Usar como base (frotas fora de serviço/hibernação, ausências e PTs)"
                              className="flex-1 min-w-[36px] px-2 inline-flex items-center justify-center bg-indigo-600 hover:bg-indigo-700 text-white transition-colors cursor-pointer"
                            >
                              <CopyPlus className="w-4 h-4" />
                            </button>

                            {canManageDeleted && (
                              <button
                                type="button"
                                onClick={() =>
                                  setReasonModal({ mode: 'delete', report: row })
                                }
                                aria-label="Excluir com log"
                                title="Excluir com log (mantém preservado na auditoria)"
                                className="flex-1 min-w-[36px] px-2 inline-flex items-center justify-center bg-red-600 hover:bg-red-700 text-white transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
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
                            aria-label="Restaurar relatório para a listagem ativa"
                            title="Restaurar relatório para a listagem ativa"
                            className="flex-1 min-w-[36px] px-2 inline-flex items-center justify-center bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer"
                          >
                            <RotateCcw className="w-4 h-4" />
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
