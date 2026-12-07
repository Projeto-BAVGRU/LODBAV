import { useEffect, useRef, useState } from 'react';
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
} from 'lucide-react';
import { ShiftReportDBRow, ShiftReportForm } from './types/report';
import {
  SHIFT_OPTIONS,
  detectCurrentShift,
  getTodayISO,
  formatDateBR,
  parseShiftPeriod,
  composeShiftPeriod,
} from './utils/formatReport';
import { FleetListManager } from './components/FleetListManager';
import { CollapsibleSection } from './components/CollapsibleSection';
import { AbsenceListManager } from './components/AbsenceListManager';
import { WorkPermitListManager } from './components/WorkPermitListManager';
import { JetLeakListManager } from './components/JetLeakListManager';
import { HistoryModal } from './components/HistoryModal';
import { PrintSheet } from './components/PrintSheet';
import { ReportSheetBody } from './components/ReportSheetBody';
import {
  downloadReportPdf,
  printReportPdf,
  shareReportPdfByEmail,
  shareReportPdfToWhatsApp,
  warmReportPdfAssets,
} from './utils/generateReportPdf';

const INITIAL_FORM = (): ShiftReportForm => {
  const defaultPeriodo = detectCurrentShift();
  const parsed = parseShiftPeriod(defaultPeriodo);
  return {
    periodo: defaultPeriodo,
    turno: parsed.turno,
    horarioTurno: parsed.horarioTurno,
    supervisao: '',
    editorLt: '',
    editor: '',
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
  };
};

interface FeedbackBanner {
  type: 'success' | 'error';
  message: string;
}

