import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown } from 'lucide-react';
import { PersonAvatar } from './PersonAvatar';

export interface SmartComboboxOption {
  id: string;
  value: string;
  label: string;
  subtitle?: string;
  avatarUrl?: string | null;
  showAvatar?: boolean;
  /** Termos extras usados apenas para busca (ex.: numero da frota "2125") */
  searchTokens?: string;
}

interface SmartComboboxProps {
  id?: string;
  value: string;
  onChange: (nextValue: string) => void;
  options: SmartComboboxOption[];
  placeholder?: string;
  maxLength?: number;
  required?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
  ariaInvalid?: boolean;
  dataRequiredInvalid?: string;
  inputClassName?: string;
  containerClassName?: string;
  /** Modo de ordenação/filtragem otimizado */
  mode?: 'person' | 'fleet' | 'island' | 'default';
  /** Exibe seta indicativa de lista suspensa clicável */
  showChevron?: boolean;
  /** Mensagem quando não houver sugestões correspondentes */
  emptyHint?: string;
  /** Normaliza entrada digitada livremente (ex.: uppercase para frotas) */
  transformInput?: (raw: string) => string;
  /** Callback extra ao selecionar item da lista */
  onSelectOption?: (option: SmartComboboxOption) => void;
  /** Ícone opcional exibido à esquerda do campo quando não houver avatar */
  leadingIcon?: React.ReactNode;
}

