import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MessageCircle,
  Check,
  Save,
  History,
  Printer,
  BrushCleaning,
  ShieldAlert,
  Truck,
  FileText,
  Clock,
  CloudCheck,
  AlertCircle,
  Loader2,
  FilePlus2,
  Pencil,
  X,
  Download,
  Share2,
  Mail,
  ChevronDown,
  ChevronUp,
  ChevronsUpDown,
  Eye,
  Users,
  Calendar,
  ClipboardCheck,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Minimize2,
  SlidersHorizontal,
  KeyRound,
  LogOut,
  ArrowLeft,
  Home,
  Menu,
  Paperclip,
} from 'lucide-react';
import {
  AuthStatusResponse,
  AuthUser,
  CatalogBundle,
  ReportAttachment,
  ReportSnapshotPayload,
  ShiftReportDBRow,
  ShiftReportForm,
  ShiftReportRevisionRow,
} from './types/report';
import {
  SHIFT_OPTIONS,
  detectCurrentShift,
  getTodayISO,
  formatDateBR,
  parseShiftPeriod,
  composeShiftPeriod,
} from './utils/formatReport';
import {
  computeReportFieldChanges,
  dbRowToShiftReportForm,
  extractSnapshotFromDBRow,
} from './utils/reportMapper';
import { FleetListManager } from './components/FleetListManager';
import { CollapsibleSection } from './components/CollapsibleSection';
import { AbsenceListManager } from './components/AbsenceListManager';
import { WorkPermitListManager } from './components/WorkPermitListManager';
import { JetLeakListManager } from './components/JetLeakListManager';
import { ReportsRegistryView } from './components/ReportsRegistryView';
import { ActionReasonModal } from './components/ActionReasonModal';
import { PrintSheet } from './components/PrintSheet';
import { ReportSheetBody } from './components/ReportSheetBody';
import { PinLoginGate } from './components/PinLoginGate';
import { CatalogManagerView } from './components/CatalogManagerView';
import { HomeLauncherView } from './components/HomeLauncherView';
import { AppBackground } from './components/AppBackground';
import { ChangePinModal } from './components/ChangePinModal';
import { PersonAvatar } from './components/PersonAvatar';
import { SmartCombobox, type SmartComboboxOption } from './components/SmartCombobox';
import {
  AttachmentLightbox,
  ReportAttachmentsManager,
} from './components/ReportAttachmentsManager';
import {
  downloadReportPdf,
  printReportPdf,
  shareReportPdfByEmail,
  shareReportPdfToWhatsApp,
  warmReportPdfAssets,
} from './utils/generateReportPdf';

import { DEFAULT_POSITIONS } from './data/defaultPositions';

const GUEST_TOKEN = '__guest__';

const EMPTY_CATALOG: CatalogBundle = {
  collaborators: [],
  fleets: [],
  islands: [],
  positions: DEFAULT_POSITIONS,
};

const INITIAL_FORM = (defaultEditor = ''): ShiftReportForm => {
  const defaultPeriodo = detectCurrentShift();
  const parsed = parseShiftPeriod(defaultPeriodo);
  return {
    periodo: defaultPeriodo,
    turno: parsed.turno,
    horarioTurno: parsed.horarioTurno,
    supervisao: '',
    editorLt: '',
    editor: defaultEditor,
    dataTurno: getTodayISO(),
    ausencia: 'nao',
    ausencias: [],
    tevePts: 'nao',
    ptsLista: [],
    vazamentoJet: 'nao',
    vazamentosLista: [],
    frotasForaServico: [],
    frotasHibernacao: [],
    frotasLiberadas: [],
    observacoesExtra: '',
    anexos: [],
  };
};

type ViewMode = 'home' | 'report' | 'records' | 'manage';

interface NavHistoryState {
  __lodNav: true;
  id: number;
  stack: ViewMode[];
}

const VIEW_LABELS: Record<ViewMode, string> = {
  home: 'Início',
  report: 'Relatório de Turno',
  records: 'Registros',
  manage: 'Cadastros e Acessos',
};

const isValidViewMode = (value: unknown): value is ViewMode =>
  value === 'home' || value === 'report' || value === 'records' || value === 'manage';

const extractValidStack = (state: unknown): ViewMode[] | null => {
  if (!state || typeof state !== 'object') return null;
  const candidate = state as Partial<NavHistoryState>;
  if (!candidate.__lodNav || !Array.isArray(candidate.stack) || candidate.stack.length === 0) {
    return null;
  }
  if (!candidate.stack.every(isValidViewMode)) return null;
  return candidate.stack;
};

interface FeedbackBanner {
  type: 'success' | 'error';
  message: string;
}

