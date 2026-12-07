import React, { useRef, useState } from 'react';
import { Plus, Trash2, Edit2, Check, X, ChevronDown, Clock } from 'lucide-react';
import { JetLeakItem } from '../types/report';
import { getJetLeakLocationDetailLabel } from '../utils/formatReport';

interface JetLeakListManagerProps {
  items: JetLeakItem[];
  onChange: (updated: JetLeakItem[]) => void;
}

function formatFleetCodeMask(raw: string): string {
  const upper = raw.toUpperCase();
  let letters = '';
  let digits = '';
  for (const ch of upper) {
    if (letters.length < 3) {
      if (/[A-Z]/.test(ch)) {
        letters += ch;
      }
    } else if (digits.length < 4) {
      if (/[0-9]/.test(ch)) {
        digits += ch;
      }
    }
  }
  return digits.length > 0 ? `${letters}-${digits}` : letters;
}

function parseMantasCount(raw: string): { usouMantas: boolean; qtdMantas: string } {
  const digitsOnly = raw.replace(/\D/g, '');
  const count = parseInt(digitsOnly, 10);
  if (!digitsOnly || Number.isNaN(count) || count <= 0) {
    return { usouMantas: false, qtdMantas: '' };
  }
  return { usouMantas: true, qtdMantas: String(count) };
}

