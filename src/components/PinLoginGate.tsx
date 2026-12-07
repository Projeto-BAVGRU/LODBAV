import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Database,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldCheck,
  UserRoundCheck,
} from 'lucide-react';
import type { AuthStatusResponse, AuthUser } from '../types/report';
import { SmartCombobox, type SmartComboboxOption } from './SmartCombobox';
import { PersonAvatar } from './PersonAvatar';

interface PinLoginGateProps {
  status: AuthStatusResponse | null;
  loadingStatus: boolean;
  onRetryStatus: () => void;
  onAuthenticated: (token: string, user: AuthUser) => void;
  onEnterGuest: () => void;
}

interface FourDigitPinInputProps {
  idPrefix: string;
  value: string;
  onChange: (next: string) => void;
  masked: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
  onComplete?: (pin: string) => void;
}

const FourDigitPinInput: React.FC<FourDigitPinInputProps> = ({
  idPrefix,
  value,
  onChange,
  masked,
  disabled,
  autoFocus,
  onComplete,
}) => {
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);
  const digits = [0, 1, 2, 3].map((i) => value[i] ?? '');

  const setDigitAt = (index: number, raw: string) => {
    const clean = raw.replace(/\D/g, '');
    if (!clean) {
      const nextArr = [...digits];
      nextArr[index] = '';
      onChange(nextArr.join(''));
      return;
    }

    if (clean.length > 1) {
      const pasted = clean.slice(0, 4);
      onChange(pasted);
      const focusIdx = Math.min(pasted.length, 3);
      inputRefs.current[focusIdx]?.focus();
      if (pasted.length === 4) {
        onComplete?.(pasted);
      }
      return;
    }

    const nextArr = [...digits];
    nextArr[index] = clean[0];
    const joined = nextArr.join('');
    onChange(joined);

    if (index < 3) {
      inputRefs.current[index + 1]?.focus();
    } else if (joined.length === 4) {
      onComplete?.(joined);
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      if (digits[index]) {
        const nextArr = [...digits];
        nextArr[index] = '';
        onChange(nextArr.join(''));
      } else if (index > 0) {
        const nextArr = [...digits];
        nextArr[index - 1] = '';
        onChange(nextArr.join(''));
        inputRefs.current[index - 1]?.focus();
      }
      e.preventDefault();
    } else if (e.key === 'ArrowLeft' && index > 0) {
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < 3) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  return (
    <div className="grid grid-cols-4 gap-2.5">
      {digits.map((digit, idx) => (
        <input
          key={idx}
          ref={(el) => {
            inputRefs.current[idx] = el;
          }}
          id={`${idPrefix}-${idx}`}
          type={masked ? 'password' : 'text'}
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="one-time-code"
          maxLength={4}
          autoFocus={autoFocus && idx === 0}
          disabled={disabled}
          value={digit}
          onChange={(e) => setDigitAt(idx, e.target.value)}
          onKeyDown={(e) => handleKeyDown(idx, e)}
          onFocus={(e) => e.currentTarget.select()}
          aria-label={`Dígito ${idx + 1} do PIN`}
          className="h-12 w-full text-center text-lg font-mono-report font-bold tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:border-emerald-700 disabled:bg-slate-100 transition"
        />
      ))}
    </div>
  );
};