export function App() {
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [loadingAuthStatus, setLoadingAuthStatus] = useState(true);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [catalog, setCatalog] = useState<CatalogBundle>(EMPTY_CATALOG);
  const [viewStack, setViewStack] = useState<ViewMode[]>(['home']);
  const viewStackRef = useRef<ViewMode[]>(['home']);
  const navIdSeqRef = useRef(1);
  const currentNavIdRef = useRef(1);
  const navIdStackRef = useRef<number[]>([1]);
  const viewMode: ViewMode = viewStack[viewStack.length - 1] ?? 'home';
  const previousView: ViewMode | null =
    viewStack.length > 1 ? viewStack[viewStack.length - 2] : null;
  const backButtonTitle = previousView
    ? `Voltar para ${VIEW_LABELS[previousView]}`
    : 'Voltar à tela anterior';
  const [manageStats, setManageStats] = useState({
    activeCount: 0,
    totalCount: 0,
    tabLabel: 'Colaboradores',
  });
  const [recordsStats, setRecordsStats] = useState({
    showingCount: 0,
    totalCount: 0,
    scopeLabel: 'Todos os Relatórios',
  });
  const [recordsSubheaderSlot, setRecordsSubheaderSlot] =
    useState<HTMLDivElement | null>(null);
  const [manageSubheaderSlot, setManageSubheaderSlot] =
    useState<HTMLDivElement | null>(null);
  const [optionsMenuOpen, setOptionsMenuOpen] = useState(false);
  const optionsMenuRef = useRef<HTMLDivElement | null>(null);
  const [isChangePinOpen, setIsChangePinOpen] = useState(false);

  // Armazenamento em memória para o Modo Convidado (paridade total de versionamento/auditoria)
  const [guestReports, setGuestReports] = useState<ShiftReportDBRow[]>([]);
  const [guestRevisionsMap, setGuestRevisionsMap] = useState<
    Record<string, ShiftReportRevisionRow[]>
  >({});
  const guestSeqRef = useRef(1);

  const [form, setForm] = useState<ShiftReportForm>(() => INITIAL_FORM());
  const [copied, setCopied] = useState(false);
  const [pdfAction, setPdfAction] = useState<'save' | 'print' | 'whatsapp' | 'email' | null>(null);
  const [pdfSavedDone, setPdfSavedDone] = useState(false);
  const [shareMenuOpen, setShareMenuOpen] = useState(false);
  const shareMenuRef = useRef<HTMLDivElement | null>(null);
  const [saving, setSaving] = useState(false);
  const [loadingPreviousDay, setLoadingPreviousDay] = useState(false);
  const [editReasonModalOpen, setEditReasonModalOpen] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackBanner | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [printModal, setPrintModal] = useState<{
    open: boolean;
    savedOk: boolean;
    numeroRegistro?: number;
  }>({ open: false, savedOk: false });
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [isPreviewFullscreen, setIsPreviewFullscreen] = useState(false);
  const [previewAttachment, setPreviewAttachment] = useState<ReportAttachment | null>(null);

  const fetchAuthStatus = useCallback(async () => {
    setLoadingAuthStatus(true);
    try {
      const response = await fetch('/api/auth/status');
      const data = (await response.json().catch(() => null)) as AuthStatusResponse | null;
      if (data && typeof data.configured === 'boolean') {
        setAuthStatus(data);
      } else {
        setAuthStatus({
          configured: false,
          schemaReady: false,
          needsBootstrap: false,
          members: [],
          error: 'Resposta inesperada do servidor ao verificar o acesso.',
        });
      }
    } catch {
      setAuthStatus({
        configured: false,
        schemaReady: false,
        needsBootstrap: false,
        members: [],
        error: 'Não foi possível conectar ao servidor.',
      });
    } finally {
      setLoadingAuthStatus(false);
    }
  }, []);

  const resetNavigation = useCallback((target: ViewMode = 'home') => {
    const nextStack: ViewMode[] = [target];
    const nextId = ++navIdSeqRef.current;
    viewStackRef.current = nextStack;
    currentNavIdRef.current = nextId;
    navIdStackRef.current = [nextId];
    setViewStack(nextStack);
    try {
      window.history.replaceState(
        { __lodNav: true, id: nextId, stack: nextStack } satisfies NavHistoryState,
        ''
      );
    } catch {
      // Ignora restrições de History API em ambientes isolados
    }
  }, []);

  const navigateTo = useCallback((nextView: ViewMode, options?: { reset?: boolean }) => {
    const currentStack = viewStackRef.current;
    const currentView = currentStack[currentStack.length - 1] ?? 'home';
    if (!options?.reset && currentView === nextView) return;

    const shouldReset = Boolean(options?.reset) || nextView === 'home';
    const nextStack: ViewMode[] = shouldReset
      ? [nextView]
      : [...currentStack, nextView].slice(-20);
    const nextId = ++navIdSeqRef.current;

    viewStackRef.current = nextStack;
    currentNavIdRef.current = nextId;
    navIdStackRef.current = shouldReset
      ? [nextId]
      : [...navIdStackRef.current, nextId].slice(-20);
    setViewStack(nextStack);

    try {
      window.history.pushState(
        { __lodNav: true, id: nextId, stack: nextStack } satisfies NavHistoryState,
        ''
      );
    } catch {
      // Ignora restrições de History API em ambientes isolados
    }
  }, []);

  const handleGoBack = useCallback(() => {
    setIsPreviewOpen(false);
    setOptionsMenuOpen(false);
    setShareMenuOpen(false);
    setConfirmReset(false);

    const currentStack = viewStackRef.current;
    if (currentStack.length <= 1) {
      if (currentStack[0] !== 'home') {
        navigateTo('home', { reset: true });
      }
      return;
    }

    const nextStack = currentStack.slice(0, -1);
    viewStackRef.current = nextStack;
    setViewStack(nextStack);

    if (navIdStackRef.current.length > 1) {
      navIdStackRef.current = navIdStackRef.current.slice(0, -1);
      currentNavIdRef.current = navIdStackRef.current[navIdStackRef.current.length - 1];
      try {
        window.history.back();
      } catch {
        // Fallback silencioso já aplicado ao estado React
      }
    } else {
      const nextId = ++navIdSeqRef.current;
      currentNavIdRef.current = nextId;
      navIdStackRef.current = [nextId];
      try {
        window.history.replaceState(
          { __lodNav: true, id: nextId, stack: nextStack } satisfies NavHistoryState,
          ''
        );
      } catch {
        // Ignora restrições de History API em ambientes isolados
      }
    }
  }, [navigateTo]);

  useEffect(() => {
    if (!authToken || !authUser) return;
    const handlePopState = (event: PopStateEvent) => {
      const state = event.state as Partial<NavHistoryState> | null;
      if (state?.__lodNav && typeof state.id === 'number' && state.id === currentNavIdRef.current) {
        return;
      }

      const restoredStack = extractValidStack(state);
      if (restoredStack) {
        const restoredId = typeof state?.id === 'number' ? state.id : ++navIdSeqRef.current;
        currentNavIdRef.current = restoredId;
        const existingIdx = navIdStackRef.current.lastIndexOf(restoredId);
        navIdStackRef.current =
          existingIdx >= 0 ? navIdStackRef.current.slice(0, existingIdx + 1) : [restoredId];
        viewStackRef.current = restoredStack;
        setIsPreviewOpen(false);
        setOptionsMenuOpen(false);
        setShareMenuOpen(false);
        setConfirmReset(false);
        setViewStack(restoredStack);
      } else if (viewStackRef.current.length > 1) {
        const fallbackStack = viewStackRef.current.slice(0, -1);
        viewStackRef.current = fallbackStack;
        setIsPreviewOpen(false);
        setOptionsMenuOpen(false);
        setShareMenuOpen(false);
        setConfirmReset(false);
        setViewStack(fallbackStack);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [authToken, authUser]);

  const fetchCatalogBundle = useCallback(async (token: string) => {
    try {
      const response = await fetch('/api/catalog', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.status === 401) {
        setAuthToken(null);
        setAuthUser(null);
        resetNavigation('home');
        void fetchAuthStatus();
        return;
      }
      const data = (await response.json().catch(() => ({}))) as {
        catalog?: CatalogBundle;
      };
      if (response.ok && data.catalog) {
        setCatalog(data.catalog);
      }
    } catch {
      // Mantém cache atual silenciosamente se houver oscilação de rede
    }
  }, [fetchAuthStatus, resetNavigation]);

  useEffect(() => {
    void fetchAuthStatus();
  }, [fetchAuthStatus]);

  useEffect(() => {
    if (!optionsMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        optionsMenuRef.current &&
        !optionsMenuRef.current.contains(event.target as Node)
      ) {
        setOptionsMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOptionsMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [optionsMenuOpen]);

  const isGuest = authToken === GUEST_TOKEN;

  const handleAuthenticated = (token: string, user: AuthUser) => {
    setAuthToken(token);
    setAuthUser(user);
    resetNavigation('home');
    setForm((prev) => ({
      ...prev,
      editor: prev.editor?.trim() ? prev.editor : user.nome,
    }));
    void fetchCatalogBundle(token);
  };

  const handleEnterGuest = () => {
    setAuthToken(GUEST_TOKEN);
    setAuthUser({
      id: 'guest',
      nome: 'Convidado',
      funcao: 'Supervisor',
      role: 'admin',
      avatarUrl: null,
    });
    resetNavigation('home');
    setForm((prev) => ({
      ...prev,
      editor: prev.editor?.trim() ? prev.editor : 'Convidado',
    }));
    showFeedback(
      'success',
      'Modo Convidado ativo — cadastros e alterações ficam locais até você executar o SQL no Supabase.'
    );
  };

  const handleOpenNewReportFromHome = () => {
    setIsPreviewOpen(false);
    setConfirmReset(false);
    setFeedback(null);
    setForm((prev) =>
      prev.id
        ? INITIAL_FORM(authUser?.nome ?? '')
        : {
            ...prev,
            editor: prev.editor?.trim() ? prev.editor : authUser?.nome ?? '',
          }
    );
    navigateTo('report');
  };

  const handleLogout = async () => {
    const tokenToRevoke = authToken && authToken !== GUEST_TOKEN ? authToken : null;
    setOptionsMenuOpen(false);
    setAuthToken(null);
    setAuthUser(null);
    resetNavigation('home');
    setIsPreviewOpen(false);
    setEditReasonModalOpen(false);
    setIsChangePinOpen(false);
    setCatalog(EMPTY_CATALOG);
    setGuestReports([]);
    setGuestRevisionsMap({});
    setForm(INITIAL_FORM());
    if (tokenToRevoke) {
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${tokenToRevoke}` },
        });
      } catch {
        // Ignora falha de rede ao encerrar sessão local
      }
    }
    void fetchAuthStatus();
  };

  const activeCollaborators = useMemo(
    () => catalog.collaborators.filter((c) => c.ativo),
    [catalog.collaborators]
  );

  const normalizeFuncao = (val: string) =>
    val
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();

  const toPersonOption = useCallback(
    (c: CatalogBundle['collaborators'][number]): SmartComboboxOption => ({
      id: c.id,
      value: c.nome,
      label: c.nome,
      subtitle: c.funcao || (c.iso ? `ISO ${c.iso}` : 'Colaborador'),
      searchTokens: `${c.nomeCompleto || ''} ${c.iso || ''} ${c.funcao || ''}`.trim(),
      avatarUrl: c.avatarUrl,
      showAvatar: true,
    }),
    []
  );

  const supervisorOptions = useMemo<SmartComboboxOption[]>(() => {
    const byFuncao = activeCollaborators.filter((c) =>
      normalizeFuncao(c.funcao).includes('supervisor')
    );
    const source =
      byFuncao.length > 0
        ? byFuncao
        : activeCollaborators.filter((c) => c.accessProfile === 'admin');
    return source.map(toPersonOption);
  }, [activeCollaborators, toPersonOption]);

  const ltOptions = useMemo<SmartComboboxOption[]>(() => {
    const byFuncao = activeCollaborators.filter((c) =>
      /\blt\b|lider/.test(normalizeFuncao(c.funcao))
    );
    const source =
      byFuncao.length > 0
        ? byFuncao
        : activeCollaborators.filter((c) => c.accessProfile === 'editor');
    return source.map(toPersonOption);
  }, [activeCollaborators, toPersonOption]);

  const editorOptions = useMemo<SmartComboboxOption[]>(() => {
    const seen = new Set<string>();
    const combined: SmartComboboxOption[] = [];
    const prioritized = [
      ...supervisorOptions,
      ...ltOptions,
      ...activeCollaborators
        .filter((c) => c.accessProfile !== 'none')
        .map(toPersonOption),
    ];
    for (const opt of prioritized) {
      const key = opt.label.trim().toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        combined.push(opt);
      }
    }
    return combined;
  }, [supervisorOptions, ltOptions, activeCollaborators, toPersonOption]);

  const collaboratorOptions = useMemo<SmartComboboxOption[]>(
    () => activeCollaborators.map(toPersonOption),
    [activeCollaborators, toPersonOption]
  );

  const allPeopleOptions = useMemo<SmartComboboxOption[]>(() => {
    const seen = new Set<string>();
    const combined: SmartComboboxOption[] = [];
    for (const opt of [...supervisorOptions, ...ltOptions, ...collaboratorOptions]) {
      const key = opt.label.trim().toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        combined.push(opt);
      }
    }
    return combined;
  }, [supervisorOptions, ltOptions, collaboratorOptions]);

  const peopleWithCollaboratorsFirst = useMemo<SmartComboboxOption[]>(() => {
    const seen = new Set<string>();
    const combined: SmartComboboxOption[] = [];
    const nonLeaders = activeCollaborators
      .filter((c) => {
        const f = normalizeFuncao(c.funcao);
        return !f.includes('supervisor') && !/\blt\b|lider/.test(f);
      })
      .map(toPersonOption);
    for (const opt of [...nonLeaders, ...ltOptions, ...supervisorOptions, ...collaboratorOptions]) {
      const key = opt.label.trim().toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        combined.push(opt);
      }
    }
    return combined;
  }, [activeCollaborators, ltOptions, supervisorOptions, collaboratorOptions, toPersonOption]);

  const fleetOptions = useMemo<SmartComboboxOption[]>(
    () =>
      catalog.fleets
        .filter((f) => f.ativo)
        .map((f) => ({
          id: f.id,
          value: f.codigo,
          label: f.codigo,
          subtitle: f.categoria || undefined,
          searchTokens: `${f.prefixo} ${f.numero}`,
        })),
    [catalog.fleets]
  );

  const islandOptions = useMemo<SmartComboboxOption[]>(
    () =>
      catalog.islands
        .filter((isl) => isl.ativo)
        .map((isl) => ({
          id: isl.id,
          value: isl.numero,
          label: isl.numero,
          subtitle: isl.descricao || undefined,
        })),
    [catalog.islands]
  );

  const positionOptions = useMemo<SmartComboboxOption[]>(
    () =>
      (catalog.positions ?? [])
        .filter((pos) => pos.ativo)
        .map((pos) => {
          const pitList = Array.isArray(pos.pits) ? pos.pits : [];
          const pitCodes = pitList.map((p) => p.codigo).filter(Boolean);
          const pitText = pitCodes.length > 0 ? pitCodes.join(', ') : pos.pit || '';
          const blockedCount = pitList.filter((p) => !p.ativo).length;
          return {
            id: pos.id,
            value: pos.codigo,
            label: pos.codigo,
            subtitle: [
              pos.patio,
              pitText ? `PIT ${pitText}` : null,
              blockedCount > 0 ? `${blockedCount} interditado(s)` : null,
              pos.observacoes || null,
            ]
              .filter(Boolean)
              .join(' · '),
            searchTokens: `${pos.patio} ${pitText} ${pos.observacoes || ''}`.trim(),
          };
        }),
    [catalog.positions]
  );
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const previewSheetRef = useRef<HTMLDivElement | null>(null);
  const [fitWidthScale, setFitWidthScale] = useState(0.7);
  const [manualZoom, setManualZoom] = useState<number | null>(0.7);
  const [previewSheetHeight, setPreviewSheetHeight] = useState(1123);
  const previewScale = manualZoom ?? fitWidthScale;
  const [showValidationErrors, setShowValidationErrors] = useState(false);
  const ALL_SECTIONS_OPEN = {
    turno: true,
    efetivo: true,
    pts: true,
    seguranca: true,
    frotas: true,
    ocorrencias: true,
    anexos: true,
  };
  const [openSections, setOpenSections] = useState(ALL_SECTIONS_OPEN);

  type SectionKey = keyof typeof openSections;
  const SECTION_KEYS: SectionKey[] = [
    'turno',
    'efetivo',
    'pts',
    'seguranca',
    'frotas',
    'ocorrencias',
    'anexos',
  ];
  const openCount = SECTION_KEYS.filter((k) => openSections[k]).length;
  const allSectionsOpen = openCount === SECTION_KEYS.length;

  const validationErrors = {
    turno: !(form.turno || '').trim(),
    supervisao: !(form.supervisao || '').trim(),
    editorLt: !(form.editorLt || '').trim(),
    editor: !(form.editor || '').trim(),
    ocorrencias: !(form.observacoesExtra || '').trim(),
  };

  const section1HasError =
    showValidationErrors &&
    (validationErrors.turno ||
      validationErrors.supervisao ||
      validationErrors.editorLt ||
      validationErrors.editor);
  const section6HasError = showValidationErrors && validationErrors.ocorrencias;

  const toggleSection = (key: SectionKey) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const setAllSections = (open: boolean) => {
    setOpenSections({
      turno: open,
      efetivo: open,
      pts: open,
      seguranca: open,
      frotas: open,
      ocorrencias: open,
      anexos: open,
    });
  };

  useEffect(() => {
    if (!isPreviewOpen && !printModal.open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (previewAttachment) return;
        if (printModal.open) {
          setPrintModal((prev) => ({ ...prev, open: false }));
          return;
        }
        if (isPreviewFullscreen) {
          setIsPreviewFullscreen(false);
          setManualZoom(0.7);
          return;
        }
        setIsPreviewOpen(false);
        setShareMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isPreviewOpen, isPreviewFullscreen, printModal.open, previewAttachment]);

  const isEditingExisting = Boolean(form.id);

  useEffect(() => {
    const A4_WIDTH_PX = 794;
    const A4_HEIGHT_PX = 1123;
    const container = previewContainerRef.current;
    if (!container) return;

    const updateLayout = () => {
      const style = window.getComputedStyle(container);
      const padX =
        parseFloat(style.paddingLeft || '0') + parseFloat(style.paddingRight || '0');
      const padY =
        parseFloat(style.paddingTop || '0') + parseFloat(style.paddingBottom || '0');
      const availW = Math.max(container.clientWidth - padX, 180);
      const availH = Math.max(container.clientHeight - padY, 240);

      const sheetEl = previewSheetRef.current;
      const measuredHeight = sheetEl
        ? Math.max(sheetEl.scrollHeight, A4_HEIGHT_PX)
        : A4_HEIGHT_PX;

      const nextScale = Math.min(availW / A4_WIDTH_PX, availH / A4_HEIGHT_PX, 1);

      setPreviewSheetHeight(measuredHeight);
      setFitWidthScale(nextScale);
    };

    updateLayout();
    const observer = new ResizeObserver(updateLayout);
    observer.observe(container);
    if (previewSheetRef.current) {
      observer.observe(previewSheetRef.current);
    }
    return () => observer.disconnect();
  }, [isPreviewOpen, isPreviewFullscreen, form]);

  useEffect(() => {
    if (isPreviewOpen || printModal.open) {
      warmReportPdfAssets();
    }
  }, [isPreviewOpen, printModal.open]);

  const showFeedback = (type: 'success' | 'error', message: string) => {
    setFeedback({ type, message });
    setTimeout(() => {
      setFeedback((curr) => (curr?.message === message ? null : curr));
    }, 4500);
  };

  const validateRequiredFields = (): boolean => {
    const missing: string[] = [];
    if (validationErrors.turno) missing.push('Turno');
    if (validationErrors.supervisao) missing.push('Supervisão');
    if (validationErrors.editorLt) missing.push('Líder de Turno (LT)');
    if (validationErrors.editor) missing.push('Editor');
    if (validationErrors.ocorrencias) missing.push('Ocorrências');

    if (missing.length === 0) {
      return true;
    }

    setShowValidationErrors(true);
    setOpenSections((prev) => ({
      ...prev,
      turno:
        prev.turno ||
        validationErrors.turno ||
        validationErrors.supervisao ||
        validationErrors.editorLt ||
        validationErrors.editor,
      ocorrencias: prev.ocorrencias || validationErrors.ocorrencias,
    }));

    showFeedback(
      'error',
      `Preencha os campos obrigatórios: ${missing.join(', ')}.`
    );

    requestAnimationFrame(() => {
      const firstInvalid = document.querySelector<HTMLElement>(
        '[data-required-invalid="true"]'
      );
      if (firstInvalid) {
        firstInvalid.scrollIntoView({ behavior: 'smooth', block: 'center' });
        firstInvalid.focus?.();
      }
    });

    return false;
  };

  useEffect(() => {
    if (!shareMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        shareMenuRef.current &&
        !shareMenuRef.current.contains(event.target as Node)
      ) {
        setShareMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShareMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [shareMenuOpen]);

  const handleDownloadPdf = async () => {
    if (pdfAction) return;
    setShareMenuOpen(false);
    if (!validateRequiredFields()) return;
    setPdfAction('save');
    try {
      const { filename } = await downloadReportPdf(form);
      setPdfSavedDone(true);
      setTimeout(() => setPdfSavedDone(false), 3000);
      showFeedback('success', `PDF "${filename}" salvo no dispositivo com sucesso!`);
    } catch {
      showFeedback(
        'error',
        'Não foi possível gerar o PDF do relatório. Tente novamente.'
      );
    } finally {
      setPdfAction(null);
    }
  };

  const handlePrintImmediate = async () => {
    if (pdfAction) return;
    setShareMenuOpen(false);

    let nativePrintTriggered = false;
    const onBeforePrint = () => {
      nativePrintTriggered = true;
    };
    window.addEventListener('beforeprint', onBeforePrint, { once: true });
    try {
      window.print();
    } catch {
      // Blocked by iframe sandbox
    }
    window.removeEventListener('beforeprint', onBeforePrint);

    if (nativePrintTriggered) {
      return;
    }

    setPdfAction('print');
    try {
      await printReportPdf(form);
    } catch {
      showFeedback(
        'error',
        'Não foi possível abrir o documento para impressão. Tente novamente.'
      );
    } finally {
      setPdfAction(null);
    }
  };

  const handleShareWhatsApp = async () => {
    if (pdfAction) return;
    setShareMenuOpen(false);
    if (!validateRequiredFields()) return;
    setPdfAction('whatsapp');
    try {
      const result = await shareReportPdfToWhatsApp(form);
      if (result.method === 'cancelled') {
        return;
      }

      setCopied(true);
      setTimeout(() => setCopied(false), 3500);

      if (result.method === 'web-share') {
        showFeedback(
          'success',
          `PDF "${result.filename}" gerado e compartilhado no WhatsApp!`
        );
      } else {
        showFeedback(
          'success',
          `PDF "${result.filename}" salvo e WhatsApp aberto — basta anexar o arquivo baixado.`
        );
      }
    } catch {
      showFeedback(
        'error',
        'Não foi possível preparar o PDF para o WhatsApp. Tente novamente.'
      );
    } finally {
      setPdfAction(null);
    }
  };

  const handleShareEmail = async () => {
    if (pdfAction) return;
    setShareMenuOpen(false);
    if (!validateRequiredFields()) return;
    setPdfAction('email');
    try {
      const result = await shareReportPdfByEmail(form);
      if (result.method === 'cancelled') {
        return;
      }

      setCopied(true);
      setTimeout(() => setCopied(false), 3500);

      if (result.method === 'web-share') {
        showFeedback(
          'success',
          `PDF "${result.filename}" gerado e compartilhado por e-mail!`
        );
      } else {
        showFeedback(
          'success',
          `PDF "${result.filename}" salvo e e-mail aberto — basta anexar o arquivo baixado.`
        );
      }
    } catch {
      showFeedback(
        'error',
        'Não foi possível preparar o PDF para envio por e-mail. Tente novamente.'
      );
    } finally {
      setPdfAction(null);
    }
  };

  const handleOpenRecords = () => {
    setIsPreviewOpen(false);
    navigateTo('records');
  };

  const handleGuestDeleteReport = (reportId: string, reason: string) => {
    if (!authUser) return;
    const nowIso = new Date().toISOString();
    const target = guestReports.find((r) => r.id === reportId);
    if (!target || target.deleted_at) return;

    const updated: ShiftReportDBRow = {
      ...target,
      deleted_at: nowIso,
      deleted_by_member_id: authUser.id,
      deleted_by_name: authUser.nome,
      delete_reason: reason,
    };

    const revision: ShiftReportRevisionRow = {
      id: crypto.randomUUID(),
      report_id: reportId,
      version_number: target.version_count ?? 1,
      action: 'deleted',
      actor_member_id: authUser.id,
      actor_name: authUser.nome,
      actor_role: authUser.role,
      reason,
      changed_fields: [],
      snapshot: extractSnapshotFromDBRow(target),
      created_at: nowIso,
    };

    setGuestReports((prev) => prev.map((r) => (r.id === reportId ? updated : r)));
    setGuestRevisionsMap((prev) => ({
      ...prev,
      [reportId]: [revision, ...(prev[reportId] ?? [])],
    }));
  };

  const handleGuestRestoreReport = (reportId: string, reason: string) => {
    if (!authUser) return;
    const nowIso = new Date().toISOString();
    const target = guestReports.find((r) => r.id === reportId);
    if (!target || !target.deleted_at) return;

    const updated: ShiftReportDBRow = {
      ...target,
      deleted_at: null,
      deleted_by_member_id: null,
      deleted_by_name: '',
      delete_reason: '',
    };

    const revision: ShiftReportRevisionRow = {
      id: crypto.randomUUID(),
      report_id: reportId,
      version_number: target.version_count ?? 1,
      action: 'restored',
      actor_member_id: authUser.id,
      actor_name: authUser.nome,
      actor_role: authUser.role,
      reason,
      changed_fields: [],
      snapshot: extractSnapshotFromDBRow(target),
      created_at: nowIso,
    };

    setGuestReports((prev) => prev.map((r) => (r.id === reportId ? updated : r)));
    setGuestRevisionsMap((prev) => ({
      ...prev,
      [reportId]: [revision, ...(prev[reportId] ?? [])],
    }));
  };

  const handleSaveReport = async (forceCreateNew = false, editReason?: string) => {
    if (!validateRequiredFields()) return;
    setFeedback(null);
    setShowValidationErrors(false);

    const shouldUpdate = Boolean(form.id) && !forceCreateNew;

    // Reedição sempre exige justificativa obrigatória antes de enviar
    if (shouldUpdate && (!editReason || editReason.trim().length < 5)) {
      setEditReasonModalOpen(true);
      return;
    }

    if (isGuest && authUser) {
      const nowIso = new Date().toISOString();
      const nextSnapshot: ReportSnapshotPayload = {
        periodo: form.periodo,
        data_turno: form.dataTurno,
        supervisao: form.supervisao.trim(),
        editor_lt: form.editorLt.trim(),
        editor: form.editor.trim(),
        ausencia: form.ausencias.length > 0 ? 'sim' : form.ausencia,
        ausencias: form.ausencias,
        teve_pts: form.ptsLista.length > 0 ? 'sim' : form.tevePts,
        pts_lista: form.ptsLista,
        vazamento_jet: form.vazamentosLista.length > 0 ? 'sim' : form.vazamentoJet,
        vazamentos_lista: form.vazamentosLista,
        frotas_fora_servico: form.frotasForaServico,
        frotas_hibernacao: form.frotasHibernacao,
        frotas_liberadas: form.frotasLiberadas,
        observacoes_extra: form.observacoesExtra.trim(),
        anexos: form.anexos,
      };

      if (shouldUpdate && form.id && editReason) {
        const existing = guestReports.find((r) => r.id === form.id);
        if (!existing) {
          showFeedback('error', 'Registro local não encontrado para reedição.');
          setEditReasonModalOpen(false);
          return;
        }
        const prevSnapshot = extractSnapshotFromDBRow(existing);
        const changedFields = computeReportFieldChanges(prevSnapshot, nextSnapshot);
        const nextVersion = (existing.version_count ?? 1) + 1;

        const updatedRow: ShiftReportDBRow = {
          ...existing,
          ...nextSnapshot,
          updated_at: nowIso,
          version_count: nextVersion,
          last_edited_at: nowIso,
          last_edited_by_member_id: authUser.id,
          last_edited_by_name: authUser.nome,
          last_edit_reason: editReason.trim(),
        };

        const revRow: ShiftReportRevisionRow = {
          id: crypto.randomUUID(),
          report_id: existing.id,
          version_number: nextVersion,
          action: 'edited',
          actor_member_id: authUser.id,
          actor_name: authUser.nome,
          actor_role: authUser.role,
          reason: editReason.trim(),
          changed_fields: changedFields,
          snapshot: nextSnapshot,
          created_at: nowIso,
        };

        setGuestReports((prev) => prev.map((r) => (r.id === existing.id ? updatedRow : r)));
        setGuestRevisionsMap((prev) => ({
          ...prev,
          [existing.id]: [revRow, ...(prev[existing.id] ?? [])],
        }));
        setForm(dbRowToShiftReportForm(updatedRow));
        setEditReasonModalOpen(false);
        setPrintModal({
          open: true,
          savedOk: true,
          numeroRegistro: updatedRow.numero_registro,
        });
        showFeedback(
          'success',
          `Modo Convidado: Registro #${updatedRow.numero_registro} atualizado para Versão ${nextVersion} com log de auditoria.`
        );
        return;
      }

      const newId = crypto.randomUUID();
      const newNum = guestSeqRef.current++;
      const createdRow: ShiftReportDBRow = {
        id: newId,
        numero_registro: newNum,
        created_at: nowIso,
        updated_at: nowIso,
        created_by_member_id: authUser.id,
        created_by_name: authUser.nome,
        version_count: 1,
        last_edited_at: null,
        last_edited_by_member_id: null,
        last_edited_by_name: '',
        last_edit_reason: '',
        deleted_at: null,
        deleted_by_member_id: null,
        deleted_by_name: '',
        delete_reason: '',
        ...nextSnapshot,
      };
      const initialRev: ShiftReportRevisionRow = {
        id: crypto.randomUUID(),
        report_id: newId,
        version_number: 1,
        action: 'created',
        actor_member_id: authUser.id,
        actor_name: authUser.nome,
        actor_role: authUser.role,
        reason: 'Emissão original do relatório de turno.',
        changed_fields: [],
        snapshot: nextSnapshot,
        created_at: nowIso,
      };

      setGuestReports((prev) => [createdRow, ...prev]);
      setGuestRevisionsMap((prev) => ({ ...prev, [newId]: [initialRev] }));
      setForm((prev) => ({
        ...prev,
        id: undefined,
        numeroRegistro: undefined,
        versionCount: undefined,
        viewingVersion: undefined,
        lastEditedAt: null,
        lastEditedByName: '',
        lastEditReason: '',
      }));
      if (!forceCreateNew) {
        setPrintModal({
          open: true,
          savedOk: true,
          numeroRegistro: newNum,
        });
      }
      showFeedback(
        'success',
        `Modo Convidado: Registro #${newNum} (v1) gravado localmente — consulte em Opções → Registros.`
      );
      return;
    }

    setSaving(true);

    const endpoint = shouldUpdate
      ? `/api/reports/${encodeURIComponent(form.id!)}`
      : '/api/reports';
    const method = shouldUpdate ? 'PUT' : 'POST';

    const {
      id: _id,
      numeroRegistro: _num,
      versionCount: _vc,
      viewingVersion: _vv,
      createdAt: _ca,
      createdByName: _cbn,
      lastEditedAt: _lea,
      lastEditedByName: _lebn,
      lastEditReason: _ler,
      deletedAt: _da,
      deletedByName: _dbn,
      deleteReason: _dr,
      ...cleanPayload
    } = form;

    const requestPayload = shouldUpdate
      ? { ...cleanPayload, editReason: editReason?.trim() }
      : cleanPayload;

    let savedOk = false;
    let savedNumeroRegistro: number | undefined;

    try {
      const response = await fetch(endpoint, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify(requestPayload),
      });

      if (response.status === 401) {
        void handleLogout();
        return;
      }

      const contentType = response.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        showFeedback(
          'error',
          'A rota /api/reports não retornou JSON. Verifique o Worker e os secrets no servidor.'
        );
        return;
      }

      const result = (await response.json().catch(() => ({}))) as {
        report?: ShiftReportDBRow;
        error?: string;
      };

      if (!response.ok) {
        showFeedback(
          'error',
          `Falha ao salvar no banco de dados: ${result.error || response.statusText}`
        );
        return;
      }

      savedOk = true;
      const savedReport = result.report;
      const savedNum = savedReport?.numero_registro;
      savedNumeroRegistro = savedNum ?? form.numeroRegistro;
      const numLabel = savedNum ? ` #${savedNum}` : '';

      if (shouldUpdate) {
        setEditReasonModalOpen(false);
        if (savedReport) {
          setForm(dbRowToShiftReportForm(savedReport));
        }
        const newVer = savedReport?.version_count ?? (form.versionCount ?? 1) + 1;
        showFeedback(
          'success',
          `Registro${numLabel} reeditado (Versão ${newVer}) com log de auditoria preservado.`
        );
      } else {
        setForm((prev) => ({
          ...prev,
          id: undefined,
          numeroRegistro: undefined,
          versionCount: undefined,
          viewingVersion: undefined,
          lastEditedAt: null,
          lastEditedByName: '',
          lastEditReason: '',
        }));
        showFeedback(
          'success',
          `Novo registro${numLabel} (Versão 1) salvo no Supabase com snapshot original imutável.`
        );
      }
    } catch {
      showFeedback('error', 'Não foi possível conectar ao servidor para salvar o relatório.');
    } finally {
      setSaving(false);
      if (!forceCreateNew && (!shouldUpdate || savedOk)) {
        setPrintModal({
          open: true,
          savedOk,
          numeroRegistro: savedNumeroRegistro,
        });
      }
    }
  };

  const handleResetConfirm = () => {
    setForm(INITIAL_FORM(authUser?.nome || ''));
    setOpenSections({ ...ALL_SECTIONS_OPEN });
    setShowValidationErrors(false);
    setConfirmReset(false);
    showFeedback('success', 'Formulário limpo para um novo turno.');
  };

  const handleLoadFleetsOnly = (historical: ShiftReportForm) => {
    setForm((prev) => ({
      ...prev,
      id: undefined,
      numeroRegistro: undefined,
      versionCount: undefined,
      viewingVersion: undefined,
      lastEditedAt: null,
      lastEditedByName: '',
      lastEditReason: '',
      deletedAt: null,
      deletedByName: '',
      deleteReason: '',
      frotasForaServico: historical.frotasForaServico.map((f) => ({
        ...f,
        id: crypto.randomUUID(),
      })),
      frotasHibernacao: historical.frotasHibernacao.map((f) => ({
        ...f,
        id: crypto.randomUUID(),
      })),
      frotasLiberadas: historical.frotasLiberadas.map((f) => ({
        ...f,
        id: crypto.randomUUID(),
      })),
    }));
    setOpenSections((prev) => ({ ...prev, frotas: true }));
    navigateTo('report');
    showFeedback('success', 'Frotas importadas! Este formulário criará um novo registro ao salvar.');
  };

  const handleLoadAsNewBase = (
    historical: ShiftReportForm,
    customFeedbackMessage?: string
  ) => {
    navigateTo('report');
    const carriedAusencias = (historical.ausencias || []).map((item) => ({
      ...item,
      id: crypto.randomUUID(),
    }));
    const carriedPts = (historical.ptsLista || []).map((item) => ({
      ...item,
      id: crypto.randomUUID(),
    }));
    const carriedForaServico = (historical.frotasForaServico || []).map((f) => ({
      ...f,
      id: crypto.randomUUID(),
    }));
    const carriedHibernacao = (historical.frotasHibernacao || []).map((f) => ({
      ...f,
      id: crypto.randomUUID(),
    }));

    setForm({
      ...INITIAL_FORM(authUser?.nome || ''),
      ausencia: carriedAusencias.length > 0 ? 'sim' : 'nao',
      ausencias: carriedAusencias,
      tevePts: carriedPts.length > 0 ? 'sim' : 'nao',
      ptsLista: carriedPts,
      frotasForaServico: carriedForaServico,
      frotasHibernacao: carriedHibernacao,
      frotasLiberadas: [],
    });
    setOpenSections({ ...ALL_SECTIONS_OPEN });
    setShowValidationErrors(false);
    showFeedback(
      'success',
      customFeedbackMessage ||
        'Base carregada com frotas (fora de serviço e hibernação), ausências e PTs para um novo registro.'
    );
  };

  const handleUsePreviousDayData = async () => {
    if (loadingPreviousDay) return;

    const now = new Date();
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    const yesterdayISO = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;

    const applyRowAsBase = (row: ShiftReportDBRow) => {
      const regTag = row.numero_registro ? ` (#${row.numero_registro})` : '';
      const dateLabel = formatDateBR(row.data_turno);
      handleLoadAsNewBase(
        dbRowToShiftReportForm(row),
        `Dados de ${dateLabel}${regTag} carregados como base (frotas, ausências e PTs) para o novo registro.`
      );
    };

    if (isGuest) {
      const activeGuest = guestReports
        .filter((r) => !r.deleted_at)
        .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
      const exactYesterday = activeGuest.find((r) => r.data_turno === yesterdayISO);
      const priorDay = activeGuest.find((r) => r.data_turno <= yesterdayISO);
      const match = exactYesterday || priorDay || activeGuest[0];
      if (!match) {
        showFeedback(
          'error',
          'Nenhum registro anterior encontrado nesta sessão convidada para usar como base.'
        );
        return;
      }
      applyRowAsBase(match);
      return;
    }

    if (!authToken) return;

    setLoadingPreviousDay(true);
    try {
      const fetchLatest = async (params: URLSearchParams): Promise<ShiftReportDBRow | null> => {
        const response = await fetch(`/api/reports?${params.toString()}`, {
          headers: { Authorization: `Bearer ${authToken}` },
        });
        if (response.status === 401) {
          void handleLogout();
          return null;
        }
        if (!response.ok) {
          throw new Error('Falha ao consultar registros anteriores.');
        }
        const data = (await response.json().catch(() => ({}))) as {
          reports?: ShiftReportDBRow[];
        };
        return Array.isArray(data.reports) && data.reports.length > 0 ? data.reports[0] : null;
      };

      // 1) Busca o registro mais recente exatamente do dia anterior
      const exactParams = new URLSearchParams({
        scope: 'active',
        dateFrom: yesterdayISO,
        dateTo: yesterdayISO,
        limit: '1',
      });
      let match = await fetchLatest(exactParams);

      // 2) Se não houver turno salvo exatamente ontem, usa o dia anterior mais recente disponível
      if (!match) {
        const priorParams = new URLSearchParams({
          scope: 'active',
          dateTo: yesterdayISO,
          limit: '1',
        });
        match = await fetchLatest(priorParams);
      }

      if (!match) {
        showFeedback(
          'error',
          'Nenhum registro do dia anterior foi encontrado para usar como base.'
        );
        return;
      }

      applyRowAsBase(match);
    } catch {
      showFeedback(
        'error',
        'Não foi possível carregar os dados do dia anterior. Tente novamente.'
      );
    } finally {
      setLoadingPreviousDay(false);
    }
  };

  const handleLoadForEdit = (report: ShiftReportForm) => {
    navigateTo('report');
    setForm({ ...report, viewingVersion: undefined });
    setShowValidationErrors(false);
    setOpenSections({ ...ALL_SECTIONS_OPEN });
    showFeedback(
      'success',
      `Registro ${report.numeroRegistro ? `#${report.numeroRegistro} ` : ''}(v${report.versionCount ?? 1}) carregado para reedição auditada.`
    );
  };

  const handleExitEditMode = () => {
    setForm((prev) => ({
      ...prev,
      id: undefined,
      numeroRegistro: undefined,
      versionCount: undefined,
      viewingVersion: undefined,
      lastEditedAt: null,
      lastEditedByName: '',
      lastEditReason: '',
      deletedAt: null,
      deletedByName: '',
      deleteReason: '',
    }));
    showFeedback('success', 'Modo de novo registro ativado. Ao salvar será criado um novo item.');
  };

  if (!authToken || !authUser) {
    return (
      <>
        <AppBackground variant="video" />
        <PinLoginGate
          status={authStatus}
          loadingStatus={loadingAuthStatus}
          onRetryStatus={() => void fetchAuthStatus()}
          onAuthenticated={handleAuthenticated}
          onEnterGuest={handleEnterGuest}
        />
      </>
    );
  }

  return (
    <>
      <AppBackground variant={viewMode === 'home' ? 'video' : 'light'} />
      <div className="relative z-10 min-h-screen flex flex-col no-print">
        <div className="sticky top-0 z-30 shadow-sm">
          <header
            className={`text-white border-b transition-colors ${
              viewMode === 'home'
                ? 'bg-emerald-950/45 backdrop-blur-md backdrop-saturate-150 border-white/15'
                : 'bg-emerald-950 border-emerald-800'
            }`}
          >
            <div
              className={`${
                viewMode === 'manage' || viewMode === 'records'
                  ? 'w-full'
                  : 'max-w-7xl mx-auto'
              } px-4 sm:px-6 h-16 flex items-center justify-between gap-3`}
            >
            <button
              type="button"
              onClick={() => {
                setIsPreviewOpen(false);
                setOptionsMenuOpen(false);
                navigateTo('home', { reset: true });
              }}
              title="Voltar à tela inicial"
              className="flex items-center gap-3 min-w-0 text-left hover:opacity-90 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 rounded-[4px]"
            >
              <div className="flex items-center shrink-0">
                <img
                  src="/assets/aistudio/vlogo11-removebg-preview_8b4ec160.png"
                  alt="Vibra Energia"
                  className="h-7 sm:h-8 w-auto object-contain block"
                />
              </div>
              <div className="min-w-0">
                <h1 className="text-sm sm:text-lg font-bold tracking-tight leading-tight truncate">
                  Livro de Ocorrência Digital
                </h1>
              </div>
            </button>

            <div className="flex items-center gap-2 shrink-0">
              {/* Menu Opções (Início, Novo Registro, Registros, Gerenciar, Alterar PIN, Sair) */}
              <div ref={optionsMenuRef} className="relative">
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={optionsMenuOpen}
                  aria-label="Opções e gerenciamento"
                  onClick={() => setOptionsMenuOpen((prev) => !prev)}
                  className={`inline-flex items-stretch h-9 p-0 overflow-hidden border rounded-lg transition cursor-pointer ${
                    optionsMenuOpen || viewMode === 'manage' || viewMode === 'records'
                      ? 'bg-emerald-800 border-emerald-500 text-white'
                      : 'bg-emerald-900 hover:bg-emerald-800 text-emerald-100 border-emerald-700'
                  }`}
                  title="Opções e gerenciamento"
                >
                  <PersonAvatar
                    name={authUser.nome}
                    avatarUrl={authUser.avatarUrl}
                    size="md"
                    shape="square"
                    className="h-full w-9 border-r border-emerald-700/80"
                  />
                  <span className="inline-flex items-center gap-1.5 px-2.5">
                    <Menu className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <ChevronDown
                      className={`w-3.5 h-3.5 text-emerald-200 transition-transform ${
                        optionsMenuOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </span>
                </button>

                {optionsMenuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-2 w-60 bg-white text-slate-800 rounded-xl border border-slate-200 shadow-2xl overflow-hidden z-50"
                  >
                    <div className="h-14 p-0 pr-3.5 bg-slate-50 border-b border-slate-200 flex items-stretch gap-3 overflow-hidden">
                      <PersonAvatar
                        name={authUser.nome}
                        avatarUrl={authUser.avatarUrl}
                        size="full"
                        shape="square"
                        className="h-full w-14"
                      />
                      <div className="min-w-0 flex flex-col justify-center">
                        <div className="text-xs font-bold text-slate-900 truncate">
                          {authUser.nome}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {isGuest
                            ? 'Modo Convidado (Local)'
                            : [
                                authUser.funcao || null,
                                authUser.role === 'admin'
                                  ? 'Administrador'
                                  : authUser.role === 'editor'
                                    ? 'Editor'
                                    : 'Sem Acesso',
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                        </div>
                      </div>
                    </div>

                    <div className="py-1">
                      {viewMode !== 'home' && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOptionsMenuOpen(false);
                            setIsPreviewOpen(false);
                            navigateTo('home', { reset: true });
                          }}
                          className="w-full px-3.5 py-2.5 text-left text-xs sm:text-sm font-medium text-slate-800 hover:bg-emerald-50 hover:text-emerald-950 flex items-center gap-2.5 transition cursor-pointer"
                        >
                          <Home className="w-4 h-4 text-emerald-800 shrink-0" />
                          <span>Início</span>
                        </button>
                      )}

                      {viewMode !== 'report' && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOptionsMenuOpen(false);
                            handleOpenNewReportFromHome();
                          }}
                          className="w-full px-3.5 py-2.5 text-left text-xs sm:text-sm font-medium text-slate-800 hover:bg-emerald-50 hover:text-emerald-950 flex items-center gap-2.5 transition cursor-pointer"
                        >
                          <FilePlus2 className="w-4 h-4 text-emerald-800 shrink-0" />
                          <span>Novo Registro</span>
                        </button>
                      )}

                      {viewMode !== 'records' && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOptionsMenuOpen(false);
                            handleOpenRecords();
                          }}
                          className="w-full px-3.5 py-2.5 text-left text-xs sm:text-sm font-medium text-slate-800 hover:bg-emerald-50 hover:text-emerald-950 flex items-center gap-2.5 transition cursor-pointer"
                        >
                          <History className="w-4 h-4 text-emerald-800 shrink-0" />
                          <span>Registros</span>
                        </button>
                      )}

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setOptionsMenuOpen(false);
                          setIsPreviewOpen(false);
                          if (viewMode === 'manage') {
                            handleGoBack();
                          } else {
                            navigateTo('manage');
                          }
                        }}
                        className="w-full px-3.5 py-2.5 text-left text-xs sm:text-sm font-medium text-slate-800 hover:bg-emerald-50 hover:text-emerald-950 flex items-center gap-2.5 transition cursor-pointer"
                      >
                        <SlidersHorizontal className="w-4 h-4 text-emerald-800 shrink-0" />
                        <span>
                          {viewMode === 'manage' ? 'Sair de Gerenciar' : 'Gerenciar'}
                        </span>
                      </button>

                      {!isGuest && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOptionsMenuOpen(false);
                            setIsChangePinOpen(true);
                          }}
                          className="w-full px-3.5 py-2.5 text-left text-xs sm:text-sm font-medium text-slate-800 hover:bg-emerald-50 hover:text-emerald-950 flex items-center gap-2.5 transition cursor-pointer"
                        >
                          <KeyRound className="w-4 h-4 text-slate-500 shrink-0" />
                          <span>Alterar meu PIN</span>
                        </button>
                      )}

                      <div className="my-1 border-t border-slate-200" />

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => void handleLogout()}
                        className="w-full px-3.5 py-2.5 text-left text-xs sm:text-sm font-medium text-red-700 hover:bg-red-50 flex items-center gap-2.5 transition cursor-pointer"
                      >
                        <LogOut className="w-4 h-4 shrink-0" />
                        <span>
                          {isGuest ? 'Sair do Modo Convidado' : 'Trocar Usuário / Sair'}
                        </span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
          </header>

          {/* Sub-cabeçalho fixo ao topo nas telas operacionais */}
          {viewMode !== 'home' && (
          <div
            role="region"
            aria-label="Sub-cabeçalho"
            className="w-full bg-white border-b border-slate-200"
          >
            {viewMode === 'manage' ? (
              <div className="w-full px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={handleGoBack}
                    title={backButtonTitle}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-950 bg-slate-100 hover:bg-emerald-50 border border-slate-300 hover:border-emerald-400 rounded-md transition cursor-pointer shrink-0"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Voltar
                  </button>
                  <div className="h-4 w-px bg-slate-300 hidden sm:block" />
                  <h2 className="text-sm font-bold text-slate-900 whitespace-nowrap">
                    Gerenciar Cadastros e Acessos
                  </h2>
                </div>

                <div
                  ref={setManageSubheaderSlot}
                  className="flex flex-wrap items-center justify-end gap-2 flex-1 min-w-[260px]"
                />
              </div>
            ) : viewMode === 'records' ? (
              <div className="w-full px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={handleGoBack}
                    title={backButtonTitle}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-950 bg-slate-100 hover:bg-emerald-50 border border-slate-300 hover:border-emerald-400 rounded-md transition cursor-pointer shrink-0"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Voltar
                  </button>
                  <div className="h-4 w-px bg-slate-300 hidden sm:block" />
                  <h2 className="text-sm font-bold text-slate-900 whitespace-nowrap">
                    Registros de Relatórios
                  </h2>
                </div>

                <div
                  ref={setRecordsSubheaderSlot}
                  className="flex flex-wrap items-center justify-end gap-2 flex-1 min-w-[260px]"
                />
              </div>
            ) : (
              <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={handleGoBack}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-emerald-950 bg-slate-100 hover:bg-emerald-50 border border-slate-300 hover:border-emerald-400 rounded-md transition cursor-pointer shrink-0"
                    title={backButtonTitle}
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Voltar</span>
                  </button>
                  <div className="h-4 w-px bg-slate-300 hidden sm:block" />
                  <h2 className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                    Relatório de Turno
                  </h2>
                  <div className="h-4 w-px bg-slate-300 hidden md:block" />
                  <span className="hidden md:inline text-xs font-medium text-slate-600 truncate">
                    {formatDateBR(form.dataTurno)} • {form.turno || 'Turno'}
                  </span>
                  <span className="hidden lg:inline text-xs font-medium text-slate-400 tabular-nums">
                    ({openCount}/{SECTION_KEYS.length} abertas)
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                  <button
                    type="button"
                    onClick={() => setAllSections(!allSectionsOpen)}
                    title={allSectionsOpen ? 'Recolher todas as seções' : 'Expandir todas as seções'}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md transition cursor-pointer"
                  >
                    <ChevronsUpDown className="w-3.5 h-3.5 text-emerald-800" />
                    <span className="hidden md:inline">
                      {allSectionsOpen ? 'Recolher' : 'Expandir'}
                    </span>
                  </button>

                  <div className="h-4 w-px bg-slate-200 hidden sm:block" />

                  <button
                    type="button"
                    onClick={() => {
                      setIsPreviewOpen((prev) => {
                        const next = !prev;
                        if (next) {
                          setIsPreviewFullscreen(false);
                          setManualZoom(0.7);
                        }
                        return next;
                      });
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-semibold border rounded-md transition cursor-pointer ${
                      isPreviewOpen
                        ? 'bg-emerald-800 border-emerald-800 text-white'
                        : 'bg-slate-100 hover:bg-emerald-50 text-emerald-950 border-slate-300 hover:border-emerald-400'
                    }`}
                    title="Abrir pré-visualização do relatório"
                  >
                    <Eye
                      className={`w-3.5 h-3.5 ${
                        isPreviewOpen ? 'text-amber-300' : 'text-emerald-800'
                      }`}
                    />
                    <span className="hidden sm:inline">Pré-visualizar</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleSaveReport(false)}
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 text-xs font-semibold bg-emerald-800 hover:bg-emerald-900 text-white border border-emerald-800 rounded-md transition shadow-2xs cursor-pointer disabled:opacity-60"
                  >
                    {saving ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Save className="w-3.5 h-3.5 text-amber-300" />
                    )}
                    <span>
                      {saving
                        ? 'Salvando...'
                        : isEditingExisting
                          ? 'Atualizar Registro'
                          : 'Concluir'}
                    </span>
                  </button>

                  {confirmReset ? (
                    <div className="flex items-center gap-1 bg-red-50 border border-red-300 rounded-md px-1.5 py-0.5">
                      <button
                        type="button"
                        onClick={handleResetConfirm}
                        className="text-xs font-bold text-white bg-red-600 hover:bg-red-700 px-2 py-1 rounded cursor-pointer"
                      >
                        Limpar
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmReset(false)}
                        className="text-xs text-slate-600 hover:text-slate-900 px-1 py-1 cursor-pointer"
                        title="Cancelar limpeza"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmReset(true)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold bg-slate-100 hover:bg-red-50 text-slate-600 hover:text-red-700 border border-slate-300 hover:border-red-300 rounded-md transition cursor-pointer"
                      title="Limpar formulário"
                    >
                      <BrushCleaning className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
          )}
        </div>

        {feedback && (
          <div
            className={`text-xs sm:text-sm font-medium py-2.5 px-4 text-center flex items-center justify-center gap-2 shadow-sm ${
              feedback.type === 'error'
                ? 'bg-red-700 text-white'
                : 'bg-emerald-700 text-white'
            }`}
          >
            {feedback.type === 'error' ? (
              <AlertCircle className="w-4 h-4 text-red-200 shrink-0" />
            ) : (
              <CloudCheck className="w-4 h-4 text-amber-300 shrink-0" />
            )}
            <span>{feedback.message}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="ml-2 p-0.5 rounded hover:bg-black/15 cursor-pointer"
              aria-label="Fechar aviso"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {viewMode === 'home' ? (
          <HomeLauncherView
            currentUser={authUser}
            isGuest={isGuest}
            loadingPreviousDay={loadingPreviousDay}
            onStartNewReport={handleOpenNewReportFromHome}
            onUsePreviousDayData={() => void handleUsePreviousDayData()}
          />
        ) : viewMode === 'manage' ? (
          <CatalogManagerView
            authToken={authToken}
            currentUser={authUser}
            isGuest={isGuest}
            guestCatalog={catalog}
            guestReports={guestReports}
            onGuestCatalogChange={setCatalog}
            onStatsChange={setManageStats}
            subheaderPortalTarget={manageSubheaderSlot}
            onCatalogChanged={() => {
              if (!isGuest) void fetchCatalogBundle(authToken);
            }}
            onNotify={showFeedback}
          />
        ) : viewMode === 'records' ? (
          <ReportsRegistryView
            authToken={authToken}
            currentUser={authUser}
            isGuest={isGuest}
            guestReports={guestReports}
            guestRevisionsMap={guestRevisionsMap}
            onGuestDeleteReport={handleGuestDeleteReport}
            onGuestRestoreReport={handleGuestRestoreReport}
            onStatsChange={setRecordsStats}
            subheaderPortalTarget={recordsSubheaderSlot}
            onEditReport={handleLoadForEdit}
            onLoadAsNewBase={handleLoadAsNewBase}
            onLoadFleetsOnly={handleLoadFleetsOnly}
            onBackToNewReport={() => navigateTo('report')}
            onNotify={showFeedback}
          />
        ) : (
          <>
            {isEditingExisting && (
              <div className="bg-amber-50 border-b border-amber-200 px-4 py-2.5">
                <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm text-amber-950">
                  <div className="flex items-center gap-2 font-medium">
                    <Pencil className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>
                      Reeditando registro{' '}
                      {form.numeroRegistro ? `#${form.numeroRegistro}` : ''} · Versão atual v
                      {form.versionCount ?? 1} ({formatDateBR(form.dataTurno)} — {form.periodo}). Ao
                      atualizar, será gravada a v{(form.versionCount ?? 1) + 1} preservando o
                      original.
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleSaveReport(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg transition cursor-pointer disabled:opacity-60"
                    >
                      <FilePlus2 className="w-3.5 h-3.5" />
                      Salvar como Novo Registro
                    </button>
                    <button
                      type="button"
                      onClick={handleExitEditMode}
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-white hover:bg-amber-100 text-amber-900 border border-amber-300 text-xs font-semibold rounded-lg transition cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      Sair da Edição
                    </button>
                  </div>
                </div>
              </div>
            )}

            <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-4">
          <div className="space-y-2.5">

            <CollapsibleSection
              title="1. Identificação do Turno"
              icon={
                <Clock
                  className={`w-5 h-5 shrink-0 ${
                    section1HasError ? 'text-red-600' : 'text-emerald-700'
                  }`}
                />
              }
              isOpen={openSections.turno}
              onToggle={() => toggleSection('turno')}
              hasError={section1HasError}
              summary={
                section1HasError ? (
                  <span className="inline-flex items-center justify-center min-w-[124px] sm:min-w-[176px] h-10 px-3 rounded-[4px] text-xs font-semibold bg-red-100 text-red-800 border border-red-200 whitespace-nowrap">
                    Campos obrigatórios
                  </span>
                ) : (
                  <span className="hidden sm:inline-flex items-center justify-center min-w-[176px] max-w-[220px] h-10 px-3 rounded-[4px] text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200 truncate">
                    {form.turno || 'Turno'}
                    {form.editorLt?.trim() ? ` • LT: ${form.editorLt.trim()}` : ''}
                  </span>
                )
              }
              rightSlot={
                <span
                  aria-label="Data automática"
                  className="inline-flex items-center justify-center gap-1.5 h-10 px-3 rounded-[4px] bg-white border border-emerald-200 text-xs font-semibold text-emerald-900 whitespace-nowrap"
                >
                  <Calendar className="w-3.5 h-3.5 text-emerald-700" />
                  <span>{formatDateBR(form.dataTurno)}</span>
                </span>
              }
            >
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                    Selecionar Turno <span className="text-red-600">*</span>
                  </label>
                  <div
                    role="group"
                    aria-label="Selecionar Turno"
                    aria-required="true"
                    tabIndex={-1}
                    data-required-invalid={
                      showValidationErrors && validationErrors.turno ? 'true' : undefined
                    }
                    className={`grid grid-cols-1 sm:grid-cols-3 gap-2 ${
                      showValidationErrors && validationErrors.turno
                        ? 'p-1.5 -m-1.5 rounded-lg border border-red-400 bg-red-50/40'
                        : ''
                    }`}
                  >
                    {SHIFT_OPTIONS.map((opt) => {
                      const active =
                        (form.turno || '').trim().toUpperCase() === opt.label;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() =>
                            setForm((prev) => ({
                              ...prev,
                              turno: opt.label,
                              horarioTurno: opt.hours,
                              periodo: composeShiftPeriod(opt.label, opt.hours),
                            }))
                          }
                          className={`px-3 py-2.5 rounded-xl border text-left transition cursor-pointer ${
                            active
                              ? 'bg-emerald-900 border-emerald-900 text-white shadow-xs'
                              : showValidationErrors && validationErrors.turno
                                ? 'bg-white border-red-300 text-slate-700 hover:border-red-500'
                                : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-emerald-500'
                          }`}
                        >
                          <div className="text-xs font-bold">{opt.label}</div>
                          <div
                            className={`text-[11px] ${
                              active ? 'text-amber-300 font-medium' : 'text-slate-500'
                            }`}
                          >
                            {opt.hours}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  {showValidationErrors && validationErrors.turno && (
                    <p className="mt-1.5 text-xs font-medium text-red-600">
                      Selecione um turno.
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label
                      htmlFor="campo-supervisao"
                      className="block text-xs font-semibold text-slate-600 mb-1"
                    >
                      Supervisão <span className="text-red-600">*</span>
                    </label>
                    <SmartCombobox
                      id="campo-supervisao"
                      mode="person"
                      showChevron
                      required
                      ariaInvalid={showValidationErrors && validationErrors.supervisao}
                      dataRequiredInvalid={
                        showValidationErrors && validationErrors.supervisao
                          ? 'true'
                          : undefined
                      }
                      value={form.supervisao ?? ''}
                      onChange={(next) =>
                        setForm((prev) => ({ ...prev, supervisao: next }))
                      }
                      options={supervisorOptions}
                      placeholder="Nome de Guerra"
                      emptyHint="Nenhum supervisor cadastrado em Gerenciar."
                      inputClassName={`w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 ${
                        showValidationErrors && validationErrors.supervisao
                          ? 'border-red-500 bg-red-50/40 focus:ring-red-500'
                          : 'border-slate-300 focus:ring-emerald-600'
                      }`}
                    />
                    {showValidationErrors && validationErrors.supervisao && (
                      <p className="mt-1 text-xs font-medium text-red-600">
                        Campo obrigatório
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="campo-lider-turno"
                      className="block text-xs font-semibold text-slate-600 mb-1"
                    >
                      Líder de Turno (LT) <span className="text-red-600">*</span>
                    </label>
                    <SmartCombobox
                      id="campo-lider-turno"
                      mode="person"
                      showChevron
                      required
                      ariaInvalid={showValidationErrors && validationErrors.editorLt}
                      dataRequiredInvalid={
                        showValidationErrors && validationErrors.editorLt
                          ? 'true'
                          : undefined
                      }
                      value={form.editorLt}
                      onChange={(next) =>
                        setForm((prev) => ({
                          ...prev,
                          editorLt: next,
                        }))
                      }
                      options={ltOptions}
                      placeholder="Nome de Guerra"
                      emptyHint="Nenhum LT cadastrado em Gerenciar."
                      inputClassName={`w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 ${
                        showValidationErrors && validationErrors.editorLt
                          ? 'border-red-500 bg-red-50/40 focus:ring-red-500'
                          : 'border-slate-300 focus:ring-emerald-600'
                      }`}
                    />
                    {showValidationErrors && validationErrors.editorLt && (
                      <p className="mt-1 text-xs font-medium text-red-600">
                        Campo obrigatório
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="campo-editor"
                      className="block text-xs font-semibold text-slate-600 mb-1"
                    >
                      Editor <span className="text-red-600">*</span>
                    </label>
                    <SmartCombobox
                      id="campo-editor"
                      mode="person"
                      showChevron
                      required
                      ariaInvalid={showValidationErrors && validationErrors.editor}
                      dataRequiredInvalid={
                        showValidationErrors && validationErrors.editor
                          ? 'true'
                          : undefined
                      }
                      value={form.editor ?? ''}
                      onChange={(next) =>
                        setForm((prev) => ({ ...prev, editor: next }))
                      }
                      options={editorOptions}
                      placeholder="Nome de Guerra"
                      emptyHint="Nenhum membro cadastrado em Gerenciar."
                      inputClassName={`w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 ${
                        showValidationErrors && validationErrors.editor
                          ? 'border-red-500 bg-red-50/40 focus:ring-red-500'
                          : 'border-slate-300 focus:ring-emerald-600'
                      }`}
                    />
                    {showValidationErrors && validationErrors.editor && (
                      <p className="mt-1 text-xs font-medium text-red-600">
                        Campo obrigatório
                      </p>
                    )}
                  </div>
                </div>
            </CollapsibleSection>

            <CollapsibleSection
              title="2. Efetivo"
              icon={<Users className="w-5 h-5 text-emerald-700 shrink-0" />}
              isOpen={openSections.efetivo}
              onToggle={() => toggleSection('efetivo')}
              summary={(() => {
                const count = form.ausencias?.length ?? 0;
                return (
                  <span
                    className={`inline-flex items-center justify-center w-[100px] h-10 px-2 rounded-[4px] text-xs font-semibold border whitespace-nowrap ${
                      count > 0
                        ? 'bg-amber-100 text-amber-800 border-amber-200'
                        : 'bg-slate-100 text-slate-600 border-slate-200'
                    }`}
                  >
                    {count} {count === 1 ? 'registro' : 'registros'}
                  </span>
                );
              })()}
            >
              <AbsenceListManager
                items={form.ausencias ?? []}
                collaboratorOptions={peopleWithCollaboratorsFirst}
                onChange={(updated) =>
                  setForm((prev) => ({
                    ...prev,
                    ausencias: updated,
                    ausencia: updated.length > 0 ? 'sim' : 'nao',
                  }))
                }
              />
            </CollapsibleSection>

            <CollapsibleSection
              title="3. Permissões de Trabalho (PT's)"
              icon={<ClipboardCheck className="w-5 h-5 text-emerald-700 shrink-0" />}
              isOpen={openSections.pts}
              onToggle={() => toggleSection('pts')}
              summary={(() => {
                const count = form.ptsLista?.length ?? 0;
                return (
                  <span
                    className={`inline-flex items-center justify-center w-[100px] h-10 px-2 rounded-[4px] text-xs font-semibold border whitespace-nowrap ${
                      count > 0
                        ? 'bg-amber-100 text-amber-800 border-amber-200'
                        : 'bg-slate-100 text-slate-600 border-slate-200'
                    }`}
                  >
                    {count} {count === 1 ? 'registro' : 'registros'}
                  </span>
                );
              })()}
            >
              <WorkPermitListManager
                items={form.ptsLista}
                issuerOptions={allPeopleOptions}
                onChange={(updated) =>
                  setForm((prev) => ({
                    ...prev,
                    ptsLista: updated,
                    tevePts: updated.length > 0 ? 'sim' : 'nao',
                  }))
                }
              />
            </CollapsibleSection>

            <CollapsibleSection
              title="4. Segurança Operacional e Meio Ambiente"
              icon={<ShieldAlert className="w-5 h-5 text-amber-600 shrink-0" />}
              isOpen={openSections.seguranca}
              onToggle={() => toggleSection('seguranca')}
              summary={(() => {
                const count = form.vazamentosLista.length;
                return (
                  <span
                    className={`inline-flex items-center justify-center w-[100px] h-10 px-2 rounded-[4px] text-xs font-semibold border whitespace-nowrap ${
                      count > 0
                        ? 'bg-amber-100 text-amber-800 border-amber-200'
                        : 'bg-slate-100 text-slate-600 border-slate-200'
                    }`}
                  >
                    {count} {count === 1 ? 'registro' : 'registros'}
                  </span>
                );
              })()}
            >
              <JetLeakListManager
                items={form.vazamentosLista}
                fleetOptions={fleetOptions}
                islandOptions={islandOptions}
                positionOptions={positionOptions}
                collaboratorOptions={peopleWithCollaboratorsFirst}
                onChange={(updated) =>
                  setForm((prev) => ({
                    ...prev,
                    vazamentosLista: updated,
                    vazamentoJet: updated.length > 0 ? 'sim' : 'nao',
                  }))
                }
              />
            </CollapsibleSection>

            <CollapsibleSection
              title="5. Status Frotas"
              icon={<Truck className="w-5 h-5 text-emerald-700 shrink-0" />}
              isOpen={openSections.frotas}
              onToggle={() => toggleSection('frotas')}
              contentClassName="space-y-2.5"
              summary={(() => {
                const totalFrotas =
                  form.frotasForaServico.length +
                  form.frotasHibernacao.length +
                  form.frotasLiberadas.length;
                return (
                  <span
                    className={`inline-flex items-center justify-center w-[100px] h-10 px-2 rounded-[4px] text-xs font-semibold border whitespace-nowrap ${
                      totalFrotas > 0
                        ? 'bg-amber-100 text-amber-800 border-amber-200'
                        : 'bg-slate-100 text-slate-600 border-slate-200'
                    }`}
                  >
                    {totalFrotas} {totalFrotas === 1 ? 'registro' : 'registros'}
                  </span>
                );
              })()}
            >
                <FleetListManager
                  title="Fora de Serviço"
                  badgeColor="amber"
                  formId="fleet-out-of-service-form"
                  prefixMask="srv-1234"
                  prefixPlaceholder="Frota"
                  descriptionLabel="Observações"
                  descriptionPlaceholder="Observações"
                  fleetOptions={fleetOptions}
                  reasonOptions={[
                    'Mecânica',
                    'Elétrica',
                    'Borracharia',
                    'Módulo Abastec.',
                    'Teste',
                    'Outros',
                  ]}
                  items={form.frotasForaServico}
                  onChange={(updated) =>
                    setForm((prev) => ({ ...prev, frotasForaServico: updated }))
                  }
                />

                <FleetListManager
                  title="Em Hibernação"
                  badgeColor="sky"
                  formId="fleet-hibernation-form"
                  useDateRange
                  prefixMask="srv-1234"
                  prefixPlaceholder="Frota"
                  descriptionLabel="Observações"
                  descriptionPlaceholder="Observações"
                  fleetOptions={fleetOptions}
                  items={form.frotasHibernacao}
                  onChange={(updated) =>
                    setForm((prev) => ({ ...prev, frotasHibernacao: updated }))
                  }
                />

                <FleetListManager
                  title="Liberado"
                  badgeColor="emerald"
                  formId="fleet-released-form"
                  showObservations
                  prefixMask="srv-1234"
                  prefixPlaceholder="Frota"
                  reasonLabel="Setor"
                  descriptionLabel="Responsável"
                  descriptionPlaceholder="Nome de Guerra"
                  descriptionMaxLength={40}
                  fleetOptions={fleetOptions}
                  responsibleOptions={allPeopleOptions}
                  reasonOptions={[
                    'Mecânica',
                    'Elétrica',
                    'Borracharia',
                    'Módulo Abastec.',
                    'Teste',
                    'Hibernação',
                    'Outros',
                  ]}
                  items={form.frotasLiberadas}
                  onChange={(updated) =>
                    setForm((prev) => ({ ...prev, frotasLiberadas: updated }))
                  }
                />
            </CollapsibleSection>

            <CollapsibleSection
              title="6. Ocorrências"
              icon={
                <FileText
                  className={`w-5 h-5 shrink-0 ${
                    section6HasError ? 'text-red-600' : 'text-emerald-700'
                  }`}
                />
              }
              isOpen={openSections.ocorrencias}
              onToggle={() => toggleSection('ocorrencias')}
              required
              hasError={section6HasError}
              summary={(() => {
                const count = form.observacoesExtra.trim() ? 1 : 0;
                return (
                  <span
                    className={`inline-flex items-center justify-center w-[100px] h-10 px-2 rounded-[4px] text-xs font-semibold border whitespace-nowrap ${
                      count > 0
                        ? 'bg-amber-100 text-amber-800 border-amber-200'
                        : section6HasError
                          ? 'bg-red-100 text-red-800 border-red-200'
                          : 'bg-slate-100 text-slate-600 border-slate-200'
                    }`}
                  >
                    {count} {count === 1 ? 'registro' : 'registros'}
                  </span>
                );
              })()}
            >
              <div>
                <textarea
                  rows={2}
                  required
                  aria-label="Ocorrências"
                  aria-required="true"
                  aria-invalid={section6HasError}
                  data-required-invalid={section6HasError ? 'true' : undefined}
                  value={form.observacoesExtra}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, observacoesExtra: e.target.value }))
                  }
                  placeholder="Ocorrências do turno"
                  className={`w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 ${
                    section6HasError
                      ? 'border-red-500 bg-red-50/40 focus:ring-red-500'
                      : 'border-slate-300 focus:ring-emerald-600'
                  }`}
                />
                {section6HasError && (
                  <p className="mt-1 text-xs font-medium text-red-600">
                    Campo obrigatório
                  </p>
                )}
              </div>
            </CollapsibleSection>

            <CollapsibleSection
              title="7. Anexos"
              icon={<Paperclip className="w-5 h-5 text-emerald-700 shrink-0" />}
              isOpen={openSections.anexos}
              onToggle={() => toggleSection('anexos')}
              summary={(() => {
                const count = form.anexos.length;
                return (
                  <span
                    className={`inline-flex items-center justify-center w-[100px] h-10 px-2 rounded-[4px] text-xs font-semibold border whitespace-nowrap ${
                      count > 0
                        ? 'bg-amber-100 text-amber-800 border-amber-200'
                        : 'bg-slate-100 text-slate-600 border-slate-200'
                    }`}
                  >
                    {count} {count === 1 ? 'anexo' : 'anexos'}
                  </span>
                );
              })()}
            >
              <ReportAttachmentsManager
                attachments={form.anexos}
                onChange={(updated) =>
                  setForm((prev) => ({ ...prev, anexos: updated }))
                }
                isGuest={isGuest}
                authToken={authToken}
                uploadedByName={authUser?.nome || form.editor || 'Operador'}
              />
            </CollapsibleSection>
          </div>
        </main>
          </>
        )}

        <div
          aria-hidden={!isPreviewOpen}
          className={`fixed inset-0 z-40 transition-opacity duration-200 ${
            isPreviewOpen
              ? 'opacity-100 pointer-events-auto'
              : 'opacity-0 pointer-events-none'
          }`}
        >
          <div
            onClick={() => {
              setIsPreviewOpen(false);
              setIsPreviewFullscreen(false);
              setManualZoom(0.7);
              setShareMenuOpen(false);
            }}
            className="absolute inset-0 bg-slate-950/35 backdrop-blur-[1px]"
          />

          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Pré-visualização do relatório"
            className={`fixed top-0 right-0 z-50 h-full w-full bg-white text-slate-900 border-l border-slate-200 shadow-2xl flex flex-col transition-all duration-300 ease-out ${
              isPreviewFullscreen ? 'max-w-none' : 'max-w-[610px]'
            } ${isPreviewOpen ? 'translate-x-0' : 'translate-x-full'}`}
          >
            <div className="px-4 py-3 bg-white border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="w-4 h-4 text-emerald-800 shrink-0" />
                <span className="text-xs font-bold uppercase tracking-wider text-slate-700 truncate">
                  Pré-visualização
                </span>
                <span className="text-[11px] font-semibold text-slate-600 bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded-[4px] shrink-0">
                  A4
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <div className="inline-flex items-center bg-slate-100 border border-slate-200 rounded-[4px] p-0.5">
                  <button
                    type="button"
                    onClick={() =>
                      setManualZoom(
                        Math.max(0.35, Number((previewScale - 0.15).toFixed(2)))
                      )
                    }
                    title="Diminuir zoom"
                    aria-label="Diminuir zoom"
                    className="p-1 text-slate-600 hover:text-slate-900 hover:bg-white rounded-[4px] transition cursor-pointer"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setManualZoom(null)}
                    title="Ajustar à página"
                    className="px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:text-emerald-800 tabular-nums cursor-pointer"
                  >
                    {Math.round(previewScale * 100)}%
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setManualZoom(
                        Math.min(1.5, Number((previewScale + 0.15).toFixed(2)))
                      )
                    }
                    title="Aumentar zoom"
                    aria-label="Aumentar zoom"
                    className="p-1 text-slate-600 hover:text-slate-900 hover:bg-white rounded-[4px] transition cursor-pointer"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setIsPreviewFullscreen((prev) => {
                      const next = !prev;
                      setManualZoom(next ? 1 : 0.7);
                      return next;
                    });
                  }}
                  aria-label={
                    isPreviewFullscreen
                      ? 'Sair da tela cheia'
                      : 'Visualizar em tela cheia'
                  }
                  title={
                    isPreviewFullscreen
                      ? 'Sair da tela cheia'
                      : 'Visualizar em tela cheia'
                  }
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[4px] border text-xs font-semibold transition cursor-pointer ${
                    isPreviewFullscreen
                      ? 'bg-emerald-900 border-emerald-900 text-white hover:bg-emerald-800'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-emerald-50 hover:border-emerald-300 hover:text-emerald-900'
                  }`}
                >
                  {isPreviewFullscreen ? (
                    <Minimize2 className="w-3.5 h-3.5" />
                  ) : (
                    <Maximize2 className="w-3.5 h-3.5" />
                  )}
                  <span className="hidden sm:inline">
                    {isPreviewFullscreen ? 'Reduzir' : 'Tela cheia'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsPreviewOpen(false);
                    setIsPreviewFullscreen(false);
                    setManualZoom(0.7);
                    setShareMenuOpen(false);
                  }}
                  aria-label="Fechar pré-visualização"
                  className="p-1.5 rounded-[4px] text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div
              ref={previewContainerRef}
              className="flex-1 p-3 sm:p-4 overflow-auto bg-slate-200/75 flex flex-col"
            >
              <div
                className="mx-auto my-auto shrink-0 relative"
                style={{
                  width: `${Math.round(794 * previewScale)}px`,
                  height: `${Math.round(previewSheetHeight * previewScale)}px`,
                }}
              >
                <div
                  ref={previewSheetRef}
                  style={{
                    width: '794px',
                    minHeight: '1123px',
                    transform: `scale(${previewScale})`,
                    transformOrigin: 'top left',
                  }}
                  className="relative bg-white shadow-md ring-1 ring-slate-300/80 rounded-[2px] flex flex-col justify-between overflow-hidden"
                >
                  {previewSheetHeight > 1130 && (
                    <div
                      aria-hidden="true"
                      style={{ top: '1123px' }}
                      className="absolute inset-x-0 z-10 border-t-2 border-dashed border-amber-500/80 pointer-events-none"
                    >
                      <span className="absolute right-4 -top-3 bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-bold px-2 py-0.5 rounded-[4px]">
                        Quebra de página (Pág. 2)
                      </span>
                    </div>
                  )}

                  <div className="shrink-0 select-none pointer-events-none">
                    <div className="relative w-full">
                      <div className="relative w-full aspect-[896/48] overflow-hidden">
                        <img
                          src="/assets/aistudio/papel_timbrado_vibra_3711311a.jpeg"
                          alt="Faixa decorativa Papel Timbrado Vibra"
                          className="absolute top-0 left-0 w-full h-auto max-w-none block"
                        />
                        <div className="absolute inset-y-0 left-0 w-[31%] bg-white" />
                      </div>
                      <div className="absolute left-[45px] top-[18px]">
                        <img
                          src="/assets/vibra-logo.png"
                          alt="Vibra Energia"
                          className="h-[32px] w-auto object-contain block"
                        />
                      </div>
                    </div>
                    <div className="mx-[45px] mt-[14px] border-b border-emerald-900/25" />
                  </div>

                  <div className="flex-1 px-[45px] pt-[14px] pb-[12px]">
                    <h3 className="text-center font-bold text-[15px] tracking-wide uppercase text-slate-900 mb-3.5">
                      LIVRO DE OCORRÊNCIA DIGITAL — RELATÓRIO DE TURNO
                    </h3>
                    <ReportSheetBody
                      form={form}
                      onPreviewAttachment={setPreviewAttachment}
                    />
                  </div>

                  <div className="shrink-0 select-none pointer-events-none">
                    <div className="mx-[45px] pt-1.5 pb-2 border-t border-emerald-900/25 flex items-center justify-between gap-2">
                      {form.numeroRegistro ? (
                        <p className="text-[9.5px] font-semibold uppercase tracking-wider text-emerald-900">
                          Registro #{form.numeroRegistro}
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
              </div>
            </div>

            <div className="p-4 bg-white border-t border-slate-200 shrink-0">
              <div className="grid grid-cols-3 gap-2.5 max-w-2xl mx-auto">
                <button
                  type="button"
                  disabled={Boolean(pdfAction)}
                  onClick={() => void handleDownloadPdf()}
                  className={`py-3 px-3 sm:px-4 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition cursor-pointer shadow-xs disabled:opacity-70 disabled:cursor-wait ${
                    pdfSavedDone
                      ? 'bg-emerald-700 text-white'
                      : 'bg-emerald-950 hover:bg-emerald-900 text-white'
                  }`}
                >
                  {pdfAction === 'save' ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      <span>Gerando...</span>
                    </>
                  ) : pdfSavedDone ? (
                    <>
                      <Check className="w-4 h-4 shrink-0" />
                      <span>PDF Salvo!</span>
                    </>
                  ) : (
                    <>
                      <Download className="w-4 h-4 shrink-0" />
                      <span>Salvar PDF</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={Boolean(pdfAction)}
                  onClick={() => void handlePrintImmediate()}
                  className="py-3 px-3 sm:px-4 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition cursor-pointer shadow-xs bg-white hover:bg-emerald-50 text-emerald-950 border border-slate-300 hover:border-emerald-400 disabled:opacity-70 disabled:cursor-wait"
                >
                  {pdfAction === 'print' ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin shrink-0 text-emerald-800" />
                      <span>Abrindo...</span>
                    </>
                  ) : (
                    <>
                      <Printer className="w-4 h-4 shrink-0 text-emerald-800" />
                      <span>Imprimir</span>
                    </>
                  )}
                </button>

                <div ref={shareMenuRef} className="relative">
                  {shareMenuOpen && (
                    <div
                      role="menu"
                      aria-label="Opções de compartilhamento"
                      className="absolute bottom-full right-0 mb-2 w-60 bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden z-30"
                    >
                      <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Compartilhar PDF via
                      </div>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => void handleShareWhatsApp()}
                        className="w-full px-3.5 py-2.5 text-left hover:bg-emerald-50 flex items-center gap-3 transition cursor-pointer"
                      >
                        <span className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                          <MessageCircle className="w-4 h-4" />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold text-slate-900 leading-tight">
                            WhatsApp
                          </span>
                          <span className="block text-[11px] text-slate-500 leading-tight mt-0.5">
                            Enviar PDF no WhatsApp
                          </span>
                        </span>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => void handleShareEmail()}
                        className="w-full px-3.5 py-2.5 text-left hover:bg-amber-50 border-t border-slate-100 flex items-center gap-3 transition cursor-pointer"
                      >
                        <span className="w-8 h-8 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
                          <Mail className="w-4 h-4" />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold text-slate-900 leading-tight">
                            E-mail
                          </span>
                          <span className="block text-[11px] text-slate-500 leading-tight mt-0.5">
                            Preparar PDF por e-mail
                          </span>
                        </span>
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={Boolean(pdfAction)}
                    aria-expanded={shareMenuOpen}
                    aria-haspopup="menu"
                    onClick={() => setShareMenuOpen((prev) => !prev)}
                    className={`w-full py-3 px-4 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition cursor-pointer shadow-xs disabled:opacity-70 disabled:cursor-wait ${
                      copied
                        ? 'bg-emerald-700 text-white'
                        : 'bg-amber-400 hover:bg-amber-300 text-emerald-950'
                    }`}
                  >
                    {pdfAction === 'whatsapp' || pdfAction === 'email' ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                        <span>Preparando...</span>
                      </>
                    ) : copied ? (
                      <>
                        <Check className="w-4 h-4 shrink-0" />
                        <span>Pronto!</span>
                      </>
                    ) : (
                      <>
                        <Share2 className="w-4 h-4 shrink-0" />
                        <span>Compartilhar</span>
                        <ChevronUp
                          className={`w-4 h-4 shrink-0 transition-transform ${
                            shareMenuOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </aside>
        </div>
      </div>

      <PrintSheet form={form} />

      <ActionReasonModal
        isOpen={editReasonModalOpen}
        mode="edit"
        reportNumber={form.numeroRegistro}
        currentVersion={form.versionCount ?? 1}
        actor={authUser}
        submitting={saving}
        onCancel={() => {
          if (!saving) setEditReasonModalOpen(false);
        }}
        onConfirm={(reason) => handleSaveReport(false, reason)}
      />

      <ChangePinModal
        isOpen={isChangePinOpen}
        authToken={authToken}
        userName={authUser.nome}
        onClose={() => setIsChangePinOpen(false)}
        onSuccess={() =>
          showFeedback('success', 'Seu PIN de 4 dígitos foi atualizado com sucesso.')
        }
      />

      {printModal.open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Modal de impressão do relatório"
          className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[1px]"
        >
          <div
            onClick={() => setPrintModal((prev) => ({ ...prev, open: false }))}
            className="absolute inset-0"
          />
          <div className="relative w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-emerald-950 text-white flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-emerald-900 border border-emerald-700 flex items-center justify-center shrink-0">
                  <Printer className="w-4 h-4 text-amber-400" />
                </span>
                <div className="min-w-0">
                  <h2 className="text-sm font-bold leading-tight truncate">
                    Impressão do Relatório
                  </h2>
                  <p className="text-xs text-emerald-200 truncate mt-0.5">
                    {formatDateBR(form.dataTurno)} • {form.turno || 'Turno'}
                    {form.editor?.trim() ? ` • ${form.editor.trim()}` : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPrintModal((prev) => ({ ...prev, open: false }))}
                aria-label="Fechar modal de impressão"
                className="p-1.5 rounded-lg text-emerald-200 hover:text-white hover:bg-emerald-900 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {printModal.savedOk ? (
                <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-950">
                  <Check className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  <span>
                    Registro
                    {printModal.numeroRegistro ? ` #${printModal.numeroRegistro}` : ''}{' '}
                    concluído e salvo com sucesso. Escolha abaixo como deseja imprimir ou exportar.
                  </span>
                </div>
              ) : (
                <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950">
                  <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <span>
                    Não foi possível gravar no servidor agora, mas o relatório está pronto para impressão ou exportação em PDF.
                  </span>
                </div>
              )}

              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={Boolean(pdfAction)}
                  onClick={() => void handlePrintImmediate()}
                  className="w-full py-3 px-4 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition cursor-pointer shadow-xs bg-emerald-950 hover:bg-emerald-900 text-white disabled:opacity-70 disabled:cursor-wait"
                >
                  {pdfAction === 'print' ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      <span>Abrindo impressão...</span>
                    </>
                  ) : (
                    <>
                      <Printer className="w-4 h-4 text-amber-400 shrink-0" />
                      <span>Imprimir agora</span>
                    </>
                  )}
                </button>

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={Boolean(pdfAction)}
                    onClick={() => void handleDownloadPdf()}
                    className="py-2.5 px-3 rounded-xl font-semibold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition cursor-pointer bg-amber-400 hover:bg-amber-300 text-emerald-950 disabled:opacity-70 disabled:cursor-wait"
                  >
                    {pdfAction === 'save' ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                        <span>Gerando...</span>
                      </>
                    ) : (
                      <>
                        <Download className="w-4 h-4 shrink-0" />
                        <span>Salvar PDF</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setPrintModal((prev) => ({ ...prev, open: false }));
                      setIsPreviewFullscreen(false);
                      setManualZoom(0.7);
                      setIsPreviewOpen(true);
                    }}
                    className="py-2.5 px-3 rounded-xl font-semibold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition cursor-pointer bg-white hover:bg-slate-50 text-slate-800 border border-slate-300"
                  >
                    <Eye className="w-4 h-4 text-emerald-800 shrink-0" />
                    <span>Pré-visualizar</span>
                  </button>
                </div>
              </div>

              <div className="pt-1 flex justify-end">
                <button
                  type="button"
                  onClick={() => setPrintModal((prev) => ({ ...prev, open: false }))}
                  className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Fechar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <AttachmentLightbox
        attachment={previewAttachment}
        onClose={() => setPreviewAttachment(null)}
      />
    </>
  );
}

export default App;