export const JetLeakListManager: React.FC<JetLeakListManagerProps> = ({
  items,
  onChange,
}) => {
  const [local, setLocal] = useState('Ilha');
  const [detalheLocal, setDetalheLocal] = useState('');
  const [frota, setFrota] = useState('');
  const [operador, setOperador] = useState('');
  const [qtdMantas, setQtdMantas] = useState('');
  const [horaFato, setHoraFato] = useState('');
  const [showObservacoes, setShowObservacoes] = useState(false);
  const [observacoes, setObservacoes] = useState('');

  const timeInputRef = useRef<HTMLInputElement | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLocal, setEditLocal] = useState('Ilha');
  const [editDetalheLocal, setEditDetalheLocal] = useState('');
  const [editFrota, setEditFrota] = useState('');
  const [editOperador, setEditOperador] = useState('');
  const [editQtdMantas, setEditQtdMantas] = useState('');
  const [editHoraFato, setEditHoraFato] = useState('');
  const [editObservacoes, setEditObservacoes] = useState('');

  const parsedMantas = parseMantasCount(qtdMantas);

  const canAdd = Boolean(
    detalheLocal.trim() ||
      frota.trim() ||
      operador.trim() ||
      horaFato.trim() ||
      parsedMantas.usouMantas ||
      observacoes.trim()
  );

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canAdd) return;

    const mantas = parseMantasCount(qtdMantas);

    const newItem: JetLeakItem = {
      id: crypto.randomUUID(),
      local: local || 'Ilha',
      detalheLocal: detalheLocal.trim(),
      frota: frota.trim(),
      operador: operador.trim(),
      usouMantas: mantas.usouMantas,
      qtdMantas: mantas.qtdMantas,
      horaFato: horaFato.trim(),
      observacoes: showObservacoes ? observacoes.trim() : '',
    };

    onChange([...items, newItem]);
    setLocal('Ilha');
    setDetalheLocal('');
    setFrota('');
    setOperador('');
    setQtdMantas('');
    setHoraFato('');
    setShowObservacoes(false);
    setObservacoes('');
  };

  const handleRemove = (id: string) => {
    onChange(items.filter((item) => item.id !== id));
  };

  const startEdit = (item: JetLeakItem) => {
    setEditingId(item.id);
    setEditLocal(item.local || 'Ilha');
    setEditDetalheLocal(item.detalheLocal ?? '');
    setEditFrota(item.frota ?? '');
    setEditOperador(item.operador ?? '');
    setEditQtdMantas(item.usouMantas && item.qtdMantas ? item.qtdMantas : '');
    setEditHoraFato(item.horaFato ?? '');
    setEditObservacoes(item.observacoes ?? '');
  };

  const saveEdit = (id: string) => {
    const mantas = parseMantasCount(editQtdMantas);

    onChange(
      items.map((item) =>
        item.id === id
          ? {
              ...item,
              local: editLocal || 'Ilha',
              detalheLocal: editDetalheLocal.trim(),
              frota: editFrota.trim(),
              operador: editOperador.trim(),
              usouMantas: mantas.usouMantas,
              qtdMantas: mantas.qtdMantas,
              horaFato: editHoraFato.trim(),
              observacoes: editObservacoes.trim(),
            }
          : item
      )
    );
    setEditingId(null);
  };

  return (
    <div className="space-y-3">
      {items.length > 0 && (
        <div className="rounded-xl bg-white overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-50">
              <tr className="border-b border-slate-200">
                <th className="py-2.5 pl-3.5 pr-3 text-xs font-semibold text-slate-600 whitespace-nowrap">
                  Local
                </th>
                <th className="py-2.5 px-3 text-xs font-semibold text-slate-600 whitespace-nowrap">
                  Frota
                </th>
                <th className="py-2.5 px-3 text-xs font-semibold text-slate-600 whitespace-nowrap">
                  Operador
                </th>
                <th className="py-2.5 px-3 text-xs font-semibold text-slate-600 whitespace-nowrap">
                  Mantas
                </th>
                <th className="py-2.5 px-3 text-xs font-semibold text-slate-600 whitespace-nowrap">
                  Hr. Fato
                </th>
                <th className="py-2.5 pl-2 pr-3 w-16" aria-label="Ações" />
              </tr>
            </thead>
            <tbody>
              {items.map((item) => {
                if (editingId === item.id) {
                  return (
                    <tr key={item.id}>
                      <td
                        colSpan={6}
                        className="p-3.5 bg-emerald-50/45 border-y border-emerald-200"
                      >
                        <div className="space-y-3">
                          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                            <div className="min-w-0">
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                Local
                              </label>
                              <div className="relative">
                                <select
                                  value={editLocal}
                                  onChange={(e) => setEditLocal(e.target.value)}
                                  className="w-full appearance-none pl-2.5 pr-7 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600 cursor-pointer"
                                >
                                  <option value="Ilha">Ilha</option>
                                  <option value="Pátio">Pátio</option>
                                  <option value="Outros">Outros</option>
                                  {editLocal &&
                                    !['Ilha', 'Pátio', 'Outros'].includes(editLocal) && (
                                      <option value={editLocal}>{editLocal}</option>
                                    )}
                                </select>
                                <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
                              </div>
                            </div>

                            <div className="min-w-0">
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1 truncate">
                                {getJetLeakLocationDetailLabel(editLocal)}
                              </label>
                              <input
                                type="text"
                                maxLength={8}
                                value={editDetalheLocal}
                                onChange={(e) => setEditDetalheLocal(e.target.value)}
                                placeholder={getJetLeakLocationDetailLabel(editLocal)}
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                              />
                            </div>

                            <div className="min-w-0">
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                Frota
                              </label>
                              <input
                                type="text"
                                maxLength={8}
                                value={editFrota}
                                onChange={(e) =>
                                  setEditFrota(formatFleetCodeMask(e.target.value))
                                }
                                placeholder="SRV-2122"
                                className="w-full px-2.5 py-1.5 text-xs font-mono-report uppercase border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                              />
                            </div>

                            <div className="min-w-0">
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                Operador
                              </label>
                              <input
                                type="text"
                                maxLength={15}
                                value={editOperador}
                                onChange={(e) => setEditOperador(e.target.value)}
                                placeholder="Operador"
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                              />
                            </div>

                            <div className="min-w-0">
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                Mantas
                              </label>
                              <input
                                type="text"
                                inputMode="numeric"
                                maxLength={4}
                                value={editQtdMantas}
                                onChange={(e) =>
                                  setEditQtdMantas(e.target.value.replace(/\D/g, ''))
                                }
                                placeholder="0"
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                              />
                            </div>

                            <div className="min-w-0">
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                Hr. Fato
                              </label>
                              <input
                                type="time"
                                value={editHoraFato}
                                onChange={(e) => setEditHoraFato(e.target.value)}
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                              />
                            </div>
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Observações (opcional)
                            </label>
                            <textarea
                              rows={2}
                              value={editObservacoes}
                              onChange={(e) => setEditObservacoes(e.target.value)}
                              placeholder="Observações sobre o vazamento (opcional)..."
                              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                            />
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
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition cursor-pointer"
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
                  <React.Fragment key={item.id}>
                    <tr className="text-sm align-middle">
                      <td className="py-2.5 pl-3.5 pr-3 text-slate-900 whitespace-nowrap">
                        <span className="font-semibold">{item.local}</span>
                        {item.detalheLocal ? (
                          <span className="text-slate-600"> — {item.detalheLocal}</span>
                        ) : null}
                      </td>
                      <td className="py-2.5 px-3 font-mono-report font-semibold text-slate-800 whitespace-nowrap">
                        {item.frota || (
                          <span className="text-slate-400 font-sans font-normal">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700">
                        {item.operador || <span className="text-slate-400">—</span>}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                        {item.usouMantas && item.qtdMantas ? (
                          <span className="font-medium text-slate-800">{item.qtdMantas}</span>
                        ) : (
                          <span className="text-slate-400">0</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {item.horaFato ? (
                          <span className="inline-flex items-center gap-1.5 text-slate-800 font-medium">
                            <span>{item.horaFato}</span>
                            <Clock className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-2.5 pl-2 pr-3">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => startEdit(item)}
                            className="p-1.5 text-slate-500 hover:text-emerald-700 hover:bg-slate-200/70 rounded transition cursor-pointer"
                            title="Editar"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemove(item.id)}
                            className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded transition cursor-pointer"
                            title="Remover"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                    {item.observacoes ? (
                      <tr>
                        <td
                          colSpan={6}
                          className="pb-3 pt-0.5 px-3.5 text-xs text-slate-700"
                        >
                          <div className="rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2">
                            <span className="block font-semibold text-slate-500 mb-0.5">
                              Obs.:
                            </span>
                            <p className="whitespace-pre-wrap break-words leading-relaxed text-slate-700">
                              {item.observacoes}
                            </p>
                          </div>
                        </td>
                      </tr>
                    ) : null}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <form
        id="jet-leak-add-form"
        onSubmit={handleAdd}
        className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
      >
        <div className="flex flex-col sm:flex-row sm:flex-wrap lg:flex-nowrap sm:items-end gap-2">
          <div className="w-full sm:w-auto shrink-0">
            <label
              htmlFor="vazamento-local-select"
              className="block text-xs font-semibold text-slate-600 mb-1 whitespace-nowrap"
            >
              Local
            </label>
            <div className="relative inline-block w-full sm:w-auto">
              <select
                id="vazamento-local-select"
                value={local}
                onChange={(e) => setLocal(e.target.value)}
                className="w-full sm:w-auto appearance-none pl-2.5 pr-7 py-2 text-sm font-medium bg-white text-slate-800 border border-slate-300 rounded-lg hover:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-600 cursor-pointer transition"
              >
                <option value="Ilha">Ilha</option>
                <option value="Pátio">Pátio</option>
                <option value="Outros">Outros</option>
              </select>
              <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
            </div>
          </div>

          <div className="w-full sm:w-auto shrink-0">
            <label className="block text-xs font-semibold text-slate-600 mb-1 whitespace-nowrap">
              {getJetLeakLocationDetailLabel(local)}
            </label>
            <input
              type="text"
              maxLength={8}
              value={detalheLocal}
              onChange={(e) => setDetalheLocal(e.target.value)}
              className="w-full sm:w-[10.5ch] px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          <div className="w-full sm:w-auto shrink-0">
            <label className="block text-xs font-semibold text-slate-600 mb-1 whitespace-nowrap">
              Frota
            </label>
            <input
              type="text"
              value={frota}
              maxLength={8}
              placeholder="SRV-2122"
              onChange={(e) => setFrota(formatFleetCodeMask(e.target.value))}
              className="w-full sm:w-[11ch] px-2.5 py-2 text-sm font-mono-report uppercase bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          <div className="w-full sm:w-auto lg:flex-1 lg:min-w-[11ch] lg:max-w-[18ch]">
            <label className="block text-xs font-semibold text-slate-600 mb-1 whitespace-nowrap">
              Operador
            </label>
            <input
              type="text"
              maxLength={15}
              value={operador}
              onChange={(e) => setOperador(e.target.value)}
              className="w-full sm:w-[17.5ch] lg:w-full px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          <div className="w-full sm:w-auto shrink-0">
            <label className="block text-xs font-semibold text-slate-600 mb-1 whitespace-nowrap">
              Mantas
            </label>
            <input
              type="text"
              inputMode="numeric"
              maxLength={4}
              placeholder="0"
              value={qtdMantas}
              onChange={(e) => setQtdMantas(e.target.value.replace(/\D/g, ''))}
              className="w-full sm:w-[6.5ch] px-2 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          <div className="w-full sm:w-auto shrink-0">
            <label className="block text-xs font-semibold text-slate-600 mb-1 whitespace-nowrap">
              Hr. Fato
            </label>
            <div className="relative inline-flex items-center w-full sm:w-auto">
              <button
                type="button"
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
                aria-label="Selecionar hora do fato"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-emerald-700 hover:text-emerald-900 cursor-pointer transition"
              >
                <Clock className="w-4 h-4" />
              </button>
              <input
                ref={timeInputRef}
                type="time"
                value={horaFato}
                onChange={(e) => setHoraFato(e.target.value)}
                className="w-full sm:w-auto pl-2.5 pr-8 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 [&::-webkit-calendar-picker-indicator]:hidden"
              />
            </div>
          </div>

          <div className="w-full sm:w-auto shrink-0">
            <button
              type="button"
              aria-pressed={showObservacoes}
              onClick={() => {
                const next = !showObservacoes;
                setShowObservacoes(next);
                if (!next) {
                  setObservacoes('');
                }
              }}
              className={`w-full sm:w-auto inline-flex items-center justify-center px-3 py-2 rounded-lg border text-sm font-medium transition cursor-pointer whitespace-nowrap ${
                showObservacoes
                  ? 'bg-emerald-700 border-emerald-700 text-white hover:bg-emerald-800'
                  : 'bg-white border-slate-300 text-slate-700 hover:border-emerald-500'
              }`}
            >
              Observações
            </button>
          </div>
        </div>

        {showObservacoes && (
          <div>
            <textarea
              rows={3}
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              placeholder="Descreva as observações sobre este vazamento..."
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>
        )}
      </form>

      <div className="flex justify-end">
        <button
          type="submit"
          form="jet-leak-add-form"
          disabled={!canAdd}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-slate-800 hover:bg-slate-900 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-semibold rounded-lg transition cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Adicionar registro
        </button>
      </div>
    </div>
  );
};
