import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Edit2,
  FileSpreadsheet,
  Lock,
  Plus,
  Power,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AccessProfile,
  AuthUser,
  BatchImportResult,
  CatalogBundle,
  CatalogCollaborator,
  CatalogEntityKey,
  CatalogFleet,
  CatalogIsland,
} from '../types/report';
import { PersonAvatar } from './PersonAvatar';
import { CatalogItemModal, type AnyCatalogItem } from './CatalogItemModal';
import { SpreadsheetImportModal } from './SpreadsheetImportModal';

interface CatalogManagerViewProps {
  authToken: string;
  currentUser: AuthUser;
  isGuest?: boolean;
  guestCatalog?: CatalogBundle;
  onGuestCatalogChange?: (updater: (prev: CatalogBundle) => CatalogBundle) => void;
  onStatsChange?: (stats: { activeCount: number; totalCount: number; tabLabel: string }) => void;
  onCatalogChanged: () => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

const TABS: { key: CatalogEntityKey; label: string; addLabel: string }[] = [
  { key: 'collaborators', label: 'Colaboradores', addLabel: 'Novo Colaborador' },
  { key: 'fleets', label: 'Frotas', addLabel: 'Nova Frota' },
  { key: 'islands', label: 'Ilhas', addLabel: 'Nova Ilha' },
];

export function formatAccessProfileLabel(profile: AccessProfile): string {
  if (profile === 'superadmin') return 'Superadministrador';
  if (profile === 'admin') return 'Administrador';
  return 'Usuário Comum';
}

function normalizeSearch(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function parseGuestProfile(raw: unknown): AccessProfile {
  const s = normalizeSearch(String(raw || ''));
  if (s.includes('super')) return 'superadmin';
  if (s === 'admin' || s === 'administrador' || s === 'adm') return 'admin';
  return 'user';
}

function splitFleetCodeLocal(rawCode: string): {
  codigo: string;
  prefixo: string;
  numero: string;
} {
  const code = rawCode.trim().toUpperCase().replace(/\s+/g, '-');
  const m = code.match(/^([A-Z]{2,6})-?(\d+[A-Z]?)$/);
  if (m) {
    return { codigo: `${m[1]}-${m[2]}`, prefixo: m[1], numero: m[2] };
  }
  return {
    codigo: code,
    prefixo: code.replace(/[^A-Z]/g, '').slice(0, 6),
    numero: code.replace(/\D/g, '').slice(0, 12),
  };
}

export const CatalogManagerView: React.FC<CatalogManagerViewProps> = ({
  authToken,
  currentUser,
  isGuest = false,
  guestCatalog,
  onGuestCatalogChange,
  onStatsChange,
  onCatalogChanged,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<CatalogEntityKey>('collaborators');
  const [items, setItems] = useState<AnyCatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');

  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<AnyCatalogItem | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyRowId, setBusyRowId] = useState<string | null>(null);
  const [selectedRowId, setSelectedRowId] = useState<string | null>(null);

  const effectiveRole: AccessProfile = isGuest ? 'superadmin' : currentUser.role;
  const isSuperAdmin = effectiveRole === 'superadmin';
  const canModifyCatalog = effectiveRole === 'superadmin' || effectiveRole === 'admin';
  const canDeleteCatalog = isSuperAdmin;

  const canEditRow = useCallback(
    (item: AnyCatalogItem): boolean => {
      if (!canModifyCatalog) return false;
      if (isSuperAdmin) return true;
      if (activeTab === 'collaborators') {
        return (item as CatalogCollaborator).accessProfile === 'user';
      }
      return true;
    },
    [canModifyCatalog, isSuperAdmin, activeTab]
  );

  const fetchTabItems = useCallback(
    async (tab: CatalogEntityKey) => {
      if (isGuest && guestCatalog) {
        setItems(guestCatalog[tab] as AnyCatalogItem[]);
        setErrorMsg(null);
        setLoading(false);
        return;
      }
      setLoading(true);
      setErrorMsg(null);
      setConfirmDeleteId(null);
      try {
        const response = await fetch(`/api/catalog/${tab}`, {
          headers: { Authorization: `Bearer ${authToken}` },
        });
        const data = (await response.json().catch(() => ({}))) as {
          items?: AnyCatalogItem[];
          error?: string;
        };
        if (!response.ok) {
          setErrorMsg(data.error || 'Não foi possível carregar os registros.');
          setItems([]);
          return;
        }
        setItems(Array.isArray(data.items) ? data.items : []);
      } catch {
        setErrorMsg('Falha de conexão ao carregar os registros.');
        setItems([]);
      } finally {
        setLoading(false);
      }
    },
    [authToken, isGuest, guestCatalog]
  );

  useEffect(() => {
    void fetchTabItems(activeTab);
  }, [activeTab, fetchTabItems]);

  const handleGuestSave = (
    payload: Record<string, unknown>,
    editingId: string | null
  ) => {
    if (!onGuestCatalogChange) return;
    const ativo = payload.ativo === undefined ? true : Boolean(payload.ativo);

    onGuestCatalogChange((prev) => {
      const id = editingId ?? crypto.randomUUID();
      if (activeTab === 'collaborators') {
        const existing = editingId
          ? prev.collaborators.find((x) => x.id === editingId)
          : undefined;
        const accessProfile = parseGuestProfile(
          payload.accessProfile ?? existing?.accessProfile ?? 'user'
        );
        const pinProvided = typeof payload.pin === 'string' && payload.pin.trim() !== '';
        const clearPin = payload.clearPin === true;
        const hasPin = pinProvided
          ? true
          : clearPin
            ? false
            : existing?.hasPin ?? accessProfile !== 'user';
        const rawIso = String(payload.iso ?? '').replace(/\D/g, '');
        const nextItem: CatalogCollaborator = {
          id,
          nome: String(payload.nome || '').trim(),
          nomeCompleto: String(payload.nomeCompleto || '').trim(),
          iso: /^\d{4}$/.test(rawIso) ? rawIso : null,
          funcao: String(payload.funcao || '').trim(),
          accessProfile,
          hasPin,
          avatarUrl: (payload.avatarUrl as string | null | undefined) ?? existing?.avatarUrl ?? null,
          ativo,
        };
        return {
          ...prev,
          collaborators: editingId
            ? prev.collaborators.map((x) => (x.id === editingId ? nextItem : x))
            : [...prev.collaborators, nextItem],
        };
      }
      if (activeTab === 'fleets') {
        const parts = splitFleetCodeLocal(String(payload.codigo || ''));
        const nextItem: CatalogFleet = {
          id,
          codigo: parts.codigo,
          prefixo: parts.prefixo,
          numero: parts.numero,
          categoria: String(payload.categoria || '').trim(),
          ativo,
        };
        return {
          ...prev,
          fleets: editingId
            ? prev.fleets.map((x) => (x.id === editingId ? nextItem : x))
            : [...prev.fleets, nextItem],
        };
      }
      const nextItem: CatalogIsland = {
        id,
        numero: String(payload.numero || '').trim().toUpperCase(),
        descricao: String(payload.descricao || '').trim(),
        ativo,
      };
      return {
        ...prev,
        islands: (editingId
          ? prev.islands.map((x) => (x.id === editingId ? nextItem : x))
          : [...prev.islands, nextItem]
        ).sort((a, b) =>
          a.numero.localeCompare(b.numero, 'pt-BR', { numeric: true })
        ),
      };
    });
  };

  const handleGuestImport = (
    rows: Record<string, unknown>[]
  ): BatchImportResult => {
    const result: BatchImportResult = {
      created: 0,
      updated: 0,
      skipped: 0,
      errors: [],
    };
    if (!onGuestCatalogChange || !guestCatalog) return result;

    onGuestCatalogChange((prev) => {
      if (activeTab === 'collaborators') {
        const list = [...prev.collaborators];
        for (const row of rows) {
          const nome = String(row.nome || '').trim();
          if (nome.length < 2) {
            result.skipped++;
            continue;
          }
          const idx = list.findIndex(
            (x) => normalizeSearch(x.nome) === normalizeSearch(nome)
          );
          const existing = idx >= 0 ? list[idx] : undefined;
          const rawIso = String(row.iso ?? '').replace(/\D/g, '');
          const accessProfile = row.accessProfile
            ? parseGuestProfile(row.accessProfile)
            : existing?.accessProfile ?? 'user';
          const pinProvided = typeof row.pin === 'string' && /^\d{4}$/.test(row.pin.trim());
          const item: CatalogCollaborator = {
            id: existing ? existing.id : crypto.randomUUID(),
            nome,
            nomeCompleto: String(row.nomeCompleto || existing?.nomeCompleto || '').trim(),
            iso: /^\d{4}$/.test(rawIso) ? rawIso : existing?.iso ?? null,
            funcao: String(row.funcao || existing?.funcao || '').trim(),
            accessProfile,
            hasPin: pinProvided || existing?.hasPin || accessProfile !== 'user',
            avatarUrl: existing?.avatarUrl ?? null,
            ativo: row.ativo === undefined ? true : Boolean(row.ativo),
          };
          if (idx >= 0) {
            list[idx] = item;
            result.updated++;
          } else {
            list.push(item);
            result.created++;
          }
        }
        return { ...prev, collaborators: list };
      }

      if (activeTab === 'fleets') {
        const list = [...prev.fleets];
        for (const row of rows) {
          const parts = splitFleetCodeLocal(String(row.codigo || ''));
          if (!parts.codigo) {
            result.skipped++;
            continue;
          }
          const idx = list.findIndex(
            (x) => x.codigo.toUpperCase() === parts.codigo.toUpperCase()
          );
          const item: CatalogFleet = {
            id: idx >= 0 ? list[idx].id : crypto.randomUUID(),
            codigo: parts.codigo,
            prefixo: parts.prefixo,
            numero: parts.numero,
            categoria: String(row.categoria || '').trim(),
            ativo: row.ativo === undefined ? true : Boolean(row.ativo),
          };
          if (idx >= 0) {
            list[idx] = item;
            result.updated++;
          } else {
            list.push(item);
            result.created++;
          }
        }
        return { ...prev, fleets: list };
      }

      const list = [...prev.islands];
      for (const row of rows) {
        const numero = String(row.numero || '').trim().toUpperCase();
        if (!numero) {
          result.skipped++;
          continue;
        }
        const idx = list.findIndex((x) => x.numero.toUpperCase() === numero);
        const item: CatalogIsland = {
          id: idx >= 0 ? list[idx].id : crypto.randomUUID(),
          numero,
          descricao: String(row.descricao || '').trim(),
          ativo: row.ativo === undefined ? true : Boolean(row.ativo),
        };
        if (idx >= 0) {
          list[idx] = item;
          result.updated++;
        } else {
          list.push(item);
          result.created++;
        }
      }
      list.sort((a, b) =>
        a.numero.localeCompare(b.numero, 'pt-BR', { numeric: true })
      );
      return { ...prev, islands: list };
    });

    return result;
  };

  const filteredItems = useMemo(() => {
    const q = normalizeSearch(searchTerm);
    if (!q) return items;

    return items.filter((item) => {
      if (activeTab === 'collaborators') {
        const c = item as CatalogCollaborator;
        return (
          normalizeSearch(c.nome).includes(q) ||
          normalizeSearch(c.nomeCompleto).includes(q) ||
          normalizeSearch(c.iso || '').includes(q) ||
          normalizeSearch(c.funcao).includes(q) ||
          normalizeSearch(formatAccessProfileLabel(c.accessProfile)).includes(q)
        );
      }
      if (activeTab === 'fleets') {
        const f = item as CatalogFleet;
        return (
          normalizeSearch(f.codigo).includes(q) ||
          normalizeSearch(f.numero).includes(q) ||
          normalizeSearch(f.prefixo).includes(q) ||
          normalizeSearch(f.categoria).includes(q)
        );
      }
      const isl = item as CatalogIsland;
      return (
        normalizeSearch(isl.numero).includes(q) ||
        normalizeSearch(isl.descricao).includes(q)
      );
    });
  }, [items, searchTerm, activeTab]);

  const handleToggleActive = async (item: AnyCatalogItem) => {
    if (!canEditRow(item)) return;
    if (isGuest && onGuestCatalogChange) {
      onGuestCatalogChange((prev) => ({
        ...prev,
        [activeTab]: (prev[activeTab] as AnyCatalogItem[]).map((x) =>
          x.id === item.id ? { ...x, ativo: !x.ativo } : x
        ),
      }));
      onNotify(
        'success',
        !item.ativo
          ? 'Cadastro reativado (modo convidado).'
          : 'Cadastro inativado (modo convidado).'
      );
      return;
    }
    setBusyRowId(item.id);
    setErrorMsg(null);
    try {
      const response = await fetch(
        `/api/catalog/${activeTab}/${encodeURIComponent(item.id)}`,
        {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ ativo: !item.ativo }),
        }
      );
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        onNotify('error', data.error || 'Não foi possível alterar o status.');
        return;
      }
      await fetchTabItems(activeTab);
      onCatalogChanged();
      onNotify(
        'success',
        !item.ativo ? 'Cadastro reativado.' : 'Cadastro inativado.'
      );
    } catch {
      onNotify('error', 'Falha de conexão ao alterar status.');
    } finally {
      setBusyRowId(null);
    }
  };

  const handleDelete = async (id: string) => {
    if (!canDeleteCatalog) return;
    if (isGuest && onGuestCatalogChange) {
      onGuestCatalogChange((prev) => ({
        ...prev,
        [activeTab]: (prev[activeTab] as AnyCatalogItem[]).filter((x) => x.id !== id),
      }));
      setConfirmDeleteId(null);
      onNotify('success', 'Registro excluído (modo convidado).');
      return;
    }
    setBusyRowId(id);
    setErrorMsg(null);
    try {
      const response = await fetch(
        `/api/catalog/${activeTab}/${encodeURIComponent(id)}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${authToken}` },
        }
      );
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        onNotify('error', data.error || 'Não foi possível excluir o registro.');
        return;
      }
      setConfirmDeleteId(null);
      await fetchTabItems(activeTab);
      onCatalogChanged();
      onNotify('success', 'Registro excluído.');
    } catch {
      onNotify('error', 'Falha de conexão ao excluir.');
    } finally {
      setBusyRowId(null);
    }
  };

  const activeTabMeta = TABS.find((t) => t.key === activeTab) ?? TABS[0];
  const activeCount = items.filter((i) => i.ativo).length;

  const colSpanCount =
    activeTab === 'collaborators'
      ? canModifyCatalog
        ? 9
        : 8
      : activeTab === 'fleets'
        ? canModifyCatalog
          ? 7
          : 6
        : canModifyCatalog
          ? 5
          : 4;

  useEffect(() => {
    onStatsChange?.({
      activeCount,
      totalCount: items.length,
      tabLabel: activeTabMeta.label,
    });
  }, [activeCount, items.length, activeTabMeta.label, onStatsChange]);

  return (
    <div className="flex-1 w-full flex flex-col bg-white">
      {/* Navegação de abas de categoria em linha contínua */}
      <div className="w-full bg-white/92 backdrop-blur-[2px] border-b border-slate-200">
        <div className="w-full px-4 sm:px-6 flex items-center gap-1 overflow-x-auto">
          {TABS.map((tab) => {
            const isCurrent = tab.key === activeTab;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setActiveTab(tab.key);
                  setSearchTerm('');
                  setSelectedRowId(null);
                }}
                className={`px-4 py-2.5 text-xs sm:text-sm font-semibold whitespace-nowrap border-b-2 transition cursor-pointer ${
                  isCurrent
                    ? 'border-emerald-800 text-emerald-950 bg-emerald-50/40'
                    : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Barra de ações da planilha (flush, sem caixas aninhadas) */}
      <div className="w-full px-4 sm:px-6 py-2.5 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
        <div className="relative flex-1 min-w-[200px] max-w-md">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={
              activeTab === 'collaborators'
                ? 'Filtrar por nome de guerra, nome completo, ISO ou função...'
                : `Filtrar ${activeTabMeta.label.toLowerCase()}...`
            }
            className="w-full pl-8 pr-8 py-1.5 text-xs sm:text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              aria-label="Limpar filtro"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {!canModifyCatalog && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 mr-1">
              <Lock className="w-3.5 h-3.5 text-slate-400" />
              Somente visualização (Usuário Comum)
            </span>
          )}

          {canModifyCatalog && !isSuperAdmin && (
            <span className="hidden md:inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 mr-1">
              <Lock className="w-3.5 h-3.5 text-slate-400" />
              Exclusão e perfis restritos ao Superadministrador
            </span>
          )}

          <button
            type="button"
            onClick={() => void fetchTabItems(activeTab)}
            title="Atualizar planilha"
            className="p-2 text-slate-600 hover:text-emerald-800 bg-white border border-slate-300 rounded-md transition cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>

          {canModifyCatalog && (
            <>
              <button
                type="button"
                onClick={() => setImportModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-950 bg-white hover:bg-emerald-50 border border-slate-300 hover:border-emerald-400 rounded-md transition cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-800" />
                <span>Importar Planilha / CSV</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setEditingItem(null);
                  setItemModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-md transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{activeTabMeta.addLabel}</span>
              </button>
            </>
          )}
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
              <th className="py-2.5 pl-4 sm:pl-6 pr-3 text-[11px] font-semibold uppercase tracking-wider w-12 border-r border-emerald-800/70">
                #
              </th>

              {activeTab === 'collaborators' && (
                <>
                  <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider min-w-[190px] border-r border-emerald-800/70">
                    Foto / Nome de Guerra
                  </th>
                  <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider min-w-[200px] border-r border-emerald-800/70">
                    Nome Completo
                  </th>
                  <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider w-24 border-r border-emerald-800/70">
                    ISO
                  </th>
                  <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider min-w-[160px] border-r border-emerald-800/70">
                    Função
                  </th>
                  <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider w-44 border-r border-emerald-800/70">
                    Perfil de Acesso
                  </th>
                  <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider w-20 border-r border-emerald-800/70">
                    PIN
                  </th>
                </>
              )}

              {activeTab === 'fleets' && (
                <>
                  <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider w-40 border-r border-emerald-800/70">
                    Código da Frota
                  </th>
                  <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider w-28 border-r border-emerald-800/70">
                    Prefixo
                  </th>
                  <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider w-32 border-r border-emerald-800/70">
                    Número
                  </th>
                  <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider border-r border-emerald-800/70">
                    Categoria
                  </th>
                </>
              )}

              {activeTab === 'islands' && (
                <>
                  <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider w-36 border-r border-emerald-800/70">
                    Nº da Ilha
                  </th>
                  <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider border-r border-emerald-800/70">
                    Descrição / Referência
                  </th>
                </>
              )}

              <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider w-24 border-r border-emerald-800/70">
                Status
              </th>

              {canModifyCatalog && (
                <th className="py-2.5 pl-3 pr-4 sm:pr-6 text-[11px] font-semibold uppercase tracking-wider text-right w-36">
                  Ações
                </th>
              )}
            </tr>
          </thead>

          <tbody className="bg-white">
            {loading ? (
              Array.from({ length: 6 }).map((_, idx) => (
                <tr key={idx} className="h-10 [&>td]:border-b [&>td]:border-slate-200">
                  <td colSpan={colSpanCount} className="px-4 sm:px-6 py-2.5">
                    <div className="h-3.5 bg-slate-100 rounded w-full animate-pulse" />
                  </td>
                </tr>
              ))
            ) : filteredItems.length === 0 ? (
              <tr>
                <td colSpan={colSpanCount} className="py-16 px-4 text-center">
                  <p className="text-sm font-medium text-slate-600">
                    {searchTerm
                      ? `Nenhum registro encontrado para "${searchTerm}".`
                      : `Nenhum item cadastrado em ${activeTabMeta.label}.`}
                  </p>
                  {canModifyCatalog && !searchTerm && (
                    <div className="mt-3 flex items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingItem(null);
                          setItemModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-md transition cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        {activeTabMeta.addLabel}
                      </button>
                      <button
                        type="button"
                        onClick={() => setImportModalOpen(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-950 bg-white hover:bg-emerald-50 border border-slate-300 rounded-md transition cursor-pointer"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-800" />
                        Importar Planilha / CSV
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            ) : (
              filteredItems.map((item, idx) => {
                const isBusy = busyRowId === item.id;
                const isConfirming = confirmDeleteId === item.id;
                const isSelected = selectedRowId === item.id;
                const rowStateClasses = isSelected
                  ? 'bg-emerald-100/75 hover:bg-emerald-100/85 text-slate-900'
                  : !item.ativo
                    ? 'bg-slate-50/70 hover:bg-emerald-50/70 text-slate-400'
                    : 'bg-white hover:bg-emerald-50/75 text-slate-800';
                const rowEditable = canEditRow(item);
                const rowDeletable =
                  canDeleteCatalog &&
                  !(activeTab === 'collaborators' && item.id === currentUser.id);

                return (
                  <tr
                    key={item.id}
                    aria-selected={isSelected}
                    onClick={() =>
                      setSelectedRowId((prev) => (prev === item.id ? null : item.id))
                    }
                    className={`h-10 text-xs sm:text-sm cursor-pointer transition-colors [&>td]:border-b [&>td]:border-slate-300/80 ${rowStateClasses}`}
                  >
                    <td
                      className={`py-1.5 pl-4 sm:pl-6 pr-3 font-mono-report text-xs tabular-nums border-r border-slate-200/70 ${
                        isSelected
                          ? 'text-emerald-950 font-semibold shadow-[inset_3px_0_0_0_#065f46]'
                          : 'text-slate-400'
                      }`}
                    >
                      {idx + 1}
                    </td>

                    {activeTab === 'collaborators' && (() => {
                      const c = item as CatalogCollaborator;
                      const profileColor =
                        c.accessProfile === 'superadmin'
                          ? 'text-emerald-900 font-semibold'
                          : c.accessProfile === 'admin'
                            ? 'text-slate-800 font-semibold'
                            : 'text-slate-500 font-normal';

                      return (
                        <>
                          <td className="p-0 pr-3 h-10 border-r border-slate-200/70">
                            <div className="flex items-stretch h-10 gap-2.5 min-w-0">
                              <PersonAvatar
                                name={c.nome}
                                avatarUrl={c.avatarUrl}
                                size="md"
                                shape="square"
                                className="h-full w-10"
                              />
                              <span
                                className={`flex items-center font-medium truncate ${
                                  c.ativo
                                    ? 'text-slate-900'
                                    : 'text-slate-400 line-through'
                                }`}
                              >
                                {c.nome}
                              </span>
                            </div>
                          </td>
                          <td className="py-1.5 px-3 text-xs text-slate-700 border-r border-slate-200/70">
                            {c.nomeCompleto || <span className="text-slate-300">—</span>}
                          </td>
                          <td className="py-1.5 px-3 font-mono-report text-xs font-semibold tabular-nums text-slate-700 border-r border-slate-200/70 whitespace-nowrap">
                            {c.iso || <span className="text-slate-300 font-normal">—</span>}
                          </td>
                          <td className="py-1.5 px-3 text-xs text-slate-700 border-r border-slate-200/70">
                            {c.funcao || <span className="text-slate-300">—</span>}
                          </td>
                          <td
                            className={`py-1.5 px-3 text-xs border-r border-slate-200/70 whitespace-nowrap ${profileColor}`}
                          >
                            {formatAccessProfileLabel(c.accessProfile)}
                          </td>
                          <td className="py-1.5 px-3 font-mono-report text-xs text-slate-500 tracking-widest border-r border-slate-200/70 whitespace-nowrap">
                            {c.hasPin ? '••••' : <span className="text-slate-300 tracking-normal">—</span>}
                          </td>
                        </>
                      );
                    })()}

                    {activeTab === 'fleets' && (() => {
                      const f = item as CatalogFleet;
                      return (
                        <>
                          <td
                            className={`py-1.5 px-3 font-mono-report font-semibold tabular-nums border-r border-slate-200/70 whitespace-nowrap ${
                              f.ativo ? 'text-slate-900' : 'text-slate-400 line-through'
                            }`}
                          >
                            {f.codigo}
                          </td>
                          <td className="py-1.5 px-3 font-mono-report text-xs text-slate-600 border-r border-slate-200/70">
                            {f.prefixo || <span className="text-slate-300">—</span>}
                          </td>
                          <td className="py-1.5 px-3 font-mono-report text-xs text-slate-700 tabular-nums border-r border-slate-200/70">
                            {f.numero || <span className="text-slate-300">—</span>}
                          </td>
                          <td className="py-1.5 px-3 text-xs text-slate-600 border-r border-slate-200/70">
                            {f.categoria || <span className="text-slate-300">—</span>}
                          </td>
                        </>
                      );
                    })()}

                    {activeTab === 'islands' && (() => {
                      const isl = item as CatalogIsland;
                      return (
                        <>
                          <td
                            className={`py-1.5 px-3 font-mono-report font-semibold tabular-nums border-r border-slate-200/70 whitespace-nowrap ${
                              isl.ativo
                                ? 'text-slate-900'
                                : 'text-slate-400 line-through'
                            }`}
                          >
                            {isl.numero}
                          </td>
                          <td className="py-1.5 px-3 text-xs text-slate-600 border-r border-slate-200/70">
                            {isl.descricao || <span className="text-slate-300">—</span>}
                          </td>
                        </>
                      );
                    })()}

                    {/* Status limpo em texto (zero pills) */}
                    <td className="py-1.5 px-3 text-xs font-semibold border-r border-slate-200/70 whitespace-nowrap">
                      {item.ativo ? (
                        <span className="text-emerald-800">Ativo</span>
                      ) : (
                        <span className="text-slate-400">Inativo</span>
                      )}
                    </td>

                    {canModifyCatalog && (
                      <td
                        onClick={(e) => e.stopPropagation()}
                        className="py-1.5 pl-3 pr-4 sm:pr-6 whitespace-nowrap cursor-default"
                      >
                        <div className="flex items-center justify-end gap-1">
                          {!rowEditable ? (
                            <span
                              title="Apenas Superadministradores podem alterar este perfil"
                              className="inline-flex items-center gap-1 text-[11px] text-slate-400 pr-1"
                            >
                              <Lock className="w-3.5 h-3.5" />
                            </span>
                          ) : isConfirming ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleDelete(item.id)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-white bg-red-600 hover:bg-red-700 rounded cursor-pointer disabled:opacity-50"
                              >
                                <Check className="w-3 h-3" />
                                Excluir
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-1.5 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                              >
                                Cancelar
                              </button>
                            </div>
                          ) : (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => {
                                  setEditingItem(item);
                                  setItemModalOpen(true);
                                }}
                                title="Editar"
                                className="p-1.5 text-slate-500 hover:text-emerald-800 hover:bg-emerald-50 rounded transition cursor-pointer"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={
                                  isBusy ||
                                  (activeTab === 'collaborators' &&
                                    item.id === currentUser.id &&
                                    item.ativo)
                                }
                                onClick={() => void handleToggleActive(item)}
                                title={
                                  activeTab === 'collaborators' &&
                                  item.id === currentUser.id &&
                                  item.ativo
                                    ? 'Você não pode inativar seu próprio usuário'
                                    : item.ativo
                                      ? 'Inativar'
                                      : 'Reativar'
                                }
                                className={`p-1.5 rounded transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                                  item.ativo
                                    ? 'text-slate-500 hover:text-amber-700 hover:bg-amber-50'
                                    : 'text-emerald-700 hover:bg-emerald-50'
                                }`}
                              >
                                <Power className="w-3.5 h-3.5" />
                              </button>
                              {rowDeletable && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => setConfirmDeleteId(item.id)}
                                  title="Excluir"
                                  className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded transition cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <CatalogItemModal
        isOpen={itemModalOpen}
        entity={activeTab}
        editingItem={editingItem}
        currentUserRole={effectiveRole}
        authToken={authToken}
        isGuest={isGuest}
        onGuestSave={handleGuestSave}
        onClose={() => setItemModalOpen(false)}
        onSaved={(msg) => {
          if (!isGuest) {
            void fetchTabItems(activeTab);
            onCatalogChanged();
          }
          onNotify('success', msg);
        }}
      />

      <SpreadsheetImportModal
        isOpen={importModalOpen}
        entity={activeTab}
        authToken={authToken}
        isGuest={isGuest}
        onGuestImport={handleGuestImport}
        onClose={() => setImportModalOpen(false)}
        onImported={(msg) => {
          if (!isGuest) {
            void fetchTabItems(activeTab);
            onCatalogChanged();
          }
          onNotify('success', msg);
        }}
      />
    </div>
  );
};
