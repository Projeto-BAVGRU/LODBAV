import React, { useState } from 'react';
import { BrushCleaning, Plus, Trash2, Edit2, Check, X } from 'lucide-react';
import { WorkPermitItem } from '../types/report';
import { SmartCombobox, type SmartComboboxOption } from './SmartCombobox';

interface WorkPermitListManagerProps {
  items: WorkPermitItem[];
  onChange: (updated: WorkPermitItem[]) => void;
  issuerOptions?: SmartComboboxOption[];
}

export const WorkPermitListManager: React.FC<WorkPermitListManagerProps> = ({
  items,
  onChange,
  issuerOptions = [],
}) => {
  const [numero, setNumero] = useState('');
  const [local, setLocal] = useState('');
  const [descricao, setDescricao] = useState('');
  const [emissor, setEmissor] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editNumero, setEditNumero] = useState('');
  const [editLocal, setEditLocal] = useState('');
  const [editDescricao, setEditDescricao] = useState('');
  const [editEmissor, setEditEmissor] = useState('');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNumero = numero.trim();
    if (!cleanNumero) return;

    const newItem: WorkPermitItem = {
      id: crypto.randomUUID(),
      numero: cleanNumero,
      local: local.trim(),
      descricao: descricao.trim(),
      emissor: emissor.trim(),
    };

    onChange([...items, newItem]);
    setNumero('');
    setLocal('');
    setDescricao('');
    setEmissor('');
    setShowAddForm(false);
  };

  const hasDraftValues = Boolean(
    numero.trim() || local.trim() || descricao.trim() || emissor.trim()
  );

  const handleClearForm = () => {
    if (hasDraftValues) {
      setNumero('');
      setLocal('');
      setDescricao('');
      setEmissor('');
      return;
    }
    setShowAddForm(false);
  };

  const handleRemove = (id: string) => {
    onChange(items.filter((item) => item.id !== id));
  };

  const startEdit = (item: WorkPermitItem) => {
    setEditingId(item.id);
    setEditNumero(item.numero);
    setEditLocal(item.local ?? '');
    setEditDescricao(item.descricao ?? '');
    setEditEmissor(item.emissor ?? '');
  };

  const saveEdit = (id: string) => {
    const cleanNumero = editNumero.trim();
    if (!cleanNumero) return;

    onChange(
      items.map((item) =>
        item.id === id
          ? {
              ...item,
              numero: cleanNumero,
              local: editLocal.trim(),
              descricao: editDescricao.trim(),
              emissor: editEmissor.trim(),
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
          Registro de PT&apos;s
        </span>
      </div>

      {items.length > 0 && (
        <div className="border border-slate-200 rounded-md bg-white overflow-x-auto">
          <table className="w-full text-left border-collapse bg-white/92">
            <thead className="bg-slate-50/80 text-slate-700">
              <tr className="border-b border-slate-200">
                <th className="py-2.5 pl-3.5 pr-3 text-[11px] font-semibold uppercase tracking-wider border-r border-slate-200 whitespace-nowrap">
                  Nº da PT
                </th>
                <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider border-r border-slate-200 whitespace-nowrap">
                  Local
                </th>
                <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider border-r border-slate-200 whitespace-nowrap">
                  Serviço / Descrição
                </th>
                <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider border-r border-slate-200 whitespace-nowrap">
                  Emissor
                </th>
                <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-center w-24">
                  Ações
                </th>
              </tr>
            </thead>
            <tbody className="bg-white">
              {items.map((item) => {
                if (editingId === item.id) {
                  return (
                    <tr key={item.id}>
                      <td
                        colSpan={5}
                        className="p-3.5 bg-emerald-50/45 border-y border-emerald-200"
                      >
                        <div className="space-y-3">
                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                            <div className="sm:col-span-2 min-w-0">
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                Nº da PT
                              </label>
                              <input
                                type="text"
                                value={editNumero}
                                onChange={(e) => setEditNumero(e.target.value)}
                                placeholder="Nº da PT"
                                className="w-full px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                              />
                            </div>

                            <div className="sm:col-span-3 min-w-0">
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                Local
                              </label>
                              <input
                                type="text"
                                value={editLocal}
                                onChange={(e) => setEditLocal(e.target.value)}
                                placeholder="Local"
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                              />
                            </div>

                            <div className="sm:col-span-4 min-w-0">
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                Serviço / Descrição
                              </label>
                              <input
                                type="text"
                                value={editDescricao}
                                onChange={(e) => setEditDescricao(e.target.value)}
                                maxLength={40}
                                placeholder="Serviço / Descrição"
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                              />
                            </div>

                            <div className="sm:col-span-3 min-w-0">
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                Emissor
                              </label>
                              <SmartCombobox
                                mode="person"
                                showChevron
                                value={editEmissor}
                                onChange={setEditEmissor}
                                options={issuerOptions}
                                placeholder="Emissor"
                                emptyHint="Nenhuma pessoa cadastrada em Gerenciar."
                                inputClassName="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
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
                              disabled={!editNumero.trim()}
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
                    <td className="py-2.5 pl-3.5 pr-3 align-top border-r border-slate-100 font-mono-report text-xs font-bold text-emerald-950 tabular-nums whitespace-nowrap">
                      {item.numero}
                    </td>
                    <td className="py-2.5 px-3 align-top border-r border-slate-100 text-xs font-semibold text-slate-900">
                      {item.local ? (
                        item.local
                      ) : (
                        <span className="text-slate-300 font-normal">—</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 align-top border-r border-slate-100 text-xs text-slate-700">
                      {item.descricao ? (
                        item.descricao
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 align-top border-r border-slate-100 text-xs text-slate-700">
                      {item.emissor ? (
                        item.emissor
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
            id="pt-add-form"
            onSubmit={handleAdd}
            className="flex-1 min-w-0 p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
          >
          <div className="flex flex-col sm:flex-row sm:items-end gap-2">
            <div className="w-full sm:w-24 shrink-0">
              <label className="block text-xs font-semibold text-slate-600 mb-1 whitespace-nowrap">
                Nº da PT
              </label>
              <input
                type="text"
                value={numero}
                onChange={(e) => setNumero(e.target.value)}
                placeholder="Nº da PT"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div className="flex-1 min-w-0">
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Local
              </label>
              <input
                type="text"
                value={local}
                onChange={(e) => setLocal(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div className="flex-1 min-w-0">
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Serviço / Descrição
              </label>
              <input
                type="text"
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
                maxLength={40}
                placeholder="Serviço / Descrição"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div className="flex-1 min-w-0">
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Emissor
              </label>
              <SmartCombobox
                mode="person"
                showChevron
                value={emissor}
                onChange={setEmissor}
                options={issuerOptions}
                placeholder="Nome de Guerra"
                emptyHint="Nenhuma pessoa cadastrada em Gerenciar."
                inputClassName="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
          </div>
        </form>

        <div className="flex sm:flex-col items-center justify-end sm:justify-start gap-1.5 shrink-0">
          <button
            type="submit"
            form="pt-add-form"
            disabled={!numero.trim()}
            title="Concluir e adicionar PT"
            aria-label="Concluir e adicionar PT"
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
