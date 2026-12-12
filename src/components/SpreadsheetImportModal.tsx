import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Download,
  FileSpreadsheet,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import type { BatchImportResult, CatalogEntityKey } from '../types/report';
import {
  downloadCatalogCsvTemplate,
  parseCatalogSpreadsheet,
  type SpreadsheetParseOutput,
} from '../utils/spreadsheetImport';

interface SpreadsheetImportModalProps {
  isOpen: boolean;
  entity: CatalogEntityKey;
  authToken: string;
  isGuest?: boolean;
  onGuestImport?: (rows: Record<string, unknown>[]) => BatchImportResult;
  onClose: () => void;
  onImported: (summaryMessage: string) => void;
}

const ENTITY_META: Record<
  CatalogEntityKey,
  { title: string; columnsHint: string; col1: string; col2: string }
> = {
  collaborators: {
    title: 'Colaboradores',
    columnsHint:
      'Colunas: Nome de Guerra, Nome Completo, ISO (4 dígitos), Função, Perfil de Acesso, PIN e Status',
    col1: 'Nome de Guerra / Completo',
    col2: 'ISO · Função · Perfil',
  },
  fleets: {
    title: 'Frotas',
    columnsHint:
      'Colunas esperadas: Código (ex.: SRV-2125), Categoria (opcional) e Status',
    col1: 'Código',
    col2: 'Categoria',
  },
  islands: {
    title: 'Ilhas',
    columnsHint:
      'Colunas esperadas: Número (ex.: 01), Descrição (opcional) e Status',
    col1: 'Nº da Ilha',
    col2: 'Descrição',
  },
  positions: {
    title: 'Posições',
    columnsHint:
      'Colunas esperadas: Pátio (ex.: Pátio 1), Posição (ex.: 101), Nº PIT (ex.: 101-1, 101-2, 101-3), Status e Observações',
    col1: 'Pátio · Posição',
    col2: 'Nº PIT · Observações',
  },
};

