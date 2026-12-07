import React from 'react';
import { ChevronDown } from 'lucide-react';

interface CollapsibleSectionProps {
  title: string;
  icon: React.ReactNode;
  isOpen: boolean;
  onToggle: () => void;
  summary?: React.ReactNode;
  rightSlot?: React.ReactNode;
  contentClassName?: string;
  required?: boolean;
  hasError?: boolean;
  children: React.ReactNode;
}

export const CollapsibleSection: React.FC<CollapsibleSectionProps> = ({
  title,
  icon,
  isOpen,
  onToggle,
  summary,
  rightSlot,
  contentClassName = 'space-y-4',
  required = false,
  hasError = false,
  children,
}) => {
  return (
    <section
      className={`bg-white rounded-2xl border shadow-2xs transition-colors ${
        hasError
          ? 'border-red-400'
          : isOpen
            ? 'border-emerald-200'
            : 'border-slate-200'
      }`}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        className={`w-full px-5 py-1 min-h-[48px] flex items-center justify-between gap-3 text-left transition cursor-pointer ${
          isOpen ? 'rounded-t-2xl' : 'rounded-2xl'
        } ${
          hasError
            ? isOpen
              ? 'bg-red-50/80 hover:bg-red-50 border-b border-red-200'
              : 'bg-red-50/70 hover:bg-red-50'
            : isOpen
              ? 'bg-emerald-50/80 hover:bg-emerald-50 border-b border-emerald-100'
              : 'bg-slate-50/80 hover:bg-slate-100/80'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {icon}
          <h2
            className={`font-bold truncate ${
              hasError
                ? 'text-red-900'
                : isOpen
                  ? 'text-emerald-950'
                  : 'text-slate-900'
            }`}
          >
            {title}
            {required && (
              <span className="text-red-600 ml-1" title="Campo obrigatório">
                *
              </span>
            )}
          </h2>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!isOpen && summary}
          {rightSlot}
          <ChevronDown
            className={`w-4 h-4 transition-transform duration-200 ${
              hasError
                ? 'text-red-600'
                : isOpen
                  ? 'text-emerald-700'
                  : 'text-slate-500'
            } ${isOpen ? 'rotate-180' : ''}`}
          />
        </div>
      </button>

      <div className={isOpen ? `p-5 ${contentClassName}` : 'hidden'}>
        {children}
      </div>
    </section>
  );
};
