import React, { useRef, useState } from 'react';
import { BrushCleaning, Plus, Trash2, Edit2, Check, X, Clock, ChevronDown } from 'lucide-react';
import { AbsenceItem, AbsenceReasonType } from '../types/report';
import { SmartCombobox, type SmartComboboxOption } from './SmartCombobox';

interface AbsenceListManagerProps {
  items: AbsenceItem[];
  onChange: (updated: AbsenceItem[]) => void;
  collaboratorOptions?: SmartComboboxOption[];
}

const REASON_OPTIONS: {
  value: AbsenceReasonType;
  label: string;
  textClass: string;
}[] = [
  {
    value: 'sem_justificativa',
    label: 'Não Justificado',
    textClass: 'text-red-700',
  },
  {
    value: 'atestado',
    label: 'Justificada',
    textClass: 'text-sky-700',
  },
  {
    value: 'saida_turno',
    label: 'Durante Turno',
    textClass: 'text-amber-700',
  },
];

function getReasonMeta(motivo: AbsenceReasonType) {
  return (
    REASON_OPTIONS.find((opt) => opt.value === motivo) ?? REASON_OPTIONS[0]
  );
}

export const AbsenceListManager: React.FC<AbsenceListManagerProps> = ({
  items,
  onChange,
  collaboratorOptions = [],
}) => {
  const [nome, setNome] = useState('');
  const [motivo, setMotivo] = useState<AbsenceReasonType>('sem_justificativa');
  const [horarioSaida, setHorarioSaida] = useState('');
  const [observacao, setObservacao] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const timeInputRef = useRef<HTMLInputElement | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editNome, setEditNome] = useState('');
  const [editMotivo, setEditMotivo] = useState<AbsenceReasonType>('sem_justificativa');
  const [editHorarioSaida, setEditHorarioSaida] = useState('');
  const [editObservacao, setEditObservacao] = useState('');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNome = nome.trim();
    if (!cleanNome) return;

    const newItem: AbsenceItem = {
      id: crypto.randomUUID(),
      nome: cleanNome,
      motivo,
      horarioSaida: motivo === 'saida_turno' ? horarioSaida.trim() : '',
      observacao: observacao.trim(),
    };

    onChange([...items, newItem]);
    setNome('');
    setMotivo('sem_justificativa');
    setHorarioSaida('');
    setObservacao('');
    setShowAddForm(false);
  };

  const hasDraftValues = Boolean(
    nome.trim() ||
      observacao.trim() ||
      horarioSaida.trim() ||
      motivo !== 'sem_justificativa'
  );

  const handleClearForm = () => {
    if (hasDraftValues) {
      setNome('');
      setMotivo('sem_justificativa');
      setHorarioSaida('');
      setObservacao('');
      return;
    }
    setShowAddForm(false);
  };

  const handleRemove = (id: string) => {
    onChange(items.filter((item) => item.id !== id));
  };

  const startEdit = (item: AbsenceItem) => {
    setEditingId(item.id);
    setEditNome(item.nome);
    setEditMotivo(item.motivo);
    setEditHorarioSaida(item.horarioSaida ?? '');
    setEditObservacao(item.observacao ?? '');
  };

  const saveEdit = (id: string) => {
    const cleanNome = editNome.trim();
    if (!cleanNome) return;

    onChange(
      items.map((item) =>
        item.id === id
          ? {
              ...item,
              nome: cleanNome,
              motivo: editMotivo,
              horarioSaida:
                editMotivo === 'saida_turno' ? editHorarioSaida.trim() : '',
              observacao: editObservacao.trim(),
            }
          : item
      )
    );
    setEditingId(null);
  };

  return (
    <div className="space-y-3 pt-1 border-t border-slate-100">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-slate-600">
          Registro de ausências
        </span>
      </div>

      {items.length > 0 && (
        <div className="border border-slate-200 rounded-md bg-white overflow-x-auto">
          <table className="w-full text-left border-collapse bg-white/92">
            <thead className="bg-slate-50/80 text-slate-700">
              <tr className="border-b border-slate-200">
                <th className="py-2.5 pl-3.5 pr-3 text-[11px] font-semibold uppercase tracking-wider border-r border-slate-200 whitespace-nowrap">
                  Nome do colaborador
                </th>
                <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider border-r border-slate-200 whitespace-nowrap">
                  Ausência
                </th>
                <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider border-r border-slate-200 whitespace-nowrap">
                  Motivo
                </th>
                <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider border-r border-slate-200 whitespace-nowrap">
                  Hr. de Saída
                </th>
                <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-center w-24">
                  Ações
                </th>
              </tr>
            </thead>
            <tbody className="bg-white">
              {items.map((item) => {
                const meta = getReasonMeta(item.motivo);
                if (editingId === item.id) {
                  return (
                    <tr key={item.id}>
                      <td
                        colSpan={5}
                        className="p-3.5 bg-emerald-50/45 border-y border-emerald-200"
                      >
                        <div className="space-y-3">
                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                            <div className="sm:col-span-4 min-w-0">
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                Nome do colaborador
                              </label>
                              <SmartCombobox
                                mode="person"
                                showChevron
                                value={editNome}
                                onChange={setEditNome}
                                options={collaboratorOptions}
                                placeholder="Nome de Guerra"
                                emptyHint="Nenhuma pessoa cadastrada em Gerenciar."
                                inputClassName="w-full px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                              />
                            </div>

                            <div className="sm:col-span-3 min-w-0">
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                Ausência
                              </label>
                              <div className="relative">
                                <select
                                  value={editMotivo}
                                  onChange={(e) => {
                                    const next = e.target.value as AbsenceReasonType;
                                    setEditMotivo(next);
                                    if (next !== 'saida_turno') {
                                      setEditHorarioSaida('');
                                    }
                                  }}
                                  className="w-full appearance-none pl-2.5 pr-7 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600 cursor-pointer"
                                >
                                  {REASON_OPTIONS.map((opt) => (
                                    <option key={opt.value} value={opt.value}>
                                      {opt.label}
                                    </option>
                                  ))}
                                </select>
                                <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
                              </div>
                            </div>

                            <div className="sm:col-span-3 min-w-0">
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                Motivo
                              </label>
                              <input
                                type="text"
                                value={editObservacao}
                                onChange={(e) => setEditObservacao(e.target.value)}
                                maxLength={30}
                                placeholder="Motivo"
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                              />
                            </div>

                            <div className="sm:col-span-2 min-w-0">
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                Hr. de Saída
                              </label>
                              <input
                                type="time"
                                value={editMotivo === 'saida_turno' ? editHorarioSaida : ''}
                                onChange={(e) => setEditHorarioSaida(e.target.value)}
                                disabled={editMotivo !== 'saida_turno'}
                                aria-label="Hr. de Saída"
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600 disabled:bg-slate-100 disabled:text-slate-400 disabled:border-slate-200 disabled:cursor-not-allowed"
                              />
                            </div>
                          </div>

                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition cursor-pointer"
                              title="Cancelar"
                            >
                              <X className="w-3.5 h-3.5" />
                              Cancelar
                            </button>
                            <button
                              type="button"
                              onClick={() => saveEdit(item.id)}
                              disabled={!editNome.trim()}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition cursor-pointer"
                              title="Salvar edição"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Salvar
                            </button>
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                }

                return (
                  <tr
                    key={item.id}
                    className="transition-colors [&>td]:border-b [&>td]:border-slate-300/80 [&:last-child>td]:border-b-0 bg-white hover:bg-emerald-50/75"
                  >
                    <td className="py-2.5 pl-3.5 pr-3 align-top border-r border-slate-100 text-xs font-semibold text-slate-900">
                      {item.nome}
                    </td>
                    <td
                      className={`py-2.5 px-3 align-top border-r border-slate-100 text-xs font-semibold whitespace-nowrap ${meta.textClass}`}
                    >
                      {meta.label}
                    </td>
                    <td className="py-2.5 px-3 align-top border-r border-slate-100 text-xs text-slate-700">
                      {item.observacao ? (
                        item.observacao
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 align-top border-r border-slate-100 text-xs tabular-nums whitespace-nowrap">
                      {item.motivo === 'saida_turno' && item.horarioSaida ? (
                        <span className="inline-flex items-center gap-1.5 text-slate-800 font-semibold">
                          <span>{item.horarioSaida}</span>
                          <Clock className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                        </span>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                    <td className="p-0 h-px align-top whitespace-nowrap cursor-default border-l border-slate-200">
                      <div className="flex items-stretch h-full w-full divide-x divide-white/25">
                        <button
                          type="button"
                          onClick={() => startEdit(item)}
                          aria-label="Editar"
                          title="Editar"
                          className="flex-1 min-w-[36px] px-2 inline-flex items-center justify-center bg-yellow-400 hover:bg-yellow-500 text-slate-900 transition-colors cursor-pointer"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemove(item.id)}
                          aria-label="Remover"
                          title="Remover"
                          className="flex-1 min-w-[36px] px-2 inline-flex items-center justify-center bg-red-600 hover:bg-red-700 text-white transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {showAddForm ? (
        <div className="flex flex-col sm:flex-row sm:items-stretch gap-2">
          <form
            id="absence-add-form"
            onSubmit={handleAdd}
            className="flex-1 min-w-0 p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
          >
          <div className="flex flex-col sm:flex-row sm:items-end gap-2">
            <div className="flex-1 min-w-0">
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Nome do colaborador
              </label>
              <SmartCombobox
                mode="person"
                showChevron
                value={nome}
                onChange={setNome}
                options={collaboratorOptions}
                placeholder="Nome de Guerra"
                emptyHint="Nenhuma pessoa cadastrada em Gerenciar."
                inputClassName="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div className="w-full sm:w-auto shrink-0">
              <label
                htmlFor="absence-reason-select"
                className="block text-xs font-semibold text-slate-600 mb-1 whitespace-nowrap"
              >
                Ausência
              </label>
              <div className="relative inline-block w-full sm:w-auto">
                <select
                  id="absence-reason-select"
                  value={motivo}
                  onChange={(e) => {
                    const next = e.target.value as AbsenceReasonType;
                    setMotivo(next);
                    if (next !== 'saida_turno') {
                      setHorarioSaida('');
                    }
                  }}
                  className="w-full sm:w-auto appearance-none pl-3 pr-8 py-2 text-sm font-medium bg-white text-slate-800 border border-slate-300 rounded-lg hover:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-600 cursor-pointer transition"
                >
                  {REASON_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
              </div>
            </div>

            <div className="flex-1 min-w-0">
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Motivo
              </label>
              <input
                type="text"
                value={observacao}
                onChange={(e) => setObservacao(e.target.value)}
                maxLength={30}
                placeholder="Motivo"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div className="w-full sm:w-auto shrink-0">
              <label className="block text-xs font-semibold text-slate-600 mb-1 whitespace-nowrap">
                Hr. de Saída
              </label>
              <div className="relative inline-flex items-center w-full sm:w-auto">
                <button
                  type="button"
                  disabled={motivo !== 'saida_turno'}
                  onClick={() => {
                    const input = timeInputRef.current;
                    if (!input) return;
                    input.focus();
                    try {
                      input.showPicker?.();
                    } catch {
                      // Fallback to standard focus when showPicker is unavailable
                    }
                  }}
                  aria-label="Selecionar horário de saída"
                  className={`absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded transition ${
                    motivo === 'saida_turno'
                      ? 'text-emerald-700 hover:text-emerald-900 cursor-pointer'
                      : 'text-slate-400 cursor-not-allowed'
                  }`}
                >
                  <Clock className="w-4 h-4" />
                </button>
                <input
                  ref={timeInputRef}
                  type="time"
                  value={motivo === 'saida_turno' ? horarioSaida : ''}
                  onChange={(e) => setHorarioSaida(e.target.value)}
                  disabled={motivo !== 'saida_turno'}
                  className="w-full sm:w-auto pl-2.5 pr-9 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 disabled:bg-slate-100 disabled:text-slate-400 disabled:border-slate-200 disabled:cursor-not-allowed [&::-webkit-calendar-picker-indicator]:hidden"
                />
              </div>
            </div>
          </div>
        </form>

        <div className="flex sm:flex-col items-center justify-end sm:justify-start gap-1.5 shrink-0">
          <button
            type="submit"
            form="absence-add-form"
            disabled={!nome.trim()}
            title="Concluir e adicionar colaborador"
            aria-label="Concluir e adicionar colaborador"
            className="flex-1 sm:flex-none inline-flex items-center justify-center w-full sm:w-10 h-10 bg-emerald-800 hover:bg-emerald-900 disabled:opacity-45 disabled:cursor-not-allowed text-white rounded-lg transition cursor-pointer shadow-2xs"
          >
            <Check className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleClearForm}
            title={hasDraftValues ? 'Limpar campos' : 'Fechar formulário'}
            aria-label={hasDraftValues ? 'Limpar campos' : 'Fechar formulário'}
            className="flex-1 sm:flex-none inline-flex items-center justify-center w-full sm:w-10 h-10 bg-white hover:bg-red-50 text-slate-600 hover:text-red-700 border border-slate-300 hover:border-red-300 rounded-lg transition cursor-pointer"
          >
            <BrushCleaning className="w-4 h-4" />
          </button>
        </div>
      </div>
      ) : (
        <div>
          <button
            type="button"
            onClick={() => setShowAddForm(true)}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-sm font-semibold transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Registro
          </button>
        </div>
      )}
    </div>
  );
};