export const SpreadsheetImportModal: React.FC<SpreadsheetImportModalProps> = ({
  isOpen,
  entity,
  authToken,
  isGuest = false,
  onGuestImport,
  onClose,
  onImported,
}) => {
  const [parsed, setParsed] = useState<SpreadsheetParseOutput | null>(null);
  const [fileName, setFileName] = useState('');
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setParsed(null);
    setFileName('');
    setErrorMsg(null);
    setDragging(false);
  }, [isOpen, entity]);

  if (!isOpen) return null;

  const meta = ENTITY_META[entity];

  const handleFile = async (file: File) => {
    setErrorMsg(null);
    setParsing(true);
    setFileName(file.name);
    try {
      const output = await parseCatalogSpreadsheet(file, entity);
      setParsed(output);
    } catch (err) {
      setParsed(null);
      setErrorMsg(
        err instanceof Error ? err.message : 'Não foi possível ler a planilha.'
      );
    } finally {
      setParsing(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!parsed) return;
    const validRows = parsed.rows.filter((r) => r.valid).map((r) => r.data);
    if (validRows.length === 0) {
      setErrorMsg('Não há linhas válidas para importar.');
      return;
    }

    if (isGuest && onGuestImport) {
      const r = onGuestImport(validRows);
      const parts: string[] = [];
      if (r.created > 0) parts.push(`${r.created} novo(s)`);
      if (r.updated > 0) parts.push(`${r.updated} atualizado(s)`);
      if (r.skipped > 0) parts.push(`${r.skipped} ignorado(s)`);
      onImported(
        `Importação de ${meta.title} concluída (modo convidado): ${parts.join(', ') || 'nenhuma alteração'}.`
      );
      onClose();
      return;
    }

    setImporting(true);
    setErrorMsg(null);
    try {
      const response = await fetch(`/api/catalog/${entity}/import`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ rows: validRows }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        result?: BatchImportResult;
        error?: string;
      };

      if (!response.ok || !payload.result) {
        setErrorMsg(payload.error || 'Falha ao importar os registros.');
        return;
      }

      const r = payload.result;
      const parts: string[] = [];
      if (r.created > 0) parts.push(`${r.created} novo(s)`);
      if (r.updated > 0) parts.push(`${r.updated} atualizado(s)`);
      if (r.skipped > 0) parts.push(`${r.skipped} ignorado(s)`);

      onImported(
        `Importação de ${meta.title} concluída: ${parts.join(', ') || 'nenhuma alteração'}.`
      );
      onClose();
    } catch {
      setErrorMsg('Falha de conexão ao enviar o lote para o servidor.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Importar ${meta.title}`}
      className="fixed inset-0 z-50 bg-slate-950/55 flex items-center justify-center p-4 no-print"
    >
      <div className="bg-white w-full max-w-2xl rounded-xl border border-slate-200 shadow-2xl flex flex-col max-h-[88vh] overflow-hidden">
        <div className="px-5 py-3.5 bg-emerald-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-amber-400" />
            <h2 className="text-sm font-bold tracking-tight">
              Importar Planilha / CSV — {meta.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="p-1 rounded text-emerald-200 hover:text-white hover:bg-emerald-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span>{meta.columnsHint}</span>
            <button
              type="button"
              onClick={() => downloadCatalogCsvTemplate(entity)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md transition cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Baixar modelo CSV
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void handleFile(f);
            }}
            className="hidden"
          />

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              const f = e.dataTransfer.files?.[0];
              if (f) void handleFile(f);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-lg p-6 text-center cursor-pointer transition ${
              dragging
                ? 'border-emerald-700 bg-emerald-50'
                : 'border-slate-300 bg-slate-50/70 hover:border-emerald-600'
            }`}
          >
            {parsing ? (
              <div className="flex flex-col items-center gap-2 text-slate-600">
                <Loader2 className="w-6 h-6 animate-spin text-emerald-800" />
                <span className="text-xs font-medium">Lendo planilha...</span>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-1.5">
                <Upload className="w-6 h-6 text-emerald-800" />
                <div className="text-sm font-semibold text-slate-800">
                  {fileName
                    ? `Arquivo selecionado: ${fileName}`
                    : 'Clique para escolher ou arraste seu arquivo .xlsx ou .csv'}
                </div>
                <div className="text-xs text-slate-500">
                  Suporte a Excel (.xlsx) e CSV (vírgula ou ponto e vírgula) — até 500 linhas por lote
                </div>
              </div>
            )}
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {parsed && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-800 tabular-nums">
                  Pré-visualização ({parsed.totalRows}{' '}
                  {parsed.totalRows === 1 ? 'linha' : 'linhas'})
                </span>
                <div className="flex items-center gap-4 tabular-nums">
                  <span className="font-semibold text-emerald-800">
                    {parsed.validCount} válidas
                  </span>
                  {parsed.invalidCount > 0 && (
                    <span className="font-semibold text-red-700">
                      {parsed.invalidCount} com erro (serão ignoradas)
                    </span>
                  )}
                </div>
              </div>

              <div className="border border-slate-200 rounded-md max-h-60 overflow-y-auto bg-white">
                <table className="w-full text-left border-collapse bg-white/92 text-xs">
                  <thead className="bg-slate-50/95 text-slate-700 sticky top-0 z-10">
                    <tr className="border-b border-slate-200">
                      <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider w-16 border-r border-slate-200">
                        Linha
                      </th>
                      <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider border-r border-slate-200">
                        {meta.col1}
                      </th>
                      <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider border-r border-slate-200">
                        {meta.col2}
                      </th>
                      <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider w-24 border-r border-slate-200">
                        Status
                      </th>
                      <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider">
                        Validação
                      </th>
                    </tr>
                  </thead>
                  <tbody className="bg-white">
                    {parsed.rows.slice(0, 100).map((row) => (
                      <tr
                        key={row.rowNumber}
                        className={`transition-colors [&>td]:border-b [&>td]:border-slate-300/80 [&:last-child>td]:border-b-0 ${
                          row.valid
                            ? 'bg-white hover:bg-emerald-50/75'
                            : 'bg-red-50/35 hover:bg-red-50/65'
                        }`}
                      >
                        <td className="py-2 px-3 align-top border-r border-slate-100 font-mono-report text-xs font-semibold text-slate-500 tabular-nums">
                          {row.rowNumber}
                        </td>
                        <td className="py-2 px-3 align-top border-r border-slate-100 text-xs font-semibold text-slate-900">
                          {row.displayPrimary}
                        </td>
                        <td className="py-2 px-3 align-top border-r border-slate-100 text-xs text-slate-700">
                          {row.displaySecondary}
                        </td>
                        <td className="py-2 px-3 align-top border-r border-slate-100 text-xs font-medium text-slate-700">
                          {row.displayTertiary}
                        </td>
                        <td className="py-2 px-3 align-top text-xs">
                          {row.valid ? (
                            <span className="text-emerald-800 font-semibold">Pronto</span>
                          ) : (
                            <span className="text-red-700 font-semibold">{row.error}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {parsed.rows.length > 100 && (
                  <div className="px-3 py-2 text-[11px] text-slate-500 bg-slate-50 border-t border-slate-200">
                    Exibindo as primeiras 100 linhas de {parsed.rows.length}. Todas as linhas válidas serão importadas.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={importing}
            className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={importing || !parsed || parsed.validCount === 0}
            onClick={() => void handleConfirmImport()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 rounded-lg transition cursor-pointer"
          >
            {importing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Check className="w-3.5 h-3.5" />
            )}
            {importing
              ? 'Importando...'
              : parsed && parsed.validCount > 0
                ? `Concluir Importação (${parsed.validCount})`
                : 'Concluir'}
          </button>
        </div>
      </div>
    </div>
  );
};
