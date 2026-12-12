import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Briefcase,
  Check,
  ChevronDown,
  Compass,
  Edit2,
  FileSpreadsheet,
  KeyRound,
  Lock,
  MapPin,
  Plus,
  Power,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Users,
  Wrench,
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
  CatalogPosition,
  ShiftReportDBRow,
} from '../types/report';
import { PATIO_OPTIONS, comparePositionNatural } from '../data/defaultPositions';
import {
  formatPositionPitsSummary,
  normalizePositionPits,
} from '../utils/positionPits';
import { attachFleetEventStats } from '../utils/fleetStats';
import { PersonAvatar } from './PersonAvatar';
import { CatalogItemModal, type AnyCatalogItem } from './CatalogItemModal';
import { SpreadsheetImportModal } from './SpreadsheetImportModal';

interface CatalogManagerViewProps {
  authToken: string;
  currentUser: AuthUser;
  isGuest?: boolean;
  guestCatalog?: CatalogBundle;
  guestReports?: ShiftReportDBRow[];
  onGuestCatalogChange?: (updater: (prev: CatalogBundle) => CatalogBundle) => void;
  onStatsChange?: (stats: { activeCount: number; totalCount: number; tabLabel: string }) => void;
  subheaderPortalTarget?: HTMLDivElement | null;
  onCatalogChanged: () => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

const TABS: { key: CatalogEntityKey; label: string; addLabel: string }[] = [
  { key: 'collaborators', label: 'Colaboradores', addLabel: 'Novo Colaborador' },
  { key: 'fleets', label: 'Frotas', addLabel: 'Nova Frota' },
  { key: 'islands', label: 'Ilhas', addLabel: 'Nova Ilha' },
  { key: 'positions', label: 'Posições', addLabel: 'Nova Posição' },
];

export function formatAccessProfileLabel(profile: AccessProfile): string {
  if (profile === 'admin') return 'Administrador';
  if (profile === 'editor') return 'Editor';
  return 'Sem Acesso';
}

type CollaboratorRoleFilter =
  | 'all'
  | 'gerencia'
  | 'supervisores'
  | 'lt'
  | 'operador';

const COLLABORATOR_ROLE_FILTERS: {
  key: CollaboratorRoleFilter;
  label: string;
  description: string;
}[] = [
  { key: 'gerencia', label: 'Gerência', description: 'Gestão e coordenação' },
  { key: 'supervisores', label: 'Supervisores', description: 'Supervisão de turno' },
  { key: 'lt', label: 'LT', description: 'Líderes de turno' },
  { key: 'operador', label: 'Operadores', description: 'Equipe operacional' },
];

const FUNCAO_OPTIONS = [
  'Operador',
  'Líder de Turno (LT)',
  'Supervisor',
  'Gerência',
] as const;

function normalizeSearch(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function normalizeFuncaoOption(raw?: string | null): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return 'Operador';
  const norm = normalizeSearch(trimmed).replace(/[.\-_]+/g, ' ').replace(/\s+/g, ' ');
  if (
    norm === 'op de abastecimento' ||
    norm === 'operador de abastecimento' ||
    norm === 'operador' ||
    norm.includes('abastecimento')
  ) {
    return 'Operador';
  }
  if (norm === 'lt' || norm.includes('lider') || /\blt\b/.test(norm)) {
    return 'Líder de Turno (LT)';
  }
  if (norm.includes('supervisor')) return 'Supervisor';
  if (norm.includes('geren') || norm.includes('gestor') || norm.includes('coordenad')) {
    return 'Gerência';
  }
  return trimmed;
}

function matchesCollaboratorRoleFilter(
  c: CatalogCollaborator,
  filter: CollaboratorRoleFilter
): boolean {
  if (filter === 'all') return true;
  const fn = normalizeSearch(c.funcao || '');
  const isGerencia =
    fn.includes('geren') || fn.includes('gestor') || fn.includes('coordenad');
  const isSupervisor = fn.includes('supervisor');
  const isLt = fn.includes('lider') || /\blt\b/.test(fn);

  if (filter === 'gerencia') return isGerencia;
  if (filter === 'supervisores') return isSupervisor;
  if (filter === 'lt') return isLt;
  if (filter === 'operador') {
    return !isGerencia && !isSupervisor && !isLt;
  }
  return true;
}

type CollaboratorAccessFilter =
  | 'all'
  | 'with_access'
  | 'admin'
  | 'editor'
  | 'none';

const COLLABORATOR_ACCESS_FILTERS: {
  key: CollaboratorAccessFilter;
  label: string;
  description: string;
}[] = [
  {
    key: 'with_access',
    label: 'Com Acesso',
    description: 'Administradores e Editores',
  },
  {
    key: 'admin',
    label: 'Administrador',
    description: 'CRUD completo e gestão de acessos',
  },
  {
    key: 'editor',
    label: 'Editor',
    description: 'Criar e reeditar registros',
  },
  {
    key: 'none',
    label: 'Sem Acesso',
    description: 'Padrão (sem login no sistema)',
  },
];

function matchesCollaboratorAccessFilter(
  c: CatalogCollaborator,
  filter: CollaboratorAccessFilter
): boolean {
  if (filter === 'all') return true;
  if (filter === 'with_access') {
    return c.accessProfile === 'admin' || c.accessProfile === 'editor';
  }
  return c.accessProfile === filter;
}

function getAutoProfileForFuncaoLocal(funcao?: string | null): AccessProfile {
  const fn = normalizeSearch(funcao || '');
  if (!fn) return 'none';
  if (
    fn.includes('supervisor') ||
    fn.includes('geren') ||
    fn.includes('gestor') ||
    fn.includes('coordenad')
  ) {
    return 'admin';
  }
  if (fn === 'lt' || fn.includes('lider') || /\blt\b/.test(fn)) {
    return 'editor';
  }
  return 'none';
}

function parseGuestProfile(raw: unknown): AccessProfile {
  const s = normalizeSearch(String(raw || ''));
  if (s.includes('super') || s === 'admin' || s === 'administrador' || s === 'adm') {
    return 'admin';
  }
  if (s === 'editor' || s === 'edit') return 'editor';
  return 'none';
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
  guestReports = [],
  onGuestCatalogChange,
  onStatsChange,
  subheaderPortalTarget,
  onCatalogChanged,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<CatalogEntityKey>('collaborators');
  const [items, setItems] = useState<AnyCatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState<CollaboratorRoleFilter>('all');
  const [roleMenuOpen, setRoleMenuOpen] = useState(false);
  const roleMenuRef = useRef<HTMLDivElement | null>(null);
  const [accessFilter, setAccessFilter] =
    useState<CollaboratorAccessFilter>('all');
  const [accessMenuOpen, setAccessMenuOpen] = useState(false);
  const accessMenuRef = useRef<HTMLDivElement | null>(null);
  const [patioFilter, setPatioFilter] = useState<string>('all');
  const [patioMenuOpen, setPatioMenuOpen] = useState(false);
  const patioMenuRef = useRef<HTMLDivElement | null>(null);
  const [positionsFallbackSeed, setPositionsFallbackSeed] = useState(false);

  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<AnyCatalogItem | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyRowId, setBusyRowId] = useState<string | null>(null);
  const [selectedRowId, setSelectedRowId] = useState<string | null>(null);