export function App() {
  const [form, setForm] = useState<ShiftReportForm>(() => INITIAL_FORM());
  const [copied, setCopied] = useState(false);
  const [pdfAction, setPdfAction] = useState<'save' | 'print' | 'whatsapp' | 'email' | null>(null);
  const [pdfSavedDone, setPdfSavedDone] = useState(false);
  const [shareMenuOpen, setShareMenuOpen] = useState(false);
  const shareMenuRef = useRef<HTMLDivElement | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackBanner | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [printModal, setPrintModal] = useState<{
    open: boolean;
    savedOk: boolean;
    numeroRegistro?: number;
  }>({ open: false, savedOk: false });
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [isPreviewFullscreen, setIsPreviewFullscreen] = useState(false);
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const previewSheetRef = useRef<HTMLDivElement | null>(null);
  const [fitWidthScale, setFitWidthScale] = useState(0.7);
  const [manualZoom, setManualZoom] = useState<number | null>(0.7);
  const [previewSheetHeight, setPreviewSheetHeight] = useState(1123);
  const previewScale = manualZoom ?? fitWidthScale;
  const [showValidationErrors, setShowValidationErrors] = useState(false);
  const [openSections, setOpenSections] = useState({
    turno: true,
    efetivo: false,
    pts: false,
    seguranca: false,
    frotas: false,
    ocorrencias: false,
  });

  type SectionKey = keyof typeof openSections;
  const SECTION_KEYS: SectionKey[] = [
    'turno',
    'efetivo',
    'pts',
    'seguranca',
    'frotas',
    'ocorrencias',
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
    });
  };

  useEffect(() => {
    if (!isPreviewOpen && !printModal.open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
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
  }, [isPreviewOpen, isPreviewFullscreen, printModal.open]);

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

  const handleOpenHistory = () => {
    setIsHistoryOpen(true);
  };

  const handleSaveReport = async (forceCreateNew = false) => {
    if (!validateRequiredFields()) return;
    setSaving(true);
    setFeedback(null);
    setShowValidationErrors(false);

    const shouldUpdate = Boolean(form.id) && !forceCreateNew;
    const endpoint = shouldUpdate ? `/api/reports/${encodeURIComponent(form.id!)}` : '/api/reports';
    const method = shouldUpdate ? 'PUT' : 'POST';

    const { id: _id, numeroRegistro: _num, ...cleanPayload } = form;

    let savedOk = false;
    let savedNumeroRegistro: number | undefined;

    try {
      const response = await fetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cleanPayload),
      });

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
      const savedNum = result.report?.numero_registro;
      savedNumeroRegistro = savedNum ?? form.numeroRegistro;
      const numLabel = savedNum ? ` #${savedNum}` : '';

      if (shouldUpdate) {
        setForm((prev) => ({
          ...prev,
          id: result.report?.id ?? prev.id,
          numeroRegistro: result.report?.numero_registro ?? prev.numeroRegistro,
        }));
        showFeedback('success', `Registro${numLabel} atualizado no Supabase com sucesso!`);
      } else {
        setForm((prev) => ({
          ...prev,
          id: undefined,
          numeroRegistro: undefined,
        }));
        showFeedback(
          'success',
          `Novo registro${numLabel} salvo no Supabase! Próximo salvamento criará outro registro.`
        );
      }
    } catch {
      showFeedback('error', 'Não foi possível conectar ao servidor para salvar o relatório.');
    } finally {
      setSaving(false);
      if (!forceCreateNew) {
        setPrintModal({
          open: true,
          savedOk,
          numeroRegistro: savedNumeroRegistro,
        });
      }
    }
  };

  const handleResetConfirm = () => {
    setForm(INITIAL_FORM());
    setOpenSections({
      turno: true,
      efetivo: false,
      pts: false,
      seguranca: false,
      frotas: false,
      ocorrencias: false,
    });
    setShowValidationErrors(false);
    setConfirmReset(false);
    showFeedback('success', 'Formulário limpo para um novo turno.');
  };

  const handleLoadFleetsOnly = (historical: ShiftReportForm) => {
    setForm((prev) => ({
      ...prev,
      id: undefined,
      numeroRegistro: undefined,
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
    showFeedback('success', 'Frotas importadas! Este formulário criará um novo registro ao salvar.');
  };

  const handleLoadAsNewBase = (historical: ShiftReportForm) => {
    const nextPeriodo = detectCurrentShift();
    const parsed = parseShiftPeriod(nextPeriodo);
    setForm({
      ...historical,
      id: undefined,
      numeroRegistro: undefined,
      dataTurno: getTodayISO(),
      periodo: nextPeriodo,
      turno: parsed.turno,
      horarioTurno: parsed.horarioTurno,
      ausencias: historical.ausencias.map((item) => ({
        ...item,
        id: crypto.randomUUID(),
      })),
      ptsLista: historical.ptsLista.map((item) => ({
        ...item,
        id: crypto.randomUUID(),
      })),
      vazamentosLista: historical.vazamentosLista.map((item) => ({
        ...item,
        id: crypto.randomUUID(),
      })),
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
    });
    setOpenSections({
      turno: true,
      efetivo: historical.ausencias.length > 0,
      pts: historical.ptsLista.length > 0,
      seguranca: historical.vazamentosLista.length > 0,
      frotas:
        historical.frotasForaServico.length +
          historical.frotasHibernacao.length +
          historical.frotasLiberadas.length >
        0,
      ocorrencias: Boolean(historical.observacoesExtra.trim()),
    });
    setShowValidationErrors(false);
    showFeedback('success', 'Dados carregados como base para um novo registro.');
  };

  const handleExitEditMode = () => {
    setForm((prev) => ({
      ...prev,
      id: undefined,
      numeroRegistro: undefined,
    }));
    showFeedback('success', 'Modo de novo registro ativado. Ao salvar será criado um novo item.');
  };

  return (
    <>
      <div className="min-h-screen flex flex-col no-print">
        <header className="bg-emerald-950 text-white border-b border-emerald-800 sticky top-0 z-30 shadow-md">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-10 px-2.5 rounded-[4px] bg-white flex items-center justify-center shadow-xs shrink-0">
                <img
                  src="/assets/vibra-logo.png"
                  alt="Vibra Energia"
                  className="h-6 sm:h-7 w-auto object-contain block"
                />
              </div>
              <div className="min-w-0">
                <h1 className="text-sm sm:text-lg font-bold tracking-tight leading-tight truncate">
                  Livro de Ocorrência Digital
                </h1>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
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
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium border rounded-lg transition cursor-pointer ${
                  isPreviewOpen
                    ? 'bg-emerald-700 border-emerald-500 text-white'
                    : 'bg-emerald-900 hover:bg-emerald-800 text-emerald-100 border-emerald-700'
                }`}
                title="Abrir pré-visualização do relatório"
              >
                <Eye className="w-4 h-4 text-amber-400" />
                <span className="hidden sm:inline">Pré-visualizar</span>
              </button>

              <button
                type="button"
                onClick={handleOpenHistory}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium bg-emerald-900 hover:bg-emerald-800 text-emerald-100 border border-emerald-700 rounded-lg transition cursor-pointer"
              >
                <History className="w-4 h-4 text-amber-400" />
                <span className="hidden sm:inline">REGISTROS</span>
              </button>

              <button
                type="button"
                onClick={() => void handleSaveReport(false)}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold bg-amber-400 hover:bg-amber-300 text-emerald-950 rounded-lg transition shadow-xs cursor-pointer disabled:opacity-60"
              >
                {saving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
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
                <div className="flex items-center gap-1 bg-red-950/90 border border-red-700 rounded-lg px-2 py-1">
                  <button
                    type="button"
                    onClick={handleResetConfirm}
                    className="text-xs font-bold text-white bg-red-600 hover:bg-red-500 px-2 py-1 rounded cursor-pointer"
                  >
                    Limpar
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="text-xs text-slate-200 hover:text-white px-1.5 py-1 cursor-pointer"
                    title="Cancelar limpeza"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 text-xs sm:text-sm font-medium bg-emerald-900 hover:bg-red-900/80 text-emerald-200 hover:text-white border border-emerald-700 rounded-lg transition cursor-pointer"
                  title="Limpar formulário"
                >
                  <BrushCleaning className="w-4 h-4" />
                </button>
              )}


            </div>
          </div>
        </header>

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

        {isEditingExisting && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 py-2.5">
            <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm text-amber-950">
              <div className="flex items-center gap-2 font-medium">
                <Pencil className="w-4 h-4 text-amber-700 shrink-0" />
                <span>
                  Editando registro existente{' '}
                  {form.numeroRegistro ? `#${form.numeroRegistro}` : ''} (
                  {formatDateBR(form.dataTurno)} — {form.periodo})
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

        <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 bg-white">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 px-1">
              <span className="text-xs font-medium text-slate-500">
                {openCount} de {SECTION_KEYS.length} seções abertas
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAllSections(!allSectionsOpen)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-900 bg-white hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 rounded-lg shadow-2xs transition cursor-pointer"
                >
                  <ChevronsUpDown className="w-3.5 h-3.5 text-emerald-700" />
                  <span>{allSectionsOpen ? 'Recolher todas' : 'Expandir todas'}</span>
                </button>
              </div>
            </div>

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
                    <input
                      id="campo-supervisao"
                      type="text"
                      required
                      aria-required="true"
                      aria-invalid={showValidationErrors && validationErrors.supervisao}
                      data-required-invalid={
                        showValidationErrors && validationErrors.supervisao
                          ? 'true'
                          : undefined
                      }
                      value={form.supervisao ?? ''}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, supervisao: e.target.value }))
                      }
                      className={`w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 ${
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
                    <input
                      id="campo-lider-turno"
                      type="text"
                      required
                      aria-required="true"
                      aria-invalid={showValidationErrors && validationErrors.editorLt}
                      data-required-invalid={
                        showValidationErrors && validationErrors.editorLt
                          ? 'true'
                          : undefined
                      }
                      value={form.editorLt}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          editorLt: e.target.value,
                        }))
                      }
                      className={`w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 ${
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
                    <input
                      id="campo-editor"
                      type="text"
                      required
                      aria-required="true"
                      aria-invalid={showValidationErrors && validationErrors.editor}
                      data-required-invalid={
                        showValidationErrors && validationErrors.editor
                          ? 'true'
                          : undefined
                      }
                      value={form.editor ?? ''}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, editor: e.target.value }))
                      }
                      className={`w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 ${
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
              contentClassName="space-y-6"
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
                  prefixPlaceholder="SRV-1234"
                  descriptionLabel="Observações"
                  descriptionPlaceholder="Observações"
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

                <hr className="border-slate-100" />

                <FleetListManager
                  title="Em Hibernação"
                  badgeColor="sky"
                  formId="fleet-hibernation-form"
                  useDateRange
                  prefixMask="srv-1234"
                  prefixPlaceholder="SRV-1234"
                  descriptionLabel="Observações"
                  descriptionPlaceholder="Observações"
                  items={form.frotasHibernacao}
                  onChange={(updated) =>
                    setForm((prev) => ({ ...prev, frotasHibernacao: updated }))
                  }
                />

                <hr className="border-slate-100" />

                <FleetListManager
                  title="Liberado"
                  badgeColor="emerald"
                  formId="fleet-released-form"
                  showObservations
                  prefixMask="srv-1234"
                  prefixPlaceholder="SRV-1234"
                  reasonLabel="Setor"
                  descriptionLabel="Responsável"
                  descriptionPlaceholder=""
                  descriptionMaxLength={15}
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
                  placeholder="Outras observações pontuais para constar antes do encerramento..."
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
          </div>
        </main>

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
                    <ReportSheetBody form={form} />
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

      <HistoryModal
        isOpen={isHistoryOpen}
        onClose={() => setIsHistoryOpen(false)}
        onLoadFull={(report) => {
          setForm(report);
          setShowValidationErrors(false);
          setOpenSections({
            turno: true,
            efetivo: report.ausencias.length > 0,
            pts: report.ptsLista.length > 0,
            seguranca: report.vazamentosLista.length > 0,
            frotas:
              report.frotasForaServico.length +
                report.frotasHibernacao.length +
                report.frotasLiberadas.length >
              0,
            ocorrencias: Boolean(report.observacoesExtra.trim()),
          });
          showFeedback(
            'success',
            `Registro ${report.numeroRegistro ? `#${report.numeroRegistro} ` : ''}carregado para edição.`
          );
        }}
        onLoadAsNew={handleLoadAsNewBase}
        onLoadFleetsOnly={handleLoadFleetsOnly}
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
    </>
  );
}

export default App;