export const PinLoginGate: React.FC<PinLoginGateProps> = ({
  status,
  loadingStatus,
  onRetryStatus,
  onAuthenticated,
  onEnterGuest,
}) => {
  const [selectedName, setSelectedName] = useState('');
  const [selectedMemberId, setSelectedMemberId] = useState<string>('');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const memberOptions = useMemo<SmartComboboxOption[]>(() => {
    if (!status?.members) return [];
    return status.members.map((m) => ({
      id: m.id,
      value: m.nome,
      label: m.nome,
      subtitle: m.role === 'supervisor' ? 'Supervisor' : 'Líder de Turno (LT)',
      avatarUrl: m.avatarUrl,
      showAvatar: true,
    }));
  }, [status?.members]);

  const matchedMember = useMemo(() => {
    if (!status?.members) return null;
    if (selectedMemberId) {
      const byId = status.members.find((m) => m.id === selectedMemberId);
      if (byId && byId.nome.toLowerCase() === selectedName.trim().toLowerCase()) {
        return byId;
      }
    }
    const clean = selectedName.trim().toLowerCase();
    if (!clean) return null;
    return status.members.find((m) => m.nome.trim().toLowerCase() === clean) ?? null;
  }, [status?.members, selectedMemberId, selectedName]);

  const handleBootstrapSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const cleanName = selectedName.trim();
    if (cleanName.length < 2) {
      setErrorMsg('Informe o nome completo do primeiro Supervisor.');
      return;
    }
    if (!/^\d{4}$/.test(pin)) {
      setErrorMsg('O PIN deve ter exatamente 4 dígitos numéricos.');
      return;
    }
    if (pin !== confirmPin) {
      setErrorMsg('Os dois campos de PIN não coincidem.');
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch('/api/auth/bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nome: cleanName, pin }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        token?: string;
        user?: AuthUser;
        error?: string;
      };
      if (!response.ok || !data.token || !data.user) {
        setErrorMsg(data.error || 'Não foi possível concluir o primeiro acesso.');
        return;
      }
      onAuthenticated(data.token, data.user);
    } catch {
      setErrorMsg('Não foi possível conectar ao servidor.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLoginSubmit = async (e?: React.FormEvent, explicitPin?: string) => {
    e?.preventDefault();
    if (submitting) return;
    setErrorMsg(null);

    const activePin = explicitPin ?? pin;
    const cleanName = selectedName.trim();
    if (!cleanName && !matchedMember) {
      setErrorMsg('Selecione ou digite seu nome.');
      return;
    }
    if (!/^\d{4}$/.test(activePin)) {
      setErrorMsg('Informe seu PIN de 4 dígitos.');
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(matchedMember ? { memberId: matchedMember.id } : {}),
          nome: cleanName,
          pin: activePin,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        token?: string;
        user?: AuthUser;
        error?: string;
      };
      if (!response.ok || !data.token || !data.user) {
        setErrorMsg(data.error || 'Nome ou PIN incorreto.');
        setPin('');
        return;
      }
      onAuthenticated(data.token, data.user);
    } catch {
      setErrorMsg('Não foi possível conectar ao servidor.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden">
        <div className="bg-emerald-950 text-white px-6 py-6 border-b border-emerald-800">
          <div className="flex items-center justify-between gap-4">
            <img
              src="/assets/aistudio/vlogo11-removebg-preview_8b4ec160.png"
              alt="Vibra Energia"
              className="h-8 w-auto object-contain block"
            />
            <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-200">
              Acesso Operacional
            </span>
          </div>
          <h1 className="mt-4 text-lg font-bold tracking-tight leading-snug">
            Livro de Ocorrência Digital
          </h1>
          <p className="text-xs text-emerald-200/90 mt-0.5">
            {status?.needsBootstrap
              ? 'Primeiro acesso — defina o Supervisor administrador'
              : 'Identifique-se com seu nome e PIN de 4 dígitos'}
          </p>
        </div>

        <div className="p-6">
          {loadingStatus ? (
            <div className="py-10 flex flex-col items-center justify-center gap-3 text-slate-600">
              <Loader2 className="w-7 h-7 animate-spin text-emerald-800" />
              <span className="text-sm font-medium">Conectando ao servidor...</span>
            </div>
          ) : !status || !status.configured || !status.schemaReady ? (
            <div className="space-y-4">
              <div className="flex items-start gap-3 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-950">
                <Database className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                <div className="text-xs space-y-1.5 leading-relaxed">
                  <p className="font-bold text-sm">
                    {!status?.configured
                      ? 'Banco Supabase ainda não configurado'
                      : 'Esquema SQL pendente no Supabase'}
                  </p>
                  <p>
                    {status?.error ||
                      'Configure SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no servidor e execute o arquivo supabase/schema.sql no SQL Editor da sua nova conta Supabase.'}
                  </p>
                </div>
              </div>
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={onEnterGuest}
                  className="w-full py-2.5 px-4 rounded-lg bg-emerald-900 hover:bg-emerald-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <UserRoundCheck className="w-4 h-4 text-amber-400" />
                  Acessar como Convidado
                </button>
                <button
                  type="button"
                  onClick={onRetryStatus}
                  className="w-full py-2.5 px-4 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs font-semibold inline-flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Verificar conexão novamente
                </button>
              </div>
              <p className="text-[11px] text-slate-500 text-center leading-relaxed">
                No modo convidado você pode navegar, testar o relatório, o preenchimento inteligente e a planilha de gerenciamento localmente antes de rodar o SQL.
              </p>
            </div>
          ) : status.needsBootstrap ? (
            <form onSubmit={(e) => void handleBootstrapSubmit(e)} className="space-y-4">
              <div className="flex items-start gap-2.5 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 leading-relaxed">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>
                  O banco de dados está pronto e vazio. Cadastre o primeiro{' '}
                  <strong>Supervisor</strong> abaixo para liberar o acesso e gerenciar
                  a equipe.
                </span>
              </div>

              <div>
                <label
                  htmlFor="bootstrap-name"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Nome do Supervisor
                </label>
                <input
                  id="bootstrap-name"
                  type="text"
                  required
                  autoFocus
                  value={selectedName}
                  onChange={(e) => setSelectedName(e.target.value)}
                  placeholder="Ex.: Carlos Silva"
                  className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-700">
                    Definir PIN de 4 dígitos
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowPin((prev) => !prev)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-emerald-800 cursor-pointer"
                  >
                    {showPin ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    {showPin ? 'Ocultar' : 'Mostrar'}
                  </button>
                </div>
                <FourDigitPinInput
                  idPrefix="bootstrap-pin"
                  value={pin}
                  onChange={setPin}
                  masked={!showPin}
                  disabled={submitting}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Confirmar PIN de 4 dígitos
                </label>
                <FourDigitPinInput
                  idPrefix="bootstrap-confirm"
                  value={confirmPin}
                  onChange={setConfirmPin}
                  masked={!showPin}
                  disabled={submitting}
                />
              </div>

              {errorMsg && (
                <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || !selectedName.trim() || pin.length < 4 || confirmPin.length < 4}
                className="w-full py-2.5 px-4 rounded-lg bg-emerald-900 hover:bg-emerald-800 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition cursor-pointer"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ShieldCheck className="w-4 h-4 text-amber-400" />
                )}
                <span>{submitting ? 'Criando acesso...' : 'Criar Supervisor e Entrar'}</span>
              </button>

              <button
                type="button"
                onClick={onEnterGuest}
                className="w-full py-2 px-4 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs font-semibold inline-flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <UserRoundCheck className="w-3.5 h-3.5 text-emerald-800" />
                Acessar como Convidado
              </button>
            </form>
          ) : (
            <form onSubmit={(e) => void handleLoginSubmit(e)} className="space-y-5">
              <div>
                <label
                  htmlFor="login-member-name"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Supervisor ou Líder de Turno (LT)
                </label>
                <SmartCombobox
                  id="login-member-name"
                  mode="person"
                  showChevron
                  value={selectedName}
                  onChange={(next) => {
                    setSelectedName(next);
                    setSelectedMemberId('');
                    if (errorMsg) setErrorMsg(null);
                  }}
                  onSelectOption={(opt) => {
                    setSelectedMemberId(opt.id);
                    setErrorMsg(null);
                    setTimeout(() => {
                      document.getElementById('login-pin-0')?.focus();
                    }, 30);
                  }}
                  options={memberOptions}
                  placeholder="Clique para selecionar ou digite seu nome"
                  emptyHint="Nenhum usuário ativo encontrado."
                  inputClassName="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />

                {matchedMember && (
                  <div className="mt-2.5 flex items-center gap-2.5 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200">
                    <PersonAvatar
                      name={matchedMember.nome}
                      avatarUrl={matchedMember.avatarUrl}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        {matchedMember.nome}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {matchedMember.role === 'supervisor'
                          ? 'Perfil Supervisor'
                          : 'Perfil Líder de Turno (LT)'}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-700">
                    PIN de acesso (4 dígitos)
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowPin((prev) => !prev)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-emerald-800 cursor-pointer"
                  >
                    {showPin ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    {showPin ? 'Ocultar' : 'Mostrar'}
                  </button>
                </div>
                <FourDigitPinInput
                  idPrefix="login-pin"
                  value={pin}
                  onChange={(next) => {
                    setPin(next);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  masked={!showPin}
                  disabled={submitting}
                  onComplete={(completedPin) => {
                    if (selectedName.trim()) {
                      void handleLoginSubmit(undefined, completedPin);
                    }
                  }}
                />
              </div>

              {errorMsg && (
                <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || !selectedName.trim() || pin.length < 4}
                className="w-full py-2.5 px-4 rounded-lg bg-emerald-900 hover:bg-emerald-800 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition cursor-pointer"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <KeyRound className="w-4 h-4 text-amber-400" />
                )}
                <span>{submitting ? 'Validando...' : 'Entrar no Turno'}</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