  useEffect(() => {
    if (!roleMenuOpen && !accessMenuOpen && !patioMenuOpen) return;
    const handleOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (roleMenuOpen && roleMenuRef.current && !roleMenuRef.current.contains(target)) {
        setRoleMenuOpen(false);
      }
      if (
        accessMenuOpen &&
        accessMenuRef.current &&
        !accessMenuRef.current.contains(target)
      ) {
        setAccessMenuOpen(false);
      }
      if (
        patioMenuOpen &&
        patioMenuRef.current &&
        !patioMenuRef.current.contains(target)
      ) {
        setPatioMenuOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setRoleMenuOpen(false);
        setAccessMenuOpen(false);
        setPatioMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [roleMenuOpen, accessMenuOpen, patioMenuOpen]);

  const effectiveRole: AccessProfile = isGuest ? 'admin' : currentUser.role;
  const isAdmin = effectiveRole === 'admin';
  const canModifyCatalog = effectiveRole === 'admin' || effectiveRole === 'editor';
  const canDeleteCatalog = isAdmin;

  const canEditRow = useCallback(
    (item: AnyCatalogItem): boolean => {
      if (!canModifyCatalog) return false;
      if (isAdmin) return true;
      if (activeTab === 'collaborators') {
        return (item as CatalogCollaborator).accessProfile === 'none';
      }
      return true;
    },
    [canModifyCatalog, isAdmin, activeTab]
  );

  const fetchTabItems = useCallback(
    async (tab: CatalogEntityKey) => {
      if (isGuest && guestCatalog) {
        if (tab === 'fleets') {
          const activeGuestReports = guestReports.filter((r) => !r.deleted_at);
          setItems(attachFleetEventStats(guestCatalog.fleets, activeGuestReports));
        } else {
          setItems(guestCatalog[tab] as AnyCatalogItem[]);
        }
        setPositionsFallbackSeed(false);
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
          fallbackSeed?: boolean;
          error?: string;
        };
        if (!response.ok) {
          setErrorMsg(data.error || 'Não foi possível carregar os registros.');
          setItems([]);
          setPositionsFallbackSeed(false);
          return;
        }
        setItems(Array.isArray(data.items) ? data.items : []);
        setPositionsFallbackSeed(tab === 'positions' && Boolean(data.fallbackSeed));
      } catch {
        setErrorMsg('Falha de conexão ao carregar os registros.');
        setItems([]);
        setPositionsFallbackSeed(false);
      } finally {
        setLoading(false);
      }
    },
    [authToken, isGuest, guestCatalog, guestReports]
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
        const funcao = String(payload.funcao || existing?.funcao || 'Operador').trim();
        const autoProfile = getAutoProfileForFuncaoLocal(funcao);
        const funcaoChanged =
          existing && normalizeSearch(funcao) !== normalizeSearch(existing.funcao);
        let accessProfile: AccessProfile =
          payload.accessProfile !== undefined
            ? parseGuestProfile(payload.accessProfile)
            : existing?.accessProfile ?? autoProfile;
        if (!existing && payload.accessProfile === undefined) {
          accessProfile = autoProfile;
        } else if (funcaoChanged && payload.accessProfile === undefined) {
          if (autoProfile === 'admin') accessProfile = 'admin';
          else if (autoProfile === 'editor' && accessProfile === 'none') {
            accessProfile = 'editor';
          }
        }
        const pinProvided = typeof payload.pin === 'string' && payload.pin.trim() !== '';
        const clearPin = payload.clearPin === true;
        const hasPin = pinProvided
          ? true
          : clearPin
            ? false
            : existing?.hasPin ?? false;
        const rawIso = String(payload.iso ?? '').replace(/\D/g, '');
        const nextItem: CatalogCollaborator = {
          id,
          nome: String(payload.nome || '').trim(),
          nomeCompleto: String(payload.nomeCompleto || '').trim(),
          iso: /^\d{4}$/.test(rawIso) ? rawIso : null,
          funcao,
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
      if (activeTab === 'islands') {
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
      }

      const nextPits = normalizePositionPits(payload.pits, payload.pit);
      const nextPos: CatalogPosition = {
        id,
        codigo: String(payload.codigo || '').trim().toUpperCase().replace(/\s+/g, ''),
        patio: String(payload.patio || 'Pátio 1').trim(),
        pit: formatPositionPitsSummary(nextPits),
        pits: nextPits,
        observacoes: String(payload.observacoes || '').trim(),
        ativo,
      };
      return {
        ...prev,
        positions: (editingId
          ? prev.positions.map((x) => (x.id === editingId ? nextPos : x))
          : [...prev.positions, nextPos]
        ).sort(comparePositionNatural),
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
          const funcao = String(row.funcao || existing?.funcao || 'Operador').trim();
          const autoProfile = getAutoProfileForFuncaoLocal(funcao);
          let accessProfile: AccessProfile = row.accessProfile
            ? parseGuestProfile(row.accessProfile)
            : existing?.accessProfile ?? autoProfile;
          if (autoProfile === 'admin') {
            accessProfile = 'admin';
          } else if (autoProfile === 'editor' && accessProfile === 'none') {
            accessProfile = 'editor';
          }
          const pinProvided = typeof row.pin === 'string' && /^\d{4}$/.test(row.pin.trim());
          const item: CatalogCollaborator = {
            id: existing ? existing.id : crypto.randomUUID(),
            nome,
            nomeCompleto: String(row.nomeCompleto || existing?.nomeCompleto || '').trim(),
            iso: /^\d{4}$/.test(rawIso) ? rawIso : existing?.iso ?? null,
            funcao,
            accessProfile,
            hasPin: pinProvided || Boolean(existing?.hasPin),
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

      if (activeTab === 'islands') {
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
      }

      const list = [...prev.positions];
      for (const row of rows) {
        const codigo = String(row.codigo || '').trim().toUpperCase().replace(/\s+/g, '');
        if (!codigo) {
          result.skipped++;
          continue;
        }
        const idx = list.findIndex((x) => x.codigo.toUpperCase() === codigo);
        const nextPits =
          row.pits !== undefined || row.pit !== undefined
            ? normalizePositionPits(row.pits, row.pit)
            : list[idx]?.pits ?? [];
        const item: CatalogPosition = {
          id: idx >= 0 ? list[idx].id : crypto.randomUUID(),
          codigo,
          patio: String(row.patio || list[idx]?.patio || 'Pátio 1').trim(),
          pit: formatPositionPitsSummary(nextPits),
          pits: nextPits,
          observacoes: String(row.observacoes ?? list[idx]?.observacoes ?? '').trim(),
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
      list.sort(comparePositionNatural);
      return { ...prev, positions: list };
    });

    return result;
  };

  const roleFilterCounts = useMemo<Record<CollaboratorRoleFilter, number>>(() => {
    if (activeTab !== 'collaborators') {
      return { all: 0, gerencia: 0, supervisores: 0, lt: 0, operador: 0 };
    }
    const collaborators = items as CatalogCollaborator[];
    return {
      all: collaborators.length,
      gerencia: collaborators.filter((c) => matchesCollaboratorRoleFilter(c, 'gerencia')).length,
      supervisores: collaborators.filter((c) => matchesCollaboratorRoleFilter(c, 'supervisores')).length,
      lt: collaborators.filter((c) => matchesCollaboratorRoleFilter(c, 'lt')).length,
      operador: collaborators.filter((c) => matchesCollaboratorRoleFilter(c, 'operador')).length,
    };
  }, [items, activeTab]);

  const accessFilterCounts = useMemo<
    Record<CollaboratorAccessFilter, number>
  >(() => {
    if (activeTab !== 'collaborators') {
      return { all: 0, with_access: 0, admin: 0, editor: 0, none: 0 };
    }
    const collaborators = items as CatalogCollaborator[];
    return {
      all: collaborators.length,
      with_access: collaborators.filter((c) =>
        matchesCollaboratorAccessFilter(c, 'with_access')
      ).length,
      admin: collaborators.filter((c) => c.accessProfile === 'admin').length,
      editor: collaborators.filter((c) => c.accessProfile === 'editor').length,
      none: collaborators.filter((c) => c.accessProfile === 'none').length,
    };
  }, [items, activeTab]);

  const patioFilterOptions = useMemo(() => {
    if (activeTab !== 'positions') {
      return [] as { label: string; count: number }[];
    }
    const positions = items as CatalogPosition[];
    const counts = new Map<string, number>();
    for (const p of PATIO_OPTIONS) {
      counts.set(p, 0);
    }
    for (const pos of positions) {
      const key = pos.patio || 'Pátio 1';
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .filter(([label, count]) => count > 0 || (PATIO_OPTIONS as readonly string[]).includes(label))
      .sort(([a], [b]) => a.localeCompare(b, 'pt-BR', { numeric: true }))
      .map(([label, count]) => ({ label, count }));
  }, [items, activeTab]);

  const filteredItems = useMemo(() => {
    const q = normalizeSearch(searchTerm);

    return items.filter((item) => {
      if (activeTab === 'collaborators') {
        const c = item as CatalogCollaborator;
        if (!matchesCollaboratorRoleFilter(c, roleFilter)) return false;
        if (!matchesCollaboratorAccessFilter(c, accessFilter)) return false;
        if (!q) return true;
        return (
          normalizeSearch(c.nome).includes(q) ||
          normalizeSearch(c.nomeCompleto).includes(q) ||
          normalizeSearch(c.iso || '').includes(q) ||
          normalizeSearch(c.funcao || 'Operador').includes(q) ||
          normalizeSearch(formatAccessProfileLabel(c.accessProfile)).includes(q)
        );
      }
      if (activeTab === 'positions') {
        const pos = item as CatalogPosition;
        if (patioFilter !== 'all' && pos.patio !== patioFilter) return false;
        if (!q) return true;
        const pitList = normalizePositionPits(pos.pits, pos.pit);
        return (
          normalizeSearch(pos.patio).includes(q) ||
          normalizeSearch(pos.codigo).includes(q) ||
          normalizeSearch(pos.pit || '').includes(q) ||
          normalizeSearch(pos.observacoes || '').includes(q) ||
          pitList.some(
            (p) =>
              normalizeSearch(p.codigo).includes(q) ||
              normalizeSearch(p.observacoes || '').includes(q) ||
              (!p.ativo && 'interditado inativo'.includes(q))
          )
        );
      }
      if (!q) return true;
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
  }, [
    items,
    searchTerm,
    activeTab,
    roleFilter,
    accessFilter,
    patioFilter,
  ]);

  const handleInlineFuncaoChange = async (
    collab: CatalogCollaborator,
    nextFuncao: string
  ) => {
    const currentFuncao = normalizeFuncaoOption(collab.funcao);
    if (!isAdmin || nextFuncao === currentFuncao) return;

    const autoProfile = getAutoProfileForFuncaoLocal(nextFuncao);
    const expectedNextProfile: AccessProfile =
      autoProfile === 'admin'
        ? 'admin'
        : autoProfile === 'editor' && collab.accessProfile === 'none'
          ? 'editor'
          : collab.accessProfile;

    if (isGuest && onGuestCatalogChange) {
      onGuestCatalogChange((prev) => ({
        ...prev,
        collaborators: prev.collaborators.map((x) =>
          x.id === collab.id
            ? { ...x, funcao: nextFuncao, accessProfile: expectedNextProfile }
            : x
        ),
      }));
      onNotify(
        'success',
        expectedNextProfile !== collab.accessProfile
          ? `Função de ${collab.nome} alterada para ${nextFuncao} (perfil promovido para ${formatAccessProfileLabel(expectedNextProfile)} — modo convidado).`
          : `Função de ${collab.nome} alterada para ${nextFuncao} (modo convidado).`
      );
      return;
    }

    setBusyRowId(collab.id);
    setErrorMsg(null);
    try {
      const response = await fetch(
        `/api/catalog/collaborators/${encodeURIComponent(collab.id)}`,
        {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ funcao: nextFuncao }),
        }
      );
      const data = (await response.json().catch(() => ({}))) as {
        item?: CatalogCollaborator;
        error?: string;
      };
      if (!response.ok) {
        onNotify('error', data.error || 'Não foi possível alterar a função.');
        return;
      }
      await fetchTabItems(activeTab);
      onCatalogChanged();

      const resultingProfile = data.item?.accessProfile ?? expectedNextProfile;
      const resultingHasPin = data.item?.hasPin ?? collab.hasPin;
      if (resultingProfile !== collab.accessProfile) {
        if (resultingProfile !== 'none' && !resultingHasPin) {
          onNotify(
            'success',
            `Função de ${collab.nome} alterada para ${nextFuncao}. Perfil promovido para ${formatAccessProfileLabel(resultingProfile)} — defina um PIN de 4 dígitos para liberar o login.`
          );
        } else {
          onNotify(
            'success',
            `Função de ${collab.nome} alterada para ${nextFuncao} (perfil promovido para ${formatAccessProfileLabel(resultingProfile)}).`
          );
        }
      } else {
        onNotify('success', `Função de ${collab.nome} alterada para ${nextFuncao}.`);
      }
    } catch {
      onNotify('error', 'Falha de conexão ao atualizar a função.');
    } finally {
      setBusyRowId(null);
    }
  };

  const handleInlineAccessChange = async (
    collab: CatalogCollaborator,
    nextProfile: AccessProfile
  ) => {
    if (!isAdmin || nextProfile === collab.accessProfile) return;
    if (collab.id === currentUser.id && nextProfile === 'none') {
      onNotify('error', 'Você não pode remover seu próprio acesso ao sistema.');
      return;
    }

    if (isGuest && onGuestCatalogChange) {
      onGuestCatalogChange((prev) => ({
        ...prev,
        collaborators: prev.collaborators.map((x) =>
          x.id === collab.id ? { ...x, accessProfile: nextProfile } : x
        ),
      }));
      onNotify(
        'success',
        `Perfil de ${collab.nome} alterado para ${formatAccessProfileLabel(nextProfile)} (modo convidado).`
      );
      return;
    }

    setBusyRowId(collab.id);
    setErrorMsg(null);
    try {
      const response = await fetch(
        `/api/catalog/collaborators/${encodeURIComponent(collab.id)}`,
        {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ accessProfile: nextProfile }),
        }
      );
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        onNotify('error', data.error || 'Não foi possível alterar o perfil de acesso.');
        return;
      }
      await fetchTabItems(activeTab);
      onCatalogChanged();
      if (nextProfile !== 'none' && !collab.hasPin) {
        onNotify(
          'success',
          `Perfil de ${collab.nome} alterado para ${formatAccessProfileLabel(nextProfile)}. Defina um PIN de 4 dígitos para liberar o login.`
        );
      } else {
        onNotify(
          'success',
          `Perfil de ${collab.nome} alterado para ${formatAccessProfileLabel(nextProfile)}.`
        );
      }
    } catch {
      onNotify('error', 'Falha de conexão ao atualizar o perfil de acesso.');
    } finally {
      setBusyRowId(null);
    }
  };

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
      : activeTab === 'positions'
        ? canModifyCatalog
          ? 7
          : 6
        : activeTab === 'fleets'
          ? canModifyCatalog
            ? 6
            : 5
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

  const toolbarContent = (
    <>
      <div className="flex flex-wrap items-center justify-end gap-2 flex-1 min-w-0">
        <div className="relative w-full sm:w-52 lg:w-60">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={
              activeTab === 'collaborators'
                ? 'Buscar colaborador...'
                : `Buscar ${activeTabMeta.label.toLowerCase()}...`
            }
            className="w-full pl-8 pr-8 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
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

        {activeTab === 'collaborators' && (() => {
          const activeRoleMeta = COLLABORATOR_ROLE_FILTERS.find(
            (opt) => opt.key === roleFilter
          );
          const renderRoleIcon = (key: CollaboratorRoleFilter, isActive: boolean) => {
            const cls = `w-3.5 h-3.5 shrink-0 ${
              isActive ? 'text-emerald-700' : 'text-slate-400'
            }`;
            if (key === 'gerencia') return <Briefcase className={cls} />;
            if (key === 'supervisores') return <ShieldCheck className={cls} />;
            if (key === 'lt') return <Compass className={cls} />;
            if (key === 'operador') return <Wrench className={cls} />;
            return <Users className={cls} />;
          };

          return (
            <div ref={roleMenuRef} className="relative">
              <button
                type="button"
                aria-haspopup="listbox"
                aria-expanded={roleMenuOpen}
                onClick={() => {
                  setAccessMenuOpen(false);
                  setRoleMenuOpen((prev) => !prev);
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition cursor-pointer whitespace-nowrap ${
                  roleFilter !== 'all'
                    ? 'bg-emerald-50/90 border-emerald-600/70 text-emerald-950 hover:bg-emerald-50'
                    : 'bg-white border-slate-300 text-slate-700 hover:border-slate-400 hover:bg-slate-50'
                }`}
              >
                {roleFilter === 'all' ? (
                  <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-800 shrink-0" />
                ) : (
                  renderRoleIcon(roleFilter, true)
                )}
                <span className="font-semibold">
                  {activeRoleMeta ? activeRoleMeta.label : 'Função'}
                </span>
                <span
                  className={`text-[11px] tabular-nums ${
                    roleFilter !== 'all' ? 'text-emerald-800/80' : 'text-slate-400'
                  }`}
                >
                  ({roleFilterCounts[roleFilter]})
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-150 ${
                    roleMenuOpen ? 'rotate-180 text-emerald-800' : ''
                  }`}
                />
              </button>

              {roleMenuOpen && (
                <div
                  role="listbox"
                  aria-label="Filtrar colaboradores por função"
                  className="absolute right-0 mt-1.5 w-64 bg-white border border-slate-200 rounded-xl shadow-xl shadow-slate-900/10 ring-1 ring-black/5 py-1.5 z-50"
                >
                  <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Filtrar por função
                  </div>

                  <button
                    type="button"
                    role="option"
                    aria-selected={roleFilter === 'all'}
                    onClick={() => {
                      setRoleFilter('all');
                      setRoleMenuOpen(false);
                      setSelectedRowId(null);
                    }}
                    className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left transition cursor-pointer ${
                      roleFilter === 'all'
                        ? 'bg-emerald-50/90 text-emerald-950'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      {renderRoleIcon('all', roleFilter === 'all')}
                      <span className="text-xs font-semibold truncate">
                        Todas as funções
                      </span>
                    </span>
                    <span className="flex items-center gap-2 shrink-0">
                      <span className="text-[11px] font-medium text-slate-400 tabular-nums">
                        {roleFilterCounts.all}
                      </span>
                      <Check
                        className={`w-3.5 h-3.5 ${
                          roleFilter === 'all'
                            ? 'text-emerald-700 opacity-100'
                            : 'opacity-0'
                        }`}
                      />
                    </span>
                  </button>

                  <div className="my-1 border-t border-slate-100" />

                  {COLLABORATOR_ROLE_FILTERS.map((opt) => {
                    const isActive = roleFilter === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        role="option"
                        aria-selected={isActive}
                        onClick={() => {
                          setRoleFilter(opt.key);
                          setRoleMenuOpen(false);
                          setSelectedRowId(null);
                        }}
                        className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left transition cursor-pointer ${
                          isActive
                            ? 'bg-emerald-50/90 text-emerald-950'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          {renderRoleIcon(opt.key, isActive)}
                          <span className="min-w-0">
                            <span className="block text-xs font-semibold leading-tight truncate">
                              {opt.label}
                            </span>
                            <span className="block text-[11px] text-slate-400 leading-tight truncate">
                              {opt.description}
                            </span>
                          </span>
                        </span>
                        <span className="flex items-center gap-2 shrink-0">
                          <span
                            className={`text-[11px] font-semibold tabular-nums ${
                              isActive ? 'text-emerald-800' : 'text-slate-400'
                            }`}
                          >
                            {roleFilterCounts[opt.key]}
                          </span>
                          <Check
                            className={`w-3.5 h-3.5 ${
                              isActive
                                ? 'text-emerald-700 opacity-100'
                                : 'opacity-0'
                            }`}
                          />
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })()}

        {activeTab === 'collaborators' && (() => {
          const activeAccessMeta = COLLABORATOR_ACCESS_FILTERS.find(
            (opt) => opt.key === accessFilter
          );
          const renderAccessIcon = (
            key: CollaboratorAccessFilter,
            isActive: boolean
          ) => {
            const cls = `w-3.5 h-3.5 shrink-0 ${
              isActive ? 'text-emerald-700' : 'text-slate-400'
            }`;
            if (key === 'admin') return <ShieldCheck className={cls} />;
            if (key === 'editor') return <Shield className={cls} />;
            if (key === 'with_access') return <KeyRound className={cls} />;
            return <Users className={cls} />;
          };

          return (
            <div ref={accessMenuRef} className="relative">
              <button
                type="button"
                aria-haspopup="listbox"
                aria-expanded={accessMenuOpen}
                onClick={() => {
                  setRoleMenuOpen(false);
                  setAccessMenuOpen((prev) => !prev);
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition cursor-pointer whitespace-nowrap ${
                  accessFilter !== 'all'
                    ? 'bg-emerald-50/90 border-emerald-600/70 text-emerald-950 hover:bg-emerald-50'
                    : 'bg-white border-slate-300 text-slate-700 hover:border-slate-400 hover:bg-slate-50'
                }`}
              >
                {accessFilter === 'all' ? (
                  <KeyRound className="w-3.5 h-3.5 text-emerald-800 shrink-0" />
                ) : (
                  renderAccessIcon(accessFilter, true)
                )}
                <span className="font-semibold">
                  {activeAccessMeta ? activeAccessMeta.label : 'Acesso'}
                </span>
                <span
                  className={`text-[11px] tabular-nums ${
                    accessFilter !== 'all'
                      ? 'text-emerald-800/80'
                      : 'text-slate-400'
                  }`}
                >
                  ({accessFilterCounts[accessFilter]})
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-150 ${
                    accessMenuOpen ? 'rotate-180 text-emerald-800' : ''
                  }`}
                />
              </button>

              {accessMenuOpen && (
                <div
                  role="listbox"
                  aria-label="Filtrar colaboradores por perfil de acesso"
                  className="absolute right-0 mt-1.5 w-64 bg-white border border-slate-200 rounded-xl shadow-xl shadow-slate-900/10 ring-1 ring-black/5 py-1.5 z-50"
                >
                  <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Perfil de acesso
                  </div>

                  <button
                    type="button"
                    role="option"
                    aria-selected={accessFilter === 'all'}
                    onClick={() => {
                      setAccessFilter('all');
                      setAccessMenuOpen(false);
                      setSelectedRowId(null);
                    }}
                    className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left transition cursor-pointer ${
                      accessFilter === 'all'
                        ? 'bg-emerald-50/90 text-emerald-950'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      {renderAccessIcon('all', accessFilter === 'all')}
                      <span className="text-xs font-semibold truncate">
                        Todos os perfis
                      </span>
                    </span>
                    <span className="flex items-center gap-2 shrink-0">
                      <span className="text-[11px] font-medium text-slate-400 tabular-nums">
                        {accessFilterCounts.all}
                      </span>
                      <Check
                        className={`w-3.5 h-3.5 ${
                          accessFilter === 'all'
                            ? 'text-emerald-700 opacity-100'
                            : 'opacity-0'
                        }`}
                      />
                    </span>
                  </button>

                  <div className="my-1 border-t border-slate-100" />

                  {COLLABORATOR_ACCESS_FILTERS.map((opt) => {
                    const isActive = accessFilter === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        role="option"
                        aria-selected={isActive}
                        onClick={() => {
                          setAccessFilter(opt.key);
                          setAccessMenuOpen(false);
                          setSelectedRowId(null);
                        }}
                        className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left transition cursor-pointer ${
                          isActive
                            ? 'bg-emerald-50/90 text-emerald-950'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          {renderAccessIcon(opt.key, isActive)}
                          <span className="min-w-0">
                            <span className="block text-xs font-semibold leading-tight truncate">
                              {opt.label}
                            </span>
                            <span className="block text-[11px] text-slate-400 leading-tight truncate">
                              {opt.description}
                            </span>
                          </span>
                        </span>
                        <span className="flex items-center gap-2 shrink-0">
                          <span
                            className={`text-[11px] font-semibold tabular-nums ${
                              isActive ? 'text-emerald-800' : 'text-slate-400'
                            }`}
                          >
                            {accessFilterCounts[opt.key]}
                          </span>
                          <Check
                            className={`w-3.5 h-3.5 ${
                              isActive
                                ? 'text-emerald-700 opacity-100'
                                : 'opacity-0'
                            }`}
                          />
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })()}

        {activeTab === 'positions' && (
          <div ref={patioMenuRef} className="relative">
            <button
              type="button"
              aria-haspopup="listbox"
              aria-expanded={patioMenuOpen}
              onClick={() => setPatioMenuOpen((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition cursor-pointer whitespace-nowrap ${
                patioFilter !== 'all'
                  ? 'bg-emerald-50/90 border-emerald-600/70 text-emerald-950 hover:bg-emerald-50'
                  : 'bg-white border-slate-300 text-slate-700 hover:border-slate-400 hover:bg-slate-50'
              }`}
            >
              <MapPin className="w-3.5 h-3.5 text-emerald-800 shrink-0" />
              <span className="font-semibold">
                {patioFilter === 'all' ? 'Pátio' : patioFilter}
              </span>
              <span
                className={`text-[11px] tabular-nums ${
                  patioFilter !== 'all' ? 'text-emerald-800/80' : 'text-slate-400'
                }`}
              >
                (
                {patioFilter === 'all'
                  ? items.length
                  : patioFilterOptions.find((p) => p.label === patioFilter)?.count ?? 0}
                )
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-150 ${
                  patioMenuOpen ? 'rotate-180 text-emerald-800' : ''
                }`}
              />
            </button>

            {patioMenuOpen && (
              <div
                role="listbox"
                aria-label="Filtrar posições por pátio"
                className="absolute right-0 mt-1.5 w-52 bg-white border border-slate-200 rounded-xl shadow-xl shadow-slate-900/10 ring-1 ring-black/5 py-1.5 z-50"
              >
                <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Filtrar por pátio
                </div>
                <button
                  type="button"
                  role="option"
                  aria-selected={patioFilter === 'all'}
                  onClick={() => {
                    setPatioFilter('all');
                    setPatioMenuOpen(false);
                    setSelectedRowId(null);
                  }}
                  className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left transition cursor-pointer ${
                    patioFilter === 'all'
                      ? 'bg-emerald-50/90 text-emerald-950'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span className="text-xs font-semibold">Todos os Pátios</span>
                  <span className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] font-medium text-slate-400 tabular-nums">
                      {items.length}
                    </span>
                    <Check
                      className={`w-3.5 h-3.5 ${
                        patioFilter === 'all'
                          ? 'text-emerald-700 opacity-100'
                          : 'opacity-0'
                      }`}
                    />
                  </span>
                </button>
                <div className="my-1 border-t border-slate-100" />
                {patioFilterOptions.map((opt) => {
                  const isActive = patioFilter === opt.label;
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      onClick={() => {
                        setPatioFilter(opt.label);
                        setPatioMenuOpen(false);
                        setSelectedRowId(null);
                      }}
                      className={`w-full px-3 py-1.5 flex items-center justify-between gap-2 text-left transition cursor-pointer ${
                        isActive
                          ? 'bg-emerald-50/90 text-emerald-950'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className="text-xs font-semibold">{opt.label}</span>
                      <span className="flex items-center gap-2 shrink-0">
                        <span
                          className={`text-[11px] font-semibold tabular-nums ${
                            isActive ? 'text-emerald-800' : 'text-slate-400'
                          }`}
                        >
                          {opt.count}
                        </span>
                        <Check
                          className={`w-3.5 h-3.5 ${
                            isActive ? 'text-emerald-700 opacity-100' : 'opacity-0'
                          }`}
                        />
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => void fetchTabItems(activeTab)}
          title="Atualizar planilha"
          className="p-1.5 text-slate-600 hover:text-emerald-800 bg-white border border-slate-300 rounded-md transition cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>

        {canModifyCatalog && (
          <>
            <button
              type="button"
              onClick={() => setImportModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-emerald-950 bg-white hover:bg-emerald-50 border border-slate-300 hover:border-emerald-400 rounded-md transition cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-800 shrink-0" />
              <span>Importar Planilha / CSV</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setEditingItem(null);
                setItemModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-md transition cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>{activeTabMeta.addLabel}</span>
            </button>
          </>
        )}
      </div>
    </>
  );

  return (
    <div className="flex-1 w-full flex flex-col bg-white">
      {subheaderPortalTarget && createPortal(toolbarContent, subheaderPortalTarget)}

      {/* Navegação de abas de categoria em linha contínua */}
      <div className="w-full bg-white/92 backdrop-blur-[2px] border-b border-slate-200">
        <div className="w-full px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-1 overflow-x-auto">
            {TABS.map((tab) => {
              const isCurrent = tab.key === activeTab;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab.key);
                    setSearchTerm('');
                    setRoleFilter('all');
                    setRoleMenuOpen(false);
                    setAccessFilter('all');
                    setAccessMenuOpen(false);
                    setPatioFilter('all');
                    setPatioMenuOpen(false);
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

          <div className="hidden sm:flex items-center gap-3 text-xs text-slate-500 shrink-0 tabular-nums">
            {!canModifyCatalog && (
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-500">
                <Lock className="w-3.5 h-3.5 text-slate-400" />
                Somente visualização
              </span>
            )}
            {canModifyCatalog && !isAdmin && (
              <span className="hidden xl:inline-flex items-center gap-1.5 font-medium text-slate-500">
                <Lock className="w-3.5 h-3.5 text-slate-400" />
                Perfis de acesso, PINs e exclusões restritos ao Administrador
              </span>
            )}
            <span className="text-slate-600">
              <strong className="text-slate-900">{activeCount}</strong> ativos de{' '}
              <strong className="text-slate-900">{items.length}</strong> registros
            </span>
          </div>
        </div>
      </div>

      {/* Fallback da barra de ações caso não haja portal de sub-cabeçalho */}
      {!subheaderPortalTarget && (
        <div className="w-full px-4 sm:px-6 py-2.5 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
          {toolbarContent}
        </div>
      )}

      {errorMsg && (
        <div className="w-full px-4 sm:px-6 py-2.5 bg-red-50 border-b border-red-200 flex items-center gap-2 text-xs font-medium text-red-700">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {activeTab === 'positions' && positionsFallbackSeed && !isGuest && (
        <div className="w-full px-4 sm:px-6 py-2 bg-amber-50 border-b border-amber-200 flex items-center gap-2 text-xs font-medium text-amber-900">
          <AlertCircle className="w-4 h-4 shrink-0 text-amber-700" />
          <span>
            Exibindo as posições padrão dos Pátios 1 a 7. Execute o SQL da tabela{' '}
            <code className="font-mono-report font-semibold">catalog_positions</code> no Supabase para salvar alterações.
          </span>
        </div>
      )}

      {/* Planilha Full-Width Edge-to-Edge */}
      <div className="w-full flex-1 overflow-x-auto">
        <table className="w-full text-left border-collapse bg-white/92">
          <thead className="bg-slate-50/80 text-slate-700">
            <tr className="border-b border-slate-200">
              <th className="py-2.5 pl-4 sm:pl-6 pr-3 text-[11px] font-semibold uppercase tracking-wider w-12 border-r border-slate-200">
                #
              </th>

              {activeTab === 'collaborators' && (
                <>
                  <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider min-w-[190px] border-r border-slate-200">
                    Foto / Nome de Guerra
                  </th>
                  <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider min-w-[200px] border-r border-slate-200">
                    Nome Completo
                  </th>
                  <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider w-24 border-r border-slate-200">
                    ISO
                  </th>
                  <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider min-w-[160px] border-r border-slate-200">
                    Função
                  </th>
                  <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider w-44 border-r border-slate-200">
                    Perfil de Acesso
                  </th>
                  <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider w-20 border-r border-slate-200">
                    PIN
                  </th>
                </>
              )}

              {activeTab === 'fleets' && (
                <>
                  <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider w-36 border-r border-slate-200">
                    Número
                  </th>
                  <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider border-r border-slate-200">
                    Categoria
                  </th>
                  <th
                    title="Quantidade de registros em que a frota participou de eventos e ocorrências"
                    className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-center w-24 border-r border-slate-200"
                  >
                    Reg.
                  </th>
                </>
              )}

              {activeTab === 'islands' && (
                <>
                  <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider w-36 border-r border-slate-200">
                    Nº da Ilha
                  </th>
                  <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider border-r border-slate-200">
                    Descrição / Referência
                  </th>
                </>
              )}

              {activeTab === 'positions' && (
                <>
                  <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider w-28 border-r border-slate-200">
                    Pátio
                  </th>
                  <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider w-28 border-r border-slate-200">
                    Posição
                  </th>
                  <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider min-w-[200px] border-r border-slate-200">
                    Nº PIT
                  </th>
                </>
              )}

              <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider w-24 border-r border-slate-200">
                Status
              </th>

              {activeTab === 'positions' && (
                <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider min-w-[200px] border-r border-slate-200">
                  Observações
                </th>
              )}

              {canModifyCatalog && (
                <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-center w-36">
                  Ações
                </th>
              )}
            </tr>
          </thead>

          <tbody className="bg-white">
            {loading ? (
              Array.from({ length: 6 }).map((_, idx) => (
                <tr
                  key={idx}
                  className="animate-pulse [&>td]:border-b [&>td]:border-slate-200"
                >
                  <td colSpan={colSpanCount} className="px-4 sm:px-6 py-3">
                    <div className="h-4 bg-slate-200 rounded w-full" />
                  </td>
                </tr>
              ))
            ) : filteredItems.length === 0 ? (
              <tr>
                <td colSpan={colSpanCount} className="py-16 px-4 text-center">
                  <p className="text-sm font-semibold text-slate-700">
                    {searchTerm ||
                    (activeTab === 'collaborators' &&
                      (roleFilter !== 'all' || accessFilter !== 'all')) ||
                    (activeTab === 'positions' && patioFilter !== 'all')
                      ? 'Nenhum registro encontrado para os filtros aplicados.'
                      : `Nenhum item cadastrado em ${activeTabMeta.label}.`}
                  </p>
                  {(searchTerm ||
                    (activeTab === 'collaborators' &&
                      (roleFilter !== 'all' || accessFilter !== 'all')) ||
                    (activeTab === 'positions' && patioFilter !== 'all')) && (
                    <div className="mt-3 flex items-center justify-center">
                      <button
                        type="button"
                        onClick={() => {
                          setSearchTerm('');
                          setRoleFilter('all');
                          setAccessFilter('all');
                          setPatioFilter('all');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-950 bg-slate-100 hover:bg-emerald-50 border border-slate-300 rounded-md transition cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        Limpar filtros
                      </button>
                    </div>
                  )}
                  {canModifyCatalog &&
                    !searchTerm &&
                    roleFilter === 'all' &&
                    accessFilter === 'all' &&
                    patioFilter === 'all' && (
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
                  ? 'bg-emerald-100/75 hover:bg-emerald-100/85'
                  : !item.ativo
                    ? 'bg-slate-50/60 hover:bg-emerald-50/60'
                    : 'bg-white hover:bg-emerald-50/75';
                const rowEditable = canEditRow(item);
                const rowDeletable =
                  canDeleteCatalog &&
                  !(activeTab === 'collaborators' && item.id === currentUser.id);
                const isCollaboratorsTab = activeTab === 'collaborators';
                const cellAlign = isCollaboratorsTab ? 'align-middle' : 'align-top';
                const cellPadY = isCollaboratorsTab ? 'py-2' : 'py-2.5';

                return (
                  <tr
                    key={item.id}
                    aria-selected={isSelected}
                    onClick={() =>
                      setSelectedRowId((prev) => (prev === item.id ? null : item.id))
                    }
                    className={`cursor-pointer transition-colors [&>td]:border-b [&>td]:border-slate-300/80 ${rowStateClasses}`}
                  >
                    <td
                      className={`${cellPadY} pl-4 sm:pl-6 pr-3 ${cellAlign} border-r border-slate-100 font-mono-report text-xs tabular-nums whitespace-nowrap ${
                        isSelected
                          ? 'text-emerald-950 font-bold shadow-[inset_3px_0_0_0_#065f46]'
                          : 'text-slate-400 font-medium'
                      }`}
                    >
                      {idx + 1}
                    </td>

                    {activeTab === 'collaborators' && (() => {
                      const c = item as CatalogCollaborator;
                      const profileColor =
                        c.accessProfile === 'admin'
                          ? 'text-emerald-900 font-semibold'
                          : c.accessProfile === 'editor'
                            ? 'text-slate-800 font-semibold'
                            : 'text-slate-500 font-normal';
                      const isSelfRow = c.id === currentUser.id;

                      return (
                        <>
                          <td className="p-0 pr-3 h-10 align-middle border-r border-slate-100">
                            <div className="flex items-stretch h-10 gap-2.5 min-w-0">
                              <PersonAvatar
                                name={c.nome}
                                avatarUrl={c.avatarUrl}
                                size="md"
                                shape="square"
                                className="h-full w-10"
                              />
                              <span
                                className={`flex items-center text-xs font-semibold truncate ${
                                  c.ativo
                                    ? 'text-slate-900'
                                    : 'text-slate-400 line-through'
                                }`}
                              >
                                {c.nome}
                              </span>
                            </div>
                          </td>
                          <td className="py-2 px-3 align-middle text-xs text-slate-700 border-r border-slate-100">
                            {c.nomeCompleto || <span className="text-slate-300">—</span>}
                          </td>
                          <td className="py-2 px-3 align-middle font-mono-report text-xs font-semibold tabular-nums text-slate-700 border-r border-slate-100 whitespace-nowrap">
                            {c.iso || <span className="text-slate-300 font-normal">—</span>}
                          </td>
                          <td
                            onClick={(e) => {
                              if (isAdmin) e.stopPropagation();
                            }}
                            className={`align-middle border-r border-slate-100 whitespace-nowrap ${
                              isAdmin ? 'p-1' : 'py-2 px-3 text-xs text-slate-700'
                            }`}
                          >
                            {(() => {
                              const normalizedFuncao = normalizeFuncaoOption(c.funcao);
                              if (!isAdmin) return normalizedFuncao;
                              const isStandard = (
                                FUNCAO_OPTIONS as readonly string[]
                              ).includes(normalizedFuncao);
                              return (
                                <select
                                  aria-label={`Função de ${c.nome}`}
                                  value={normalizedFuncao}
                                  disabled={isBusy}
                                  onChange={(e) =>
                                    void handleInlineFuncaoChange(c, e.target.value)
                                  }
                                  className="w-full px-2 py-1 text-xs rounded border border-transparent hover:border-slate-300 focus:border-emerald-700 focus:outline-none focus:ring-1 focus:ring-emerald-700 bg-transparent hover:bg-white focus:bg-white transition cursor-pointer disabled:opacity-50 disabled:cursor-wait text-slate-700 font-medium"
                                >
                                  {FUNCAO_OPTIONS.map((opt) => (
                                    <option
                                      key={opt}
                                      value={opt}
                                      className="text-slate-800 font-normal"
                                    >
                                      {opt}
                                    </option>
                                  ))}
                                  {!isStandard && (
                                    <option
                                      value={normalizedFuncao}
                                      className="text-slate-600 font-normal"
                                    >
                                      {normalizedFuncao}
                                    </option>
                                  )}
                                </select>
                              );
                            })()}
                          </td>
                          <td
                            onClick={(e) => {
                              if (isAdmin) e.stopPropagation();
                            }}
                            className={`align-middle border-r border-slate-100 whitespace-nowrap ${
                              isAdmin ? 'p-1' : `py-2 px-3 text-xs ${profileColor}`
                            }`}
                          >
                            {isAdmin ? (
                              <select
                                aria-label={`Perfil de acesso de ${c.nome}`}
                                value={c.accessProfile}
                                disabled={isBusy}
                                onChange={(e) =>
                                  void handleInlineAccessChange(
                                    c,
                                    e.target.value as AccessProfile
                                  )
                                }
                                className={`w-full px-2 py-1 text-xs rounded border border-transparent hover:border-slate-300 focus:border-emerald-700 focus:outline-none focus:ring-1 focus:ring-emerald-700 bg-transparent hover:bg-white focus:bg-white transition cursor-pointer disabled:opacity-50 disabled:cursor-wait ${profileColor}`}
                              >
                                <option
                                  value="none"
                                  disabled={isSelfRow}
                                  className="text-slate-600 font-normal"
                                >
                                  Sem Acesso
                                </option>
                                <option
                                  value="editor"
                                  className="text-slate-800 font-semibold"
                                >
                                  Editor
                                </option>
                                <option
                                  value="admin"
                                  className="text-emerald-900 font-semibold"
                                >
                                  Administrador
                                </option>
                              </select>
                            ) : (
                              formatAccessProfileLabel(c.accessProfile)
                            )}
                          </td>
                          <td className="py-2 px-3 align-middle font-mono-report text-xs text-slate-500 tracking-widest border-r border-slate-100 whitespace-nowrap">
                            {c.hasPin ? (
                              '••••'
                            ) : isAdmin && c.accessProfile !== 'none' ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setEditingItem(c);
                                  setItemModalOpen(true);
                                }}
                                title="Definir PIN de 4 dígitos para liberar o login"
                                className="font-sans tracking-normal text-[11px] font-semibold text-amber-700 hover:text-amber-900 hover:underline cursor-pointer"
                              >
                                Definir PIN
                              </button>
                            ) : (
                              <span className="text-slate-300 tracking-normal">—</span>
                            )}
                          </td>
                        </>
                      );
                    })()}

                    {activeTab === 'fleets' && (() => {
                      const f = item as CatalogFleet;
                      const count = f.eventCount ?? 0;
                      const breakdown = f.eventBreakdown;
                      const detailParts: string[] = [];
                      if (breakdown) {
                        if (breakdown.foraServico > 0) {
                          detailParts.push(`${breakdown.foraServico} fora de serviço`);
                        }
                        if (breakdown.hibernacao > 0) {
                          detailParts.push(`${breakdown.hibernacao} hibernação`);
                        }
                        if (breakdown.liberadas > 0) {
                          detailParts.push(`${breakdown.liberadas} liberada(s)`);
                        }
                        if (breakdown.vazamentos > 0) {
                          detailParts.push(`${breakdown.vazamentos} vazamento(s) JET`);
                        }
                      }
                      const countTooltip =
                        count > 0
                          ? detailParts.length > 0
                            ? `${count} ${count === 1 ? 'registro' : 'registros'}: ${detailParts.join(' · ')}`
                            : `${count} ${count === 1 ? 'registro' : 'registros'} em ocorrências`
                          : 'Nenhum registro em eventos ou ocorrências';

                      return (
                        <>
                          <td
                            className={`py-2.5 px-3 align-top font-mono-report text-xs font-bold tabular-nums border-r border-slate-100 whitespace-nowrap ${
                              f.ativo ? 'text-emerald-950' : 'text-slate-400 line-through'
                            }`}
                          >
                            {f.numero || f.codigo || <span className="text-slate-300 font-normal">—</span>}
                          </td>
                          <td className="py-2.5 px-3 align-top text-xs text-slate-700 border-r border-slate-100">
                            {f.categoria || <span className="text-slate-300">—</span>}
                          </td>
                          <td
                            title={countTooltip}
                            className="py-2.5 px-3 align-top font-mono-report text-xs text-center tabular-nums border-r border-slate-100 whitespace-nowrap"
                          >
                            <span
                              className={
                                count > 0
                                  ? 'text-slate-800 font-semibold'
                                  : 'text-slate-400 font-medium'
                              }
                            >
                              {count}
                            </span>
                          </td>
                        </>
                      );
                    })()}

                    {activeTab === 'islands' && (() => {
                      const isl = item as CatalogIsland;
                      return (
                        <>
                          <td
                            className={`py-2.5 px-3 align-top font-mono-report text-xs font-bold tabular-nums border-r border-slate-100 whitespace-nowrap ${
                              isl.ativo
                                ? 'text-emerald-950'
                                : 'text-slate-400 line-through'
                            }`}
                          >
                            {isl.numero}
                          </td>
                          <td className="py-2.5 px-3 align-top text-xs text-slate-700 border-r border-slate-100">
                            {isl.descricao || <span className="text-slate-300">—</span>}
                          </td>
                        </>
                      );
                    })()}

                    {activeTab === 'positions' && (() => {
                      const pos = item as CatalogPosition;
                      const pitList = normalizePositionPits(pos.pits, pos.pit);
                      const inactiveCount = pitList.filter((p) => !p.ativo).length;
                      return (
                        <>
                          <td className="py-2.5 px-3 align-top text-xs font-semibold text-slate-900 border-r border-slate-100 whitespace-nowrap">
                            {pos.patio}
                          </td>
                          <td
                            className={`py-2.5 px-3 align-top font-mono-report text-xs font-bold tabular-nums border-r border-slate-100 whitespace-nowrap ${
                              pos.ativo
                                ? 'text-emerald-950'
                                : 'text-slate-400 line-through'
                            }`}
                          >
                            {pos.codigo}
                          </td>
                          <td className="py-2.5 px-3 align-top text-xs border-r border-slate-100">
                            {pitList.length > 0 ? (
                              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 leading-snug">
                                {pitList.map((pitItem, pitIdx) => {
                                  const tip = pitItem.ativo
                                    ? pitItem.observacoes
                                      ? `${pitItem.codigo} — Ativo · ${pitItem.observacoes}`
                                      : `${pitItem.codigo} — Ativo`
                                    : pitItem.observacoes
                                      ? `${pitItem.codigo} — Interditado · ${pitItem.observacoes}`
                                      : `${pitItem.codigo} — Interditado`;
                                  return (
                                    <React.Fragment key={pitItem.codigo}>
                                      {pitIdx > 0 && (
                                        <span className="text-slate-300 select-none">·</span>
                                      )}
                                      <span
                                        title={tip}
                                        className={`font-mono-report tabular-nums font-semibold ${
                                          pitItem.ativo
                                            ? 'text-slate-800'
                                            : 'text-amber-800 line-through decoration-amber-700/80'
                                        }`}
                                      >
                                        {pitItem.codigo}
                                      </span>
                                    </React.Fragment>
                                  );
                                })}
                                {inactiveCount > 0 && (
                                  <span className="font-sans text-[11px] font-semibold text-amber-800 ml-1 whitespace-nowrap">
                                    ({inactiveCount}{' '}
                                    {inactiveCount === 1 ? 'interditado' : 'interditados'})
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-300 font-normal">—</span>
                            )}
                          </td>
                        </>
                      );
                    })()}

                    {/* Status limpo em texto (zero pills) */}
                    <td
                      className={`${cellPadY} px-3 ${cellAlign} text-xs font-semibold border-r border-slate-100 whitespace-nowrap`}
                    >
                      {item.ativo ? (
                        <span className="text-emerald-800">Ativo</span>
                      ) : (
                        <span className="text-slate-400">Inativo</span>
                      )}
                    </td>

                    {activeTab === 'positions' && (() => {
                      const pos = item as CatalogPosition;
                      const pitNotes = normalizePositionPits(pos.pits, pos.pit).filter(
                        (p) => p.observacoes.trim() !== ''
                      );
                      const hasAnyObs = Boolean(pos.observacoes) || pitNotes.length > 0;
                      return (
                        <td className="py-2.5 px-3 align-top text-xs text-slate-700 border-r border-slate-100">
                          {hasAnyObs ? (
                            <div className="space-y-0.5 leading-snug">
                              {pos.observacoes && (
                                <div
                                  className={
                                    normalizeSearch(pos.observacoes) === 'remota'
                                      ? 'font-semibold text-amber-800'
                                      : 'text-slate-700'
                                  }
                                >
                                  {pos.observacoes}
                                </div>
                              )}
                              {pitNotes.map((p) => (
                                <div
                                  key={p.codigo}
                                  className={`text-[11px] ${
                                    p.ativo ? 'text-slate-500' : 'text-amber-800 font-medium'
                                  }`}
                                >
                                  <span className="font-mono-report font-semibold">
                                    {p.codigo}:
                                  </span>{' '}
                                  {p.observacoes}
                                </div>
                              ))}
                            </div>
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>
                      );
                    })()}

                    {canModifyCatalog && (
                      <td
                        onClick={(e) => e.stopPropagation()}
                        className="p-0 h-px align-top whitespace-nowrap cursor-default border-l border-slate-200"
                      >
                        <div className="flex items-stretch h-full w-full divide-x divide-white/25">
                          {!rowEditable ? (
                            <span
                              title="Apenas Administradores podem alterar este perfil"
                              className="flex-1 min-w-[36px] px-2 inline-flex items-center justify-center bg-slate-100 text-slate-400"
                            >
                              <Lock className="w-3.5 h-3.5" />
                            </span>
                          ) : isConfirming ? (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleDelete(item.id)}
                                title="Confirmar exclusão"
                                className="flex-1 px-2 inline-flex items-center justify-center gap-1 text-[11px] font-semibold text-white bg-red-600 hover:bg-red-700 transition-colors cursor-pointer disabled:opacity-50"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Excluir</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                title="Cancelar exclusão"
                                className="flex-1 px-2 inline-flex items-center justify-center text-[11px] font-semibold text-slate-700 bg-slate-200 hover:bg-slate-300 transition-colors cursor-pointer"
                              >
                                Cancelar
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => {
                                  setEditingItem(item);
                                  setItemModalOpen(true);
                                }}
                                aria-label="Editar"
                                title="Editar"
                                className="flex-1 min-w-[36px] px-2 inline-flex items-center justify-center bg-yellow-400 hover:bg-yellow-500 text-slate-900 transition-colors cursor-pointer disabled:opacity-50"
                              >
                                <Edit2 className="w-4 h-4" />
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
                                aria-label={item.ativo ? 'Inativar' : 'Reativar'}
                                title={
                                  activeTab === 'collaborators' &&
                                  item.id === currentUser.id &&
                                  item.ativo
                                    ? 'Você não pode inativar seu próprio usuário'
                                    : item.ativo
                                      ? 'Inativar'
                                      : 'Reativar'
                                }
                                className={`flex-1 min-w-[36px] px-2 inline-flex items-center justify-center text-white transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                                  item.ativo
                                    ? 'bg-slate-600 hover:bg-slate-700'
                                    : 'bg-emerald-600 hover:bg-emerald-700'
                                }`}
                              >
                                <Power className="w-4 h-4" />
                              </button>
                              {rowDeletable && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => setConfirmDeleteId(item.id)}
                                  aria-label="Excluir"
                                  title="Excluir"
                                  className="flex-1 min-w-[36px] px-2 inline-flex items-center justify-center bg-red-600 hover:bg-red-700 text-white transition-colors cursor-pointer disabled:opacity-50"
                                >
                                  <Trash2 className="w-4 h-4" />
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
