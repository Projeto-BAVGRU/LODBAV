import React, { useId, useRef, useState } from 'react';
import {
  BrushCleaning,
  Plus,
  Trash2,
  Edit2,
  Check,
  X,
  Clock,
  ChevronDown,
} from 'lucide-react';
import { FleetItem } from '../types/report';
import { calculateDateRangePeriod, formatDateBR } from '../utils/formatReport';
import { DatePickerField } from './DatePickerField';
import { SmartCombobox, type SmartComboboxOption } from './SmartCombobox';

interface FleetListManagerProps {
  title: string;
  badgeColor: 'amber' | 'sky' | 'emerald';
  items: FleetItem[];
  onChange: (updated: FleetItem[]) => void;
  reasonOptions?: string[];
  prefixPlaceholder?: string;
  prefixMask?: 'srv-1234';
  reasonLabel?: string;
  descriptionLabel?: string;
  descriptionPlaceholder?: string;
  descriptionMaxLength?: number;
  showObservations?: boolean;
  useDateRange?: boolean;
  formId?: string;
  fleetOptions?: SmartComboboxOption[];
  responsibleOptions?: SmartComboboxOption[];
}

export const FleetListManager: React.FC<FleetListManagerProps> = ({
  title,
  badgeColor,
  items,
  onChange,
  reasonOptions = [],
  prefixPlaceholder = 'Frota',
  prefixMask,
  reasonLabel = 'Motivo',
  descriptionLabel = 'Descrição',
  descriptionPlaceholder = 'Descrição',
  descriptionMaxLength,
  showObservations = false,
  useDateRange = false,
  formId,
  fleetOptions = [],
  responsibleOptions = [],
}) => {
  const generatedFormId = useId();
  const resolvedFormId = formId ?? generatedFormId;
  const [prefixo, setPrefixo] = useState('');
  const [horaRegistro, setHoraRegistro] = useState('');
  const [motivo, setMotivo] = useState('');
  const [dataInicial, setDataInicial] = useState('');
  const [dataFim, setDataFim] = useState('');
  const [descricao, setDescricao] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [isExpanded, setIsExpanded] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editPrefixo, setEditPrefixo] = useState('');
  const [editHoraRegistro, setEditHoraRegistro] = useState('');
  const [editMotivo, setEditMotivo] = useState('');
  const [editDataInicial, setEditDataInicial] = useState('');
  const [editDataFim, setEditDataFim] = useState('');
  const [editDescricao, setEditDescricao] = useState('');
  const [editObservacoes, setEditObservacoes] = useState('');
  const timeInputRef = useRef<HTMLInputElement | null>(null);

  const openNativePicker = (input: HTMLInputElement | null) => {
    if (!input) return;
    input.focus();
    try {
      input.showPicker?.();
    } catch {
      // Fallback to standard focus when showPicker is unavailable
    }
  };

  const formPeriod = calculateDateRangePeriod(dataInicial, dataFim);
  const editPeriod = calculateDateRangePeriod(editDataInicial, editDataFim);

  const buildDateRangeSummary = (start: string, end: string) => {
    const cleanStart = start.trim();
    const cleanEnd = end.trim();
    if (cleanStart && cleanEnd) {
      const period = calculateDateRangePeriod(cleanStart, cleanEnd);
      const suffix = period.label && !period.isInvalid ? ` (${period.label})` : '';
      return `${formatDateBR(cleanStart)} a ${formatDateBR(cleanEnd)}${suffix}`;
    }
    if (cleanStart) return `Início: ${formatDateBR(cleanStart)}`;
    if (cleanEnd) return `Fim: ${formatDateBR(cleanEnd)}`;
    return 'Em hibernação';
  };

  const formatPrefixValue = (raw: string): string => {
    if (!prefixMask) return raw;
    return raw.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 12);
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPrefix = prefixo.trim();

    if (useDateRange) {
      if (!cleanPrefix || !dataInicial.trim() || formPeriod.isInvalid) return;

      const newItem: FleetItem = {
        id: crypto.randomUUID(),
        prefixo: cleanPrefix,
        motivo: buildDateRangeSummary(dataInicial, dataFim),
        dataInicial: dataInicial.trim(),
        ...(dataFim.trim() ? { dataFim: dataFim.trim() } : {}),
        ...(descricao.trim() ? { descricao: descricao.trim() } : {}),
        ...(showObservations && observacoes.trim()
          ? { observacoes: observacoes.trim() }
          : {}),
      };

      onChange([...items, newItem]);
      setPrefixo('');
      setHoraRegistro('');
      setDataInicial('');
      setDataFim('');
      setDescricao('');
      setObservacoes('');
      setShowAddForm(false);
      return;
    }

    const cleanReason = motivo.trim();
    if (!cleanPrefix || !cleanReason) return;

    const formattedMotivo =
      reasonOptions.length > 0
        ? cleanReason
        : cleanReason.endsWith('.')
          ? cleanReason
          : `${cleanReason}.`;

    const newItem: FleetItem = {
      id: crypto.randomUUID(),
      prefixo: cleanPrefix,
      motivo: formattedMotivo,
      ...(descricao.trim() ? { descricao: descricao.trim() } : {}),
      ...(showObservations && observacoes.trim()
        ? { observacoes: observacoes.trim() }
        : {}),
      ...(horaRegistro.trim() ? { horaRegistro: horaRegistro.trim() } : {}),
    };

    onChange([...items, newItem]);
    setPrefixo('');
    setHoraRegistro('');
    setMotivo('');
    setDescricao('');
    setObservacoes('');
    setShowAddForm(false);
  };

  const canSubmitAdd = useDateRange
    ? Boolean(prefixo.trim() && dataInicial.trim() && !formPeriod.isInvalid)
    : Boolean(prefixo.trim() && motivo.trim());

  const hasDraftValues = Boolean(
    prefixo.trim() ||
      horaRegistro.trim() ||
      motivo.trim() ||
      dataInicial.trim() ||
      dataFim.trim() ||
      descricao.trim() ||
      observacoes.trim()
  );

  const handleClearForm = () => {
    if (hasDraftValues) {
      setPrefixo('');
      setHoraRegistro('');
      setMotivo('');
      setDataInicial('');
      setDataFim('');
      setDescricao('');
      setObservacoes('');
      return;
    }
    setShowAddForm(false);
  };

  const handleRemove = (id: string) => {
    onChange(items.filter((item) => item.id !== id));
  };

  const startEdit = (item: FleetItem) => {
    setEditingId(item.id);
    setEditPrefixo(item.prefixo);
    setEditHoraRegistro(item.horaRegistro ?? '');
    setEditMotivo(item.motivo);
    setEditDataInicial(item.dataInicial ?? '');
    setEditDataFim(item.dataFim ?? '');
    setEditDescricao(item.descricao ?? '');
    setEditObservacoes(item.observacoes ?? '');
  };

  const saveEdit = (id: string) => {
    if (!editPrefixo.trim()) return;
    if (useDateRange) {
      if (!editDataInicial.trim() || editPeriod.isInvalid) return;
      onChange(
        items.map((item) =>
          item.id === id
            ? {
                ...item,
                prefixo: editPrefixo.trim(),
                motivo: buildDateRangeSummary(editDataInicial, editDataFim),
                dataInicial: editDataInicial.trim(),
                dataFim: editDataFim.trim() || undefined,
                descricao: editDescricao.trim(),
                observacoes: showObservations ? editObservacoes.trim() || undefined : item.observacoes,
                horaRegistro: undefined,
              }
            : item
        )
      );
      setEditingId(null);
      return;
    }

    if (!editMotivo.trim()) return;
    const formattedReason =
      reasonOptions.length > 0
        ? editMotivo.trim()
        : editMotivo.trim().endsWith('.')
          ? editMotivo.trim()
          : `${editMotivo.trim()}.`;

    onChange(
      items.map((item) =>
        item.id === id
          ? {
              ...item,
              prefixo: editPrefixo.trim(),
              motivo: formattedReason,
              descricao: editDescricao.trim(),
              observacoes: showObservations ? editObservacoes.trim() || undefined : item.observacoes,
              horaRegistro: editHoraRegistro.trim(),
            }
          : item
      )
    );
    setEditingId(null);
  };

  const badgeStyle =
    badgeColor === 'amber'
      ? 'bg-amber-100 text-amber-800 border-amber-200'
      : badgeColor === 'emerald'
        ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
        : 'bg-sky-100 text-sky-800 border-sky-200';

  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={() => setIsExpanded((prev) => !prev)}
        aria-expanded={isExpanded}
        className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border text-left transition cursor-pointer ${
          isExpanded
            ? 'bg-emerald-50/70 hover:bg-emerald-50 border-emerald-200'
            : 'bg-slate-50/80 hover:bg-slate-100/80 border-slate-200'
        }`}
      >
        <span
          className={`text-sm font-semibold ${
            isExpanded ? 'text-emerald-950' : 'text-slate-800'
          }`}
        >
          {title}
        </span>
        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`inline-flex items-baseline gap-1.5 px-2.5 py-1 rounded-[4px] border ${badgeStyle}`}
          >
            <span className="text-base sm:text-lg font-bold leading-none tabular-nums">
              {items.length}
            </span>
            <span className="text-xs font-semibold">
              {items.length === 1 ? 'veículo' : 'veículos'}
            </span>
          </span>
          <ChevronDown
            className={`w-4 h-4 transition-transform duration-200 ${
              isExpanded ? 'text-emerald-700 rotate-180' : 'text-slate-500'
            }`}
          />
        </div>
      </button>

      {isExpanded && (
        <div className="space-y-3">
      {items.length > 0 && (
        <div className="border border-slate-200 rounded-md bg-white overflow-x-auto">
          <table className="w-full text-left border-collapse bg-white/92">
            <thead className="bg-slate-50/80 text-slate-700">
              <tr className="border-b border-slate-200">
                <th className="py-2.5 pl-3.5 pr-3 text-[11px] font-semibold uppercase tracking-wider border-r border-slate-200 whitespace-nowrap">
                  Frota nº
                </th>
                {useDateRange ? (
                  <>
                    <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider border-r border-slate-200 whitespace-nowrap">
                      Data Inicial
                    </th>
                    <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider border-r border-slate-200 whitespace-nowrap">
                      Data Fim
                    </th>
                  </>
                ) : (
                  <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider border-r border-slate-200 whitespace-nowrap">
                    {reasonLabel}
                  </th>
                )}
                <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider border-r border-slate-200 whitespace-nowrap">
                  {descriptionLabel}
                </th>
                {showObservations && (
                  <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider border-r border-slate-200 whitespace-nowrap">
                    Observação
                  </th>
                )}
                <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider border-r border-slate-200 whitespace-nowrap">
                  {useDateRange ? 'Período' : 'Hr. Reg.'}
                </th>
                <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-center w-24">
                  Ações
                </th>
              </tr>
            </thead>
            <tbody className="bg-white">
              {items.map((item) => {
                if (editingId === item.id) {
                  const isSaveDisabled = useDateRange
                    ? !editPrefixo.trim() || !editDataInicial.trim() || editPeriod.isInvalid
                    : !editPrefixo.trim() || !editMotivo.trim();

                  return (
                    <tr key={item.id}>
                      <td
                        colSpan={useDateRange ? 6 : showObservations ? 6 : 5}
                        className="p-3.5 bg-emerald-50/45 border-y border-emerald-200"
                      >
                        <div className="space-y-3">
                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                            <div className="sm:col-span-3 min-w-0">
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                Frota nº
                              </label>
                              <SmartCombobox
                                mode="fleet"
                                value={editPrefixo}
                                maxLength={prefixMask ? 12 : undefined}
                                onChange={setEditPrefixo}
                                transformInput={formatPrefixValue}
                                options={fleetOptions}
                                placeholder={prefixMask ? prefixPlaceholder : 'Frota nº'}
                                inputClassName={`w-full px-2.5 py-1.5 text-xs font-mono-report font-semibold border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600 ${
                                  prefixMask ? 'uppercase' : ''
                                }`}
                              />
                            </div>

                            {useDateRange ? (
                              <>
                                <div className="sm:col-span-3 min-w-0">
                                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                    Data Inicial
                                  </label>
                                  <input
                                    type="date"
                                    value={editDataInicial}
                                    onChange={(e) => {
                                      const nextStart = e.target.value;
                                      setEditDataInicial(nextStart);
                                      if (editDataFim && nextStart && editDataFim < nextStart) {
                                        setEditDataFim('');
                                      }
                                    }}
                                    aria-label="Data Inicial"
                                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                                  />
                                </div>
                                <div className="sm:col-span-3 min-w-0">
                                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                    Data Fim
                                  </label>
                                  <input
                                    type="date"
                                    value={editDataFim}
                                    min={editDataInicial || undefined}
                                    onChange={(e) => setEditDataFim(e.target.value)}
                                    aria-label="Data Fim"
                                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                                  />
                                </div>
                                <div className="sm:col-span-3 min-w-0">
                                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                    Período
                                  </label>
                                  <input
                                    type="text"
                                    readOnly
                                    value={editPeriod.label || '—'}
                                    aria-label="Período"
                                    className={`w-full px-2.5 py-1.5 text-xs border rounded-lg bg-slate-100 focus:outline-none ${
                                      editPeriod.isInvalid
                                        ? 'border-red-300 text-red-600 font-medium'
                                        : 'border-slate-200 text-slate-700 font-medium'
                                    }`}
                                  />
                                </div>
                              </>
                            ) : (
                              <>
                                <div
                                  className={
                                    showObservations ? 'sm:col-span-3 min-w-0' : 'sm:col-span-6 min-w-0'
                                  }
                                >
                                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                    {reasonLabel}
                                  </label>
                                  {reasonOptions.length > 0 ? (
                                    <div className="relative">
                                      <select
                                        value={editMotivo}
                                        onChange={(e) => setEditMotivo(e.target.value)}
                                        className="w-full appearance-none pl-2.5 pr-7 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600 cursor-pointer"
                                      >
                                        <option value="">Selecione</option>
                                        {reasonOptions.map((opt) => (
                                          <option key={opt} value={opt}>
                                            {opt}
                                          </option>
                                        ))}
                                        {editMotivo && !reasonOptions.includes(editMotivo) && (
                                          <option value={editMotivo}>{editMotivo}</option>
                                        )}
                                      </select>
                                      <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
                                    </div>
                                  ) : (
                                    <input
                                      type="text"
                                      value={editMotivo}
                                      onChange={(e) => setEditMotivo(e.target.value)}
                                      placeholder={reasonLabel}
                                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                                    />
                                  )}
                                </div>

                                {showObservations && (
                                  <div className="sm:col-span-3 min-w-0">
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                      {descriptionLabel}
                                    </label>
                                    <SmartCombobox
                                      mode="person"
                                      showChevron
                                      value={editDescricao}
                                      maxLength={descriptionMaxLength}
                                      onChange={(next) =>
                                        setEditDescricao(
                                          descriptionMaxLength
                                            ? next.replace(/[\r\n]+/g, '').slice(0, descriptionMaxLength)
                                            : next
                                        )
                                      }
                                      options={responsibleOptions}
                                      placeholder={descriptionPlaceholder || descriptionLabel}
                                      emptyHint="Nenhuma pessoa cadastrada em Gerenciar."
                                      inputClassName="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                                    />
                                  </div>
                                )}

                                <div className="sm:col-span-3 min-w-0">
                                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                    HR. REG.
                                  </label>
                                  <input
                                    type="time"
                                    value={editHoraRegistro}
                                    onChange={(e) => setEditHoraRegistro(e.target.value)}
                                    aria-label="HR. REG."
                                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                                  />
                                </div>
                              </>
                            )}
                          </div>

                          {showObservations ? (
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                Observação
                              </label>
                              <textarea
                                rows={2}
                                value={editObservacoes}
                                onChange={(e) => setEditObservacoes(e.target.value)}
                                placeholder="Observação"
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                              />
                            </div>
                          ) : (
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                {descriptionLabel}
                              </label>
                              <textarea
                                rows={2}
                                value={editDescricao}
                                maxLength={descriptionMaxLength}
                                onChange={(e) =>
                                  setEditDescricao(
                                    descriptionMaxLength
                                      ? e.target.value
                                          .replace(/[\r\n]+/g, '')
                                          .slice(0, descriptionMaxLength)
                                      : e.target.value
                                  )
                                }
                                placeholder={descriptionPlaceholder || descriptionLabel}
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                              />
                            </div>
                          )}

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
                              disabled={isSaveDisabled}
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

                const itemPeriod = useDateRange
                  ? calculateDateRangePeriod(item.dataInicial, item.dataFim)
                  : null;

                return (
                  <tr
                    key={item.id}
                    className="transition-colors [&>td]:border-b [&>td]:border-slate-300/80 [&:last-child>td]:border-b-0 bg-white hover:bg-emerald-50/75"
                  >
                    <td className="py-2.5 pl-3.5 pr-3 align-top border-r border-slate-100 font-mono-report text-xs font-bold text-emerald-950 tabular-nums whitespace-nowrap">
                      {item.prefixo}
                    </td>
                    {useDateRange ? (
                      <>
                        <td className="py-2.5 px-3 align-top border-r border-slate-100 text-xs font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                          {item.dataInicial ? (
                            formatDateBR(item.dataInicial)
                          ) : (
                            <span className="text-slate-300 font-normal">—</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 align-top border-r border-slate-100 text-xs font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                          {item.dataFim ? (
                            formatDateBR(item.dataFim)
                          ) : (
                            <span className="text-slate-300 font-normal">—</span>
                          )}
                        </td>
                      </>
                    ) : (
                      <td className="py-2.5 px-3 align-top border-r border-slate-100 text-xs font-semibold text-slate-900 whitespace-nowrap">
                        {item.motivo}
                      </td>
                    )}
                    <td className="py-2.5 px-3 align-top border-r border-slate-100 text-xs text-slate-700 whitespace-pre-wrap break-words">
                      {item.descricao || <span className="text-slate-300">—</span>}
                    </td>
                    {showObservations && (
                      <td className="py-2.5 px-3 align-top border-r border-slate-100 text-xs text-slate-700 whitespace-pre-wrap break-words">
                        {item.observacoes || <span className="text-slate-300">—</span>}
                      </td>
                    )}
                    <td className="py-2.5 px-3 align-top border-r border-slate-100 text-xs tabular-nums whitespace-nowrap">
                      {useDateRange ? (
                        itemPeriod?.label && !itemPeriod.isInvalid ? (
                          <span className="text-slate-800 font-semibold">
                            {itemPeriod.label}
                          </span>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )
                      ) : item.horaRegistro ? (
                        <span className="text-slate-800 font-semibold">
                          {item.horaRegistro}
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
            id={resolvedFormId}
            onSubmit={handleAdd}
            className="flex-1 min-w-0 p-3.5 rounded-xl bg-slate-50 border border-slate-200"
          >
          <div className="flex flex-col sm:flex-row sm:flex-wrap lg:flex-nowrap sm:items-start gap-2">
            <div
              className={
                prefixMask
                  ? 'w-auto shrink-0'
                  : useDateRange
                    ? 'w-full sm:w-24 shrink-0'
                    : 'w-full sm:w-28 shrink-0'
              }
            >
              <label className="block text-xs font-semibold text-slate-600 mb-1 whitespace-nowrap">
                Frota nº
              </label>
              <SmartCombobox
                mode="fleet"
                value={prefixo}
                maxLength={prefixMask ? 12 : undefined}
                onChange={setPrefixo}
                transformInput={formatPrefixValue}
                options={fleetOptions}
                placeholder={prefixPlaceholder}
                inputClassName={`px-3 py-2 text-sm font-mono-report font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 ${
                  prefixMask
                    ? 'h-[38px] w-[112px] uppercase placeholder:normal-case'
                    : 'w-full'
                }`}
              />
            </div>

            {useDateRange ? (
              <>
                <div className="w-full sm:w-auto shrink-0">
                  <label className="block text-xs font-semibold text-slate-600 mb-1 whitespace-nowrap">
                    Data Inicial
                  </label>
                  <DatePickerField
                    value={dataInicial}
                    onChange={(nextStart) => {
                      setDataInicial(nextStart);
                      if (dataFim && nextStart && dataFim < nextStart) {
                        setDataFim('');
                      }
                    }}
                    ariaLabel="Data Inicial"
                    buttonAriaLabel="Selecionar data inicial"
                  />
                </div>

                <div className="w-full sm:w-auto shrink-0">
                  <label className="block text-xs font-semibold text-slate-600 mb-1 whitespace-nowrap">
                    Data Fim
                  </label>
                  <DatePickerField
                    value={dataFim}
                    min={dataInicial || undefined}
                    onChange={setDataFim}
                    ariaLabel="Data Fim"
                    buttonAriaLabel="Selecionar data fim"
                  />
                </div>
              </>
            ) : (
              <div
                className={
                  reasonOptions.length > 0
                    ? 'w-full sm:w-auto shrink-0'
                    : 'flex-1 min-w-0'
                }
              >
                <label className="block text-xs font-semibold text-slate-600 mb-1 whitespace-nowrap">
                  {reasonLabel}
                </label>
                {reasonOptions.length > 0 ? (
                  <div className="relative inline-block w-full sm:w-auto">
                    <select
                      value={motivo}
                      onChange={(e) => setMotivo(e.target.value)}
                      className={`w-full sm:w-auto appearance-none pl-3 pr-8 py-2 text-sm bg-white border border-slate-300 rounded-lg hover:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-600 cursor-pointer transition ${
                        motivo ? 'font-medium text-slate-800' : 'text-slate-400'
                      }`}
                    >
                      <option value="">Selecione</option>
                      {reasonOptions.map((opt) => (
                        <option key={opt} value={opt} className="text-slate-800">
                          {opt}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                  </div>
                ) : (
                  <input
                    type="text"
                    value={motivo}
                    onChange={(e) => setMotivo(e.target.value)}
                    placeholder={reasonLabel}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                )}
              </div>
            )}

            {showObservations && (
              <div className="w-full sm:w-44 shrink-0">
                <label className="block text-xs font-semibold text-slate-600 mb-1 whitespace-nowrap">
                  {descriptionLabel}
                </label>
                <SmartCombobox
                  mode="person"
                  showChevron
                  value={descricao}
                  maxLength={descriptionMaxLength}
                  onChange={(next) =>
                    setDescricao(
                      descriptionMaxLength
                        ? next.replace(/[\r\n]+/g, '').slice(0, descriptionMaxLength)
                        : next
                    )
                  }
                  options={responsibleOptions}
                  placeholder={descriptionPlaceholder || 'Nome de Guerra'}
                  emptyHint="Nenhuma pessoa cadastrada em Gerenciar."
                  inputClassName="block w-full h-[38px] px-2.5 py-2 text-sm leading-5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
            )}

            {useDateRange ? (
              <div className="w-full sm:w-28 shrink-0">
                <label className="block text-xs font-semibold text-slate-600 mb-1 whitespace-nowrap">
                  Período
                </label>
                <input
                  type="text"
                  readOnly
                  value={formPeriod.label || '—'}
                  aria-label="Período"
                  className={`w-full px-3 py-2 text-sm border rounded-lg bg-slate-100 focus:outline-none ${
                    formPeriod.isInvalid
                      ? 'border-red-300 text-red-600 font-medium'
                      : formPeriod.label
                        ? 'border-slate-200 text-slate-800 font-medium'
                        : 'border-slate-200 text-slate-400'
                  }`}
                />
              </div>
            ) : (
              <div className="w-full sm:w-auto shrink-0">
                <label className="block text-xs font-semibold text-slate-600 mb-1 whitespace-nowrap">
                  HR. REG.
                </label>
                <div className="relative inline-flex items-center w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => openNativePicker(timeInputRef.current)}
                    aria-label="Selecionar hora do registro"
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-emerald-700 hover:text-emerald-900 cursor-pointer transition"
                  >
                    <Clock className="w-4 h-4" />
                  </button>
                  <input
                    ref={timeInputRef}
                    type="time"
                    value={horaRegistro}
                    onChange={(e) => setHoraRegistro(e.target.value)}
                    className="w-full sm:w-auto pl-2.5 pr-8 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 [&::-webkit-calendar-picker-indicator]:hidden"
                  />
                </div>
              </div>
            )}

            {!showObservations && (
              <div
                className={
                  descriptionMaxLength
                    ? 'w-[126px] max-w-full shrink-0'
                    : 'w-full sm:flex-1 sm:min-w-[160px]'
                }
              >
                <label className="block text-xs font-semibold text-slate-600 mb-1 whitespace-nowrap">
                  {descriptionLabel}
                </label>
                <textarea
                  rows={
                    descriptionMaxLength ? 1 : Math.max(1, descricao.split('\n').length)
                  }
                  value={descricao}
                  maxLength={descriptionMaxLength}
                  onChange={(e) =>
                    setDescricao(
                      descriptionMaxLength
                        ? e.target.value
                            .replace(/[\r\n]+/g, '')
                            .slice(0, descriptionMaxLength)
                        : e.target.value
                    )
                  }
                  placeholder={descriptionPlaceholder || undefined}
                  className={`block w-full min-h-[38px] py-2 text-sm leading-5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 resize-none ${
                    descriptionMaxLength
                      ? 'px-2.5 overflow-hidden whitespace-nowrap'
                      : 'px-3 [field-sizing:content]'
                  }`}
                />
              </div>
            )}

            {showObservations && (
              <div className="w-full sm:flex-1 sm:min-w-[160px]">
                <label className="block text-xs font-semibold text-slate-600 mb-1 whitespace-nowrap">
                  Observação
                </label>
                <textarea
                  rows={Math.max(1, observacoes.split('\n').length)}
                  value={observacoes}
                  onChange={(e) => setObservacoes(e.target.value)}
                  placeholder="Observações"
                  className="block w-full min-h-[38px] px-3 py-2 text-sm leading-5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 resize-none [field-sizing:content]"
                />
              </div>
            )}

            </div>
          </form>

          <div className="flex sm:flex-col items-center justify-end sm:justify-start gap-1.5 shrink-0">
            <button
              type="submit"
              form={resolvedFormId}
              disabled={!canSubmitAdd}
              title="Concluir e incluir frota"
              aria-label="Concluir e incluir frota"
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
      )}
    </div>
  );
};
