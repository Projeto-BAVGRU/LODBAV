import React, { useEffect, useState } from 'react';
import { AlertCircle, Check, Eye, EyeOff, KeyRound, Loader2, X } from 'lucide-react';

interface ChangePinModalProps {
  isOpen: boolean;
  authToken: string;
  userName: string;
  onClose: () => void;
  onSuccess: () => void;
}

export const ChangePinModal: React.FC<ChangePinModalProps> = ({
  isOpen,
  authToken,
  userName,
  onClose,
  onSuccess,
}) => {
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showPins, setShowPins] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setCurrentPin('');
    setNewPin('');
    setConfirmPin('');
    setShowPins(false);
    setErrorMsg(null);
  }, [isOpen]);

  if (!isOpen) return null;

  const sanitizePin = (raw: string) => raw.replace(/\D/g, '').slice(0, 4);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (currentPin.length !== 4 || newPin.length !== 4) {
      setErrorMsg('Informe 4 dígitos numéricos para o PIN atual e o novo PIN.');
      return;
    }
    if (newPin !== confirmPin) {
      setErrorMsg('A confirmação do novo PIN não coincide.');
      return;
    }

    setSaving(true);
    try {
      const response = await fetch('/api/auth/pin', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ currentPin, newPin }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setErrorMsg(data.error || 'Não foi possível alterar o PIN.');
        return;
      }
      onSuccess();
      onClose();
    } catch {
      setErrorMsg('Falha de conexão com o servidor.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Alterar PIN de acesso"
      className="fixed inset-0 z-50 bg-slate-950/55 flex items-center justify-center p-4 no-print"
    >
      <div className="bg-white w-full max-w-sm rounded-xl border border-slate-200 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 bg-emerald-950 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <KeyRound className="w-4 h-4 text-amber-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-bold leading-tight">Alterar meu PIN</h2>
              <p className="text-[11px] text-emerald-200 truncate">{userName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="p-1 rounded-md text-emerald-200 hover:text-white hover:bg-emerald-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setShowPins((prev) => !prev)}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-emerald-800 cursor-pointer"
            >
              {showPins ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              {showPins ? 'Ocultar dígitos' : 'Mostrar dígitos'}
            </button>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              PIN atual (4 dígitos)
            </label>
            <input
              type={showPins ? 'text' : 'password'}
              inputMode="numeric"
              maxLength={4}
              required
              autoFocus
              value={currentPin}
              onChange={(e) => setCurrentPin(sanitizePin(e.target.value))}
              placeholder="••••"
              className="w-full px-3 py-2 text-sm font-mono-report tracking-widest border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Novo PIN (4 dígitos)
            </label>
            <input
              type={showPins ? 'text' : 'password'}
              inputMode="numeric"
              maxLength={4}
              required
              value={newPin}
              onChange={(e) => setNewPin(sanitizePin(e.target.value))}
              placeholder="••••"
              className="w-full px-3 py-2 text-sm font-mono-report tracking-widest border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Confirmar novo PIN
            </label>
            <input
              type={showPins ? 'text' : 'password'}
              inputMode="numeric"
              maxLength={4}
              required
              value={confirmPin}
              onChange={(e) => setConfirmPin(sanitizePin(e.target.value))}
              placeholder="••••"
              className="w-full px-3 py-2 text-sm font-mono-report tracking-widest border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
            />
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving || currentPin.length < 4 || newPin.length < 4 || confirmPin.length < 4}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 rounded-lg transition cursor-pointer"
            >
              {saving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
              Concluir
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