function normalizeSearch(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export const SmartCombobox: React.FC<SmartComboboxProps> = ({
  id,
  value,
  onChange,
  options,
  placeholder,
  maxLength,
  required,
  disabled,
  ariaLabel,
  ariaInvalid,
  dataRequiredInvalid,
  inputClassName = '',
  containerClassName = '',
  mode = 'default',
  showChevron = false,
  emptyHint,
  transformInput,
  onSelectOption,
  leadingIcon,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [highlightIndex, setHighlightIndex] = useState(0);
  const [dropdownStyle, setDropdownStyle] = useState<React.CSSProperties>({});

  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const filteredOptions = useMemo(() => {
    const query = normalizeSearch(value);
    if (!query) {
      return options.slice(0, 40);
    }

    const queryDigits = query.replace(/\D/g, '');
    const scored: { option: SmartComboboxOption; score: number }[] = [];

    for (const opt of options) {
      const normLabel = normalizeSearch(opt.label);
      const normVal = normalizeSearch(opt.value);
      const normSub = opt.subtitle ? normalizeSearch(opt.subtitle) : '';
      const normTokens = opt.searchTokens ? normalizeSearch(opt.searchTokens) : '';

      let score = -1;

      if (mode === 'fleet') {
        const valDigits = normVal.replace(/\D/g, '');
        if (normVal === query || (queryDigits && valDigits === queryDigits)) {
          score = 100;
        } else if (queryDigits && valDigits.startsWith(queryDigits)) {
          score = 92;
        } else if (normVal.startsWith(query)) {
          score = 88;
        } else if (queryDigits && valDigits.includes(queryDigits)) {
          score = 80;
        } else if (
          normVal.includes(query) ||
          normTokens.includes(query) ||
          normSub.includes(query)
        ) {
          score = 70;
        }
      } else if (mode === 'island') {
        if (normVal === query) {
          score = 100;
        } else if (normVal.startsWith(query)) {
          score = 90;
        } else if (normVal.includes(query) || normSub.includes(query)) {
          score = 75;
        }
      } else if (mode === 'person') {
        const words = normLabel.split(/\s+/).filter(Boolean);
        if (normLabel === query) {
          score = 100;
        } else if (normLabel.startsWith(query)) {
          score = 90;
        } else if (
          query.length >= 2 &&
          words.slice(1).some((word) => word.startsWith(query))
        ) {
          score = 82;
        }
      } else {
        if (normLabel === query) {
          score = 100;
        } else if (normLabel.startsWith(query)) {
          score = 90;
        } else if (
          normLabel
            .split(/\s+/)
            .some((word) => word.startsWith(query))
        ) {
          score = 82;
        } else if (
          normLabel.includes(query) ||
          normSub.includes(query) ||
          normTokens.includes(query)
        ) {
          score = 65;
        }
      }

      if (score > 0) {
        scored.push({ option: opt, score });
      }
    }

    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (mode === 'island') {
        return a.option.value.localeCompare(b.option.value, 'pt-BR', {
          numeric: true,
          sensitivity: 'base',
        });
      }
      return a.option.label.localeCompare(b.option.label, 'pt-BR', {
        sensitivity: 'base',
      });
    });

    return scored.slice(0, 30).map((s) => s.option);
  }, [options, value, mode]);

  const matchedOption = useMemo(() => {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const norm = normalizeSearch(trimmed);
    return (
      options.find(
        (o) => normalizeSearch(o.value) === norm || normalizeSearch(o.label) === norm
      ) ?? null
    );
  }, [options, value]);

  useEffect(() => {
    setHighlightIndex(0);
  }, [value, isOpen]);

  const updatePosition = () => {
    const anchor = wrapperRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const minWidth = mode === 'person' ? 240 : mode === 'fleet' ? 190 : 160;
    const width = Math.max(rect.width, minWidth);
    const maxDropdownHeight = 252;
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUpward = spaceBelow < 160 && spaceAbove > spaceBelow;

    let left = rect.left;
    if (left + width > window.innerWidth - 12) {
      left = Math.max(12, window.innerWidth - width - 12);
    }

    setDropdownStyle({
      position: 'fixed',
      left: `${left}px`,
      width: `${width}px`,
      ...(openUpward
        ? {
            bottom: `${window.innerHeight - rect.top + 4}px`,
            maxHeight: `${Math.min(maxDropdownHeight, spaceAbove)}px`,
          }
        : {
            top: `${rect.bottom + 4}px`,
            maxHeight: `${Math.min(maxDropdownHeight, Math.max(120, spaceBelow))}px`,
          }),
    });
  };

  useLayoutEffect(() => {
    if (!isOpen) return;
    updatePosition();
    const handleReposition = () => updatePosition();
    window.addEventListener('scroll', handleReposition, true);
    window.addEventListener('resize', handleReposition);
    return () => {
      window.removeEventListener('scroll', handleReposition, true);
      window.removeEventListener('resize', handleReposition);
    };
  }, [isOpen, filteredOptions.length]);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        wrapperRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setIsOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [isOpen]);

  const handleSelect = (opt: SmartComboboxOption) => {
    const nextVal = maxLength ? opt.value.slice(0, maxLength) : opt.value;
    onChange(nextVal);
    onSelectOption?.(opt);
    setIsOpen(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
      } else if (filteredOptions.length > 0) {
        setHighlightIndex((prev) => (prev + 1) % filteredOptions.length);
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (isOpen && filteredOptions.length > 0) {
        setHighlightIndex(
          (prev) => (prev - 1 + filteredOptions.length) % filteredOptions.length
        );
      }
      return;
    }
    if (e.key === 'Enter' && isOpen && filteredOptions.length > 0) {
      e.preventDefault();
      const chosen = filteredOptions[highlightIndex] ?? filteredOptions[0];
      if (chosen) {
        handleSelect(chosen);
      }
      return;
    }
    if (e.key === 'Escape' && isOpen) {
      e.preventDefault();
      setIsOpen(false);
    }
    if (e.key === 'Tab') {
      setIsOpen(false);
    }
  };

  const showInlineAvatar =
    mode === 'person' && matchedOption?.showAvatar;

  const shouldShowDropdown =
    isOpen &&
    !disabled &&
    (filteredOptions.length > 0 || (Boolean(emptyHint) && options.length === 0));

  return (
    <div ref={wrapperRef} className={`relative ${containerClassName}`}>
      {showInlineAvatar && matchedOption ? (
        <span className="pointer-events-none absolute left-px top-px bottom-px aspect-square z-10 overflow-hidden rounded-l-[3px] flex">
          <PersonAvatar
            name={matchedOption.label}
            avatarUrl={matchedOption.avatarUrl}
            size="sm"
            shape="square"
            className="w-full h-full"
          />
        </span>
      ) : leadingIcon ? (
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 z-10 flex items-center text-emerald-800/75">
          {leadingIcon}
        </span>
      ) : null}

      <input
        ref={inputRef}
        id={id}
        type="text"
        role="combobox"
        aria-expanded={shouldShowDropdown}
        aria-autocomplete="list"
        aria-label={ariaLabel}
        aria-required={required}
        aria-invalid={ariaInvalid}
        data-required-invalid={dataRequiredInvalid}
        autoComplete="off"
        required={required}
        disabled={disabled}
        maxLength={maxLength}
        placeholder={placeholder}
        value={value}
        onChange={(e) => {
          const raw = e.target.value;
          const next = transformInput ? transformInput(raw) : raw;
          const finalVal = maxLength ? next.slice(0, maxLength) : next;
          onChange(finalVal);
          setIsOpen(finalVal.trim().length > 0);
        }}
        onKeyDown={handleKeyDown}
        className={`${inputClassName} ${
          showInlineAvatar ? '!pl-12' : leadingIcon ? '!pl-9' : ''
        } ${showChevron ? '!pr-8' : ''}`}
      />

      {showChevron && !disabled && (
        <button
          type="button"
          tabIndex={-1}
          aria-label="Abrir sugestões"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setIsOpen((prev) => !prev);
            inputRef.current?.focus();
          }}
          className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-emerald-700 cursor-pointer transition"
        >
          <ChevronDown
            className={`w-4 h-4 transition-transform ${isOpen ? 'rotate-180 text-emerald-700' : ''}`}
          />
        </button>
      )}

      {shouldShowDropdown &&
        createPortal(
          (() => {
            const hasAvatarOptions = filteredOptions.some((o) => o.showAvatar);
            return (
              <div
                ref={menuRef}
                role="listbox"
                style={dropdownStyle}
                className={`z-[9999] bg-white border border-slate-200 rounded-lg shadow-xl overflow-x-hidden overflow-y-auto ${
                  hasAvatarOptions ? 'py-0 divide-y divide-slate-100' : 'py-1'
                }`}
              >
                {filteredOptions.length > 0 ? (
                  filteredOptions.map((opt, idx) => {
                    const active = idx === highlightIndex;
                    const isSelected =
                      normalizeSearch(opt.value) === normalizeSearch(value);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          handleSelect(opt);
                        }}
                        onMouseEnter={() => setHighlightIndex(idx)}
                        className={`w-full text-left flex transition cursor-pointer ${
                          opt.showAvatar
                            ? 'p-0 pr-3 h-12 items-stretch gap-3 overflow-hidden'
                            : 'px-3 py-2 items-center gap-2.5'
                        } ${
                          active
                            ? 'bg-emerald-50 text-emerald-950'
                            : 'text-slate-800 hover:bg-slate-50'
                        }`}
                      >
                        {opt.showAvatar && (
                          <PersonAvatar
                            name={opt.label}
                            avatarUrl={opt.avatarUrl}
                            size="full"
                            shape="square"
                            className="h-full w-12"
                          />
                        )}
                        <div
                          className={`min-w-0 flex-1 ${
                            opt.showAvatar ? 'flex flex-col justify-center py-1' : ''
                          }`}
                        >
                          <div
                            className={`text-sm leading-tight truncate ${
                              mode === 'fleet' || mode === 'island'
                                ? 'font-mono-report font-semibold tracking-tight'
                                : 'font-medium'
                            } ${isSelected ? 'text-emerald-800 font-semibold' : ''}`}
                          >
                            {opt.label}
                          </div>
                          {opt.subtitle && (
                            <div className="text-[11px] text-slate-500 truncate mt-0.5">
                              {opt.subtitle}
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })
                ) : (
                  <div className="px-3 py-2.5 text-xs text-slate-500">
                    {emptyHint}
                  </div>
                )}
              </div>
            );
          })(),
          document.body
        )}
    </div>
  );
};
