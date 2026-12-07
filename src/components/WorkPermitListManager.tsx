import React, { useState } from 'react';
import { Plus, Trash2, Edit2, Check, X } from 'lucide-react';
import { WorkPermitItem } from '../types/report';

interface WorkPermitListManagerProps {
  items: WorkPermitItem[];
  onChange: (updated: WorkPermitItem[]) => void;
}

export const WorkPermitListManager: React.FC<WorkPermitListManagerProps> = ({
  items,
  onChange,
}) => {
  const [numero, setNumero] = useState('');
  const [local, setLocal] = useState('');
  const [descricao, setDescricao] = useState('');
  const [emissor, setEmissor] = useState('');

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
        <div className="rounded-xl bg-white overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-50">
              <tr className="border-b border-slate-200">
                <th className="py-2.5 pl-3.5 pr-3 text-xs font-semibold text-slate-600 whitespace-nowrap">
                  Nº da PT
                </th>
                <th className="py-2.5 px-3 text-xs font-semibold text-slate-600 whitespace-nowrap">
                  Local
                </th>
                <th className="py-2.5 px-3 text-xs font-semibold text-slate-600 whitespace-nowrap">
                  Serviço / Descrição
                </th>
                <th className="py-2.5 px-3 text-xs font-semibold text-slate-600 whitespace-nowrap">
                  Emissor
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
                              <input
                                type="text"
                                value={editEmissor}
                                onChange={(e) => setEditEmissor(e.target.value)}
                                placeholder="Emissor"
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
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
                  <tr key={item.id} className="text-sm align-middle">
                    <td className="py-2.5 pl-3.5 pr-3 font-semibold text-slate-900 whitespace-nowrap">
                      {item.numero}
                    </td>
                    <td className="py-2.5 px-3 text-slate-800">
                      {item.local ? (
                        item.local
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-slate-700">
                      {item.descricao ? (
                        item.descricao
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-slate-800">
                      {item.emissor ? (
                        item.emissor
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
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <form
        id="pt-add-form"
        onSubmit={handleAdd}
        className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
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
              placeholder="Ex: 0142"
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
              placeholder="Ex. Manutenção, Solda, Elétrica,..."
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          <div className="flex-1 min-w-0">
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Emissor
            </label>
            <input
              type="text"
              value={emissor}
              onChange={(e) => setEmissor(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>
        </div>
      </form>

      <div className="flex justify-end">
        <button
          type="submit"
          form="pt-add-form"
          disabled={!numero.trim()}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-slate-800 hover:bg-slate-900 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-semibold rounded-lg transition cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Adicionar PT
        </button>
      </div>
    </div>
  );
};
