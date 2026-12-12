import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Database,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldCheck,
  User,
  UserRoundCheck,
} from 'lucide-react';
import type { AuthStatusResponse, AuthUser } from '../types/report';
import { SmartCombobox, type SmartComboboxOption } from './SmartCombobox';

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
  leadingIcon?: React.ReactNode;
}

const FourDigitPinInput: React.FC<FourDigitPinInputProps> = ({
  idPrefix,
  value,
  onChange,
  masked,
  disabled,
  autoFocus,
  onComplete,
  leadingIcon,
}) => {
  const handleChange = (raw: string) => {
    const clean = raw.replace(/\D/g, '').slice(0, 4);
    onChange(clean);
    if (clean.length === 4) {
      onComplete?.(clean);
    }
  };

  return (
    <div className="relative">
      {leadingIcon && (
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 flex items-center text-emerald-800/75">
          {leadingIcon}
        </span>
      )}
      <input
        id={`${idPrefix}-0`}
        type={masked ? 'password' : 'text'}
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="one-time-code"
        maxLength={4}
        autoFocus={autoFocus}
        disabled={disabled}
        value={value}
        placeholder="4 dígitos"
        onChange={(e) => handleChange(e.target.value)}
        aria-label="PIN de 4 dígitos"
        className={`w-full h-10 ${leadingIcon ? 'pl-9 pr-3' : 'px-3'} text-sm font-mono-report font-semibold tracking-[0.25em] tabular-nums bg-white/90 text-slate-900 border border-white/60 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-amber-400 focus:border-amber-400 focus:bg-white disabled:bg-white/50 transition placeholder:tracking-normal placeholder:font-sans placeholder:font-normal placeholder:text-sm placeholder:text-slate-500`}
      />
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
      subtitle:
        m.funcao ||
        (m.role === 'superadmin'
          ? 'Super-Administrador'
          : m.role === 'admin'
            ? 'Administrador'
            : 'Colaborador'),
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
      setErrorMsg('Informe o nome de guerra do primeiro Superadministrador.');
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
    <div className="relative z-10 min-h-screen flex flex-col items-center justify-center p-4">
      <div className="relative w-full max-w-[340px] bg-emerald-950/30 backdrop-blur-md backdrop-saturate-150 border border-white/35 ring-1 ring-inset ring-white/25 rounded-2xl shadow-[0_24px_60px_-12px_rgba(0,0,0,0.75)] overflow-hidden">
        {/* Reflexo diagonal de vidro jateado */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 bg-gradient-to-br from-white/25 via-white/[0.06] to-emerald-950/20"
        />
        <div className="relative z-10 overflow-hidden bg-white text-emerald-950 px-5 py-5 border-b border-emerald-900/10">
          <img
            src="/src/assets/images/minimal_white_emerald_art_1796680040542.jpg"
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
            className="absolute inset-0 w-full h-full object-cover object-center opacity-95 pointer-events-none select-none"
          />
          <div className="relative z-10 flex items-center justify-center">
            <img
              src="/assets/aistudio/vlogo11-removebg-preview_8b4ec160.png"
              alt="Vibra Energia"
              className="h-[42px] w-auto object-contain block [filter:brightness(0)_saturate(100%)_invert(14%)_sepia(60%)_saturate(1400%)_hue-rotate(128deg)_brightness(92%)_contrast(98%)]"
            />
          </div>
          <h1 className="relative z-10 mt-3 text-center text-base font-bold tracking-tight leading-snug text-emerald-950">
            Livro de Ocorrência Digital
          </h1>
        </div>

        <div className="relative z-10 p-5">
          {loadingStatus ? (
            <div className="py-10 flex flex-col items-center justify-center gap-3 text-white">
              <Loader2 className="w-7 h-7 animate-spin text-amber-300" />
              <span className="text-sm font-medium drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">
                Conectando ao servidor...
              </span>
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
              <p className="text-[11px] text-emerald-100/90 text-center leading-relaxed drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">
                No modo convidado você pode navegar, testar o relatório, o preenchimento inteligente e a planilha de gerenciamento localmente antes de rodar o SQL.
              </p>
            </div>
          ) : status.needsBootstrap ? (
            <form onSubmit={(e) => void handleBootstrapSubmit(e)} className="space-y-4">
              <div className="flex items-start gap-2.5 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 leading-relaxed">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>
                  O banco de dados está pronto e vazio. Cadastre o primeiro{' '}
                  <strong>Superadministrador</strong> abaixo para liberar o acesso e
                  gerenciar os colaboradores.
                </span>
              </div>

              <div>
                <label
                  htmlFor="bootstrap-name"
                  className="block text-xs font-semibold text-white mb-1 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]"
                >
                  Nome de Guerra do Superadministrador
                </label>
                <input
                  id="bootstrap-name"
                  type="text"
                  required
                  autoFocus
                  value={selectedName}
                  onChange={(e) => setSelectedName(e.target.value)}
                  placeholder="Nome de Guerra"
                  className="w-full h-10 px-3 text-sm bg-white/90 text-slate-900 border border-white/60 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-amber-400 focus:bg-white placeholder:text-slate-500"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
                    Definir PIN de 4 dígitos
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowPin((prev) => !prev)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-emerald-100 hover:text-amber-300 cursor-pointer drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]"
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
                <label className="block text-xs font-semibold text-white mb-1.5 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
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
                <span>
                  {submitting ? 'Criando acesso...' : 'Criar Superadministrador e Entrar'}
                </span>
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
                  className="block text-xs font-semibold text-white mb-1.5 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]"
                >
                  Colaborador (Nome de Guerra)
                </label>
                <SmartCombobox
                  id="login-member-name"
                  mode="person"
                  showChevron
                  leadingIcon={<User className="w-4 h-4" />}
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
                  placeholder="Nome de Guerra"
                  emptyHint="Nenhum usuário ativo encontrado."
                  inputClassName="w-full px-3 py-2.5 text-sm bg-white/90 text-slate-900 border border-white/60 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-amber-400 focus:bg-white placeholder:text-slate-500"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
                    PIN de acesso (4 dígitos)
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowPin((prev) => !prev)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-emerald-100 hover:text-amber-300 cursor-pointer drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]"
                  >
                    {showPin ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    {showPin ? 'Ocultar' : 'Mostrar'}
                  </button>
                </div>
                <FourDigitPinInput
                  idPrefix="login-pin"
                  leadingIcon={<KeyRound className="w-4 h-4" />}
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
                className="w-full py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 disabled:hover:bg-emerald-600 disabled:cursor-not-allowed text-white text-sm font-bold tracking-wide shadow-md inline-flex items-center justify-center gap-2 transition cursor-pointer"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{submitting ? 'Validando...' : 'ACESSAR'}</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
