import React, { useEffect, useState } from 'react';
import {
  X,
  Search,
  Trash2,
  Pencil,
  Truck,
  Loader2,
  Calendar,
  User,
  RefreshCw,
  CopyPlus,
  Clock,
} from 'lucide-react';
import { ShiftReportDBRow, ShiftReportForm } from '../types/report';
import { formatDateBR, parseShiftPeriod } from '../utils/formatReport';

interface HistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLoadFull: (report: ShiftReportForm) => void;
  onLoadAsNew: (report: ShiftReportForm) => void;
  onLoadFleetsOnly: (report: ShiftReportForm) => void;
}

export const HistoryModal: React.FC<HistoryModalProps> = ({
  isOpen,
  onClose,
  onLoadFull,
  onLoadAsNew,
  onLoadFleetsOnly,
}) => {
  const [reports, setReports] = useState<ShiftReportDBRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const fetchReports = async () => {
    setLoading(true);
    setErrorMsg(null);
    setConfirmDeleteId(null);
    try {
      const response = await fetch('/api/reports');
      const contentType = response.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        setErrorMsg(
          'A rota /api/reports não retornou JSON. Verifique se o Worker e os secrets estão ativos.'
        );
        return;
      }

      const result = (await response.json().catch(() => ({}))) as {
        reports?: ShiftReportDBRow[];
        error?: string;
      };

      if (!response.ok) {
        setErrorMsg(result.error || 'Erro ao buscar histórico no servidor.');
      } else {
        setReports(Array.isArray(result.reports) ? result.reports : []);
      }
    } catch {
      setErrorMsg('Não foi possível conectar ao servidor para listar os turnos.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      void fetchReports();
    }
  }, [isOpen]);

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    setErrorMsg(null);

    try {
      const response = await fetch(`/api/reports/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      const result = (await response.json().catch(() => ({}))) as { error?: string };

      if (!response.ok) {
        setErrorMsg(`Erro ao excluir: ${result.error || response.statusText}`);
        return;
      }

      setReports((prev) => prev.filter((r) => r.id !== id));
      setConfirmDeleteId(null);
    } catch {
      setErrorMsg('Falha de rede ao excluir o relatório.');
    } finally {
      setDeletingId(null);
    }
  };

  const mapRowToForm = (row: ShiftReportDBRow): ShiftReportForm => {
    const parsed = parseShiftPeriod(row.periodo);
    const ausencias = Array.isArray(row.ausencias) ? row.ausencias : [];
    const ptsLista = Array.isArray(row.pts_lista) ? row.pts_lista : [];
    const vazamentosLista = Array.isArray(row.vazamentos_lista)
      ? row.vazamentos_lista
      : [];

    return {
      id: row.id,
      numeroRegistro: row.numero_registro,
      periodo: row.periodo,
      turno: parsed.turno,
      horarioTurno: parsed.horarioTurno,
      supervisao: row.supervisao || '',
      editorLt: row.editor_lt || '',
      editor: row.editor || '',
      dataTurno: row.data_turno,
      ausencia: ausencias.length > 0 ? 'sim' : (row.ausencia ?? 'nao'),
      ausencias,
      tevePts: ptsLista.length > 0 ? 'sim' : (row.teve_pts ?? 'nao'),
      ptsLista,
      vazamentoJet:
        vazamentosLista.length > 0 ? 'sim' : (row.vazamento_jet ?? 'nao'),
      vazamentosLista,
      frotasForaServico: Array.isArray(row.frotas_fora_servico)
        ? row.frotas_fora_servico
        : [],
      frotasHibernacao: Array.isArray(row.frotas_hibernacao)
        ? row.frotas_hibernacao
        : [],
      frotasLiberadas: Array.isArray(row.frotas_liberadas)
        ? row.frotas_liberadas
        : [],
      observacoesExtra: row.observacoes_extra || '',
    };
  };

  const formatCreatedTime = (iso: string): string => {
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) return '';
    return parsed.toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  if (!isOpen) return null;

  const filtered = reports.filter((r) => {
    const q = searchTerm.toLowerCase().trim();
    if (!q) return true;
    const registroStr = r.numero_registro ? `#${r.numero_registro}` : '';
    return (
      registroStr.includes(q) ||
      r.periodo.toLowerCase().includes(q) ||
      formatDateBR(r.data_turno).includes(q) ||
      (r.editor_lt || '').toLowerCase().includes(q) ||
      (r.supervisao || '').toLowerCase().includes(q) ||
      (r.editor || '').toLowerCase().includes(q) ||
      (r.observacoes_extra || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 no-print">
      <div className="bg-white w-full max-w-3xl rounded-2xl shadow-2xl border border-slate-200 flex flex-col max-h-[88vh]">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Histórico de Turnos ({reports.length})
            </h2>
            <p className="text-xs text-slate-500">
              Todos os registros ficam preservados individualmente. Importe frotas, duplique como novo ou edite um registro específico.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void fetchReports()}
              className="p-2 text-slate-500 hover:text-emerald-700 hover:bg-slate-100 rounded-lg transition cursor-pointer"
              title="Atualizar lista"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="px-6 py-3 bg-slate-50 border-b border-slate-200">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filtrar por #registro, data, turno, LT, supervisão, editor ou ocorrência..."
              className="w-full pl-9 pr-4 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-3">
          {errorMsg && (
            <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
              {errorMsg}
            </div>
          )}

          {loading ? (
            <div className="flex flex-col items-center justify-center py-12 text-slate-500">
              <Loader2 className="w-8 h-8 animate-spin text-emerald-700 mb-2" />
              <span className="text-sm">Sincronizando relatórios via servidor...</span>
            </div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-12 text-slate-400 text-sm">
              Nenhum relatório encontrado no banco de dados.
            </div>
          ) : (
            filtered.map((row) => {
              const createdTime = formatCreatedTime(row.created_at);
              const isConfirmingDelete = confirmDeleteId === row.id;

              return (
                <div
                  key={row.id}
                  className="border border-slate-200 rounded-xl p-4 hover:border-emerald-400 transition bg-white shadow-2xs"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {row.numero_registro !== undefined && (
                          <span className="text-xs font-mono-report font-bold px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-200">
                            #{row.numero_registro}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-md bg-emerald-900 text-white">
                          <Calendar className="w-3 h-3" />
                          {formatDateBR(row.data_turno)}
                        </span>
                        <span className="text-xs font-semibold text-slate-700 bg-slate-100 px-2.5 py-0.5 rounded-md">
                          {row.periodo}
                        </span>
                        {createdTime && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                            <Clock className="w-3 h-3" />
                            {createdTime}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 pt-1">
                        <span className="inline-flex items-center gap-1">
                          <User className="w-3.5 h-3.5 text-slate-400" />
                          LT: <strong>{row.editor_lt || 'Não informado'}</strong>
                        </span>
                        <span>
                          Fora de serviço:{' '}
                          <strong>{row.frotas_fora_servico?.length || 0}</strong>
                        </span>
                        <span>
                          Hibernação:{' '}
                          <strong>{row.frotas_hibernacao?.length || 0}</strong>
                        </span>
                        <span>
                          Liberado:{' '}
                          <strong>{row.frotas_liberadas?.length || 0}</strong>
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          onLoadFleetsOnly(mapRowToForm(row));
                          onClose();
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 rounded-lg transition cursor-pointer"
                        title="Mantém data/turno atuais e importa apenas a lista de frotas"
                      >
                        <Truck className="w-3.5 h-3.5" />
                        Só Frotas
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onLoadAsNew(mapRowToForm(row));
                          onClose();
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 rounded-lg transition cursor-pointer"
                        title="Copia todos os dados para criar um novo registro sem alterar este"
                      >
                        <CopyPlus className="w-3.5 h-3.5" />
                        Usar Base
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onLoadFull(mapRowToForm(row));
                          onClose();
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg transition cursor-pointer"
                        title="Abre este registro específico para edição"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Editar
                      </button>

                      {isConfirmingDelete ? (
                        <div className="flex items-center gap-1 bg-red-50 border border-red-200 rounded-lg px-2 py-1">
                          <button
                            type="button"
                            disabled={deletingId === row.id}
                            onClick={() => void handleDelete(row.id)}
                            className="text-xs font-bold text-white bg-red-600 hover:bg-red-700 px-2 py-0.5 rounded cursor-pointer disabled:opacity-60"
                          >
                            {deletingId === row.id ? '...' : 'Confirmar'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="text-xs text-slate-600 hover:text-slate-900 px-1 cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(row.id)}
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition cursor-pointer"
                          title="Excluir registro"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
