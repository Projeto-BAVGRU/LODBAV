import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  Eye,
  EyeOff,
  Loader2,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AccessProfile,
  CatalogCollaborator,
  CatalogEntityKey,
  CatalogFleet,
  CatalogIsland,
} from '../types/report';
import { PersonAvatar } from './PersonAvatar';
import { uploadCatalogAvatar } from '../utils/avatarImage';

export type AnyCatalogItem =
  | CatalogCollaborator
  | CatalogFleet
  | CatalogIsland;

interface CatalogItemModalProps {
  isOpen: boolean;
  entity: CatalogEntityKey;
  editingItem: AnyCatalogItem | null;
  currentUserRole: AccessProfile;
  authToken: string;
  isGuest?: boolean;
  onGuestSave?: (payload: Record<string, unknown>, editingId: string | null) => void;
  onClose: () => void;
  onSaved: (message: string) => void;
}

const ENTITY_SINGULAR: Record<CatalogEntityKey, string> = {
  collaborators: 'Colaborador',
  fleets: 'Frota',
  islands: 'Ilha',
};

const ROLE_OPTIONS = [
  'Operador',
  'Líder de Turno (LT)',
  'Supervisor',
  'Gerência',
] as const;

function getAutoProfileForRole(funcao?: string | null): AccessProfile {
  const norm = (funcao ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
  if (!norm) return 'none';
  if (
    norm.includes('supervisor') ||
    norm.includes('geren') ||
    norm.includes('gestor') ||
    norm.includes('coordenad')
  ) {
    return 'admin';
  }
  if (norm === 'lt' || norm.includes('lider') || /\blt\b/.test(norm)) {
    return 'editor';
  }
  return 'none';
}

function normalizeRoleOption(raw?: string | null): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return 'Operador';
  const norm = trimmed
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[.\-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (
    norm === 'op de abastecimento' ||
    norm === 'operador de abastecimento' ||
    norm === 'operador' ||
    norm.includes('abastecimento')
  ) {
    return 'Operador';
  }
  if (norm === 'lt' || norm.includes('lider') || /\blt\b/.test(norm)) {
    return 'Líder de Turno (LT)';
  }
  if (norm.includes('supervisor')) return 'Supervisor';
  if (norm.includes('geren') || norm.includes('gestor') || norm.includes('coordenad')) {
    return 'Gerência';
  }
  return trimmed;
}

export const CatalogItemModal: React.FC<CatalogItemModalProps> = ({
  isOpen,
  entity,
  editingItem,
  currentUserRole,
  authToken,
  isGuest = false,
  onGuestSave,
  onClose,
  onSaved,
}) => {
  const isCollaborator = entity === 'collaborators';
  const isEditing = Boolean(editingItem);
  const canManageAccess = isGuest || currentUserRole === 'admin';
  const editingCollaborator =
    isCollaborator && editingItem ? (editingItem as CatalogCollaborator) : null;

  const [nome, setNome] = useState('');
  const [nomeCompleto, setNomeCompleto] = useState('');
  const [iso, setIso] = useState('');
  const [funcao, setFuncao] = useState('');
  const [accessProfile, setAccessProfile] = useState<AccessProfile>('none');
  const [pin, setPin] = useState('');
  const [clearPin, setClearPin] = useState(false);
  const [showPin, setShowPin] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const [codigo, setCodigo] = useState('');
  const [categoria, setCategoria] = useState('');

  const [numero, setNumero] = useState('');
  const [descricao, setDescricao] = useState('');

  const [ativo, setAtivo] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setPin('');
    setClearPin(false);
    setShowPin(false);

    if (!editingItem) {
      setNome('');
      setNomeCompleto('');
      setIso('');
      setFuncao('Operador');
      setAccessProfile('none');
      setAvatarUrl(null);
      setCodigo('');
      setCategoria('');
      setNumero('');
      setDescricao('');
      setAtivo(true);
      return;
    }

    setAtivo(Boolean(editingItem.ativo));

    if (entity === 'collaborators') {
      const c = editingItem as CatalogCollaborator;
      setNome(c.nome);
      setNomeCompleto(c.nomeCompleto ?? '');
      setIso(c.iso ?? '');
      setFuncao(normalizeRoleOption(c.funcao));
      setAccessProfile(c.accessProfile ?? 'none');
      setAvatarUrl(c.avatarUrl ?? null);
    } else if (entity === 'fleets') {
      const f = editingItem as CatalogFleet;
      setCodigo(f.codigo);
      setCategoria(f.categoria ?? '');
    } else {
      const i = editingItem as CatalogIsland;
      setNumero(i.numero);
      setDescricao(i.descricao ?? '');
    }
  }, [isOpen, entity, editingItem]);

  if (!isOpen) return null;

  const hasSystemAccess = accessProfile === 'admin' || accessProfile === 'editor';
  const existingHasPin = Boolean(editingCollaborator?.hasPin);

  const handleAvatarFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploadingAvatar(true);
    setErrorMsg(null);
    try {
      const url = await uploadCatalogAvatar(file, authToken);
      setAvatarUrl(url);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Falha ao enviar a foto de avatar.'
      );
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    let payload: Record<string, unknown> = { ativo };

    if (entity === 'collaborators') {
      if (nome.trim().length < 2) {
        setErrorMsg('Informe o nome de guerra do colaborador.');
        return;
      }
      const cleanIso = iso.trim();
      if (cleanIso !== '' && !/^\d{4}$/.test(cleanIso)) {
        setErrorMsg('O código ISO deve conter exatamente 4 dígitos numéricos.');
        return;
      }

      if (canManageAccess) {
        if (pin && !/^\d{4}$/.test(pin)) {
          setErrorMsg('O PIN deve conter exatamente 4 dígitos numéricos.');
          return;
        }
      }

      payload = {
        nome: nome.trim(),
        nomeCompleto: nomeCompleto.trim(),
        iso: cleanIso || null,
        funcao: funcao.trim(),
        avatarUrl,
        ativo,
      };

      if (canManageAccess) {
        payload.accessProfile = accessProfile;
        if (pin) {
          payload.pin = pin;
        } else if (clearPin) {
          payload.clearPin = true;
        }
      }
    } else if (entity === 'fleets') {
      if (!codigo.trim()) {
        setErrorMsg('Informe o código da frota (ex.: SRV-2125).');
        return;
      }
      payload = {
        codigo: codigo.trim().toUpperCase(),
        categoria: categoria.trim(),
        ativo,
      };
    } else {
      if (!numero.trim()) {
        setErrorMsg('Informe o número da ilha (ex.: 01).');
        return;
      }
      payload = {
        numero: numero.trim().toUpperCase(),
        descricao: descricao.trim(),
        ativo,
      };
    }

    if (isGuest && onGuestSave) {
      onGuestSave(payload, editingItem ? editingItem.id : null);
      onSaved(
        isEditing
          ? `${ENTITY_SINGULAR[entity]} atualizado (modo convidado).`
          : `${ENTITY_SINGULAR[entity]} cadastrado (modo convidado).`
      );
      onClose();
      return;
    }

    setSaving(true);
    try {
      const endpoint = isEditing
        ? `/api/catalog/${entity}/${encodeURIComponent(editingItem!.id)}`
        : `/api/catalog/${entity}`;
      const response = await fetch(endpoint, {
        method: isEditing ? 'PUT' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(payload),
      });

      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setErrorMsg(data.error || 'Não foi possível salvar o cadastro.');
        return;
      }

      onSaved(
        isEditing
          ? `${ENTITY_SINGULAR[entity]} atualizado com sucesso.`
          : `${ENTITY_SINGULAR[entity]} cadastrado com sucesso.`
      );
      onClose();
    } catch {
      setErrorMsg('Falha de rede ao salvar no servidor.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${isEditing ? 'Editar' : 'Novo'} ${ENTITY_SINGULAR[entity]}`}
      className="fixed inset-0 z-50 bg-slate-950/55 flex items-center justify-center p-4 no-print"
    >
      <div className="bg-white w-full max-w-lg max-h-[92vh] rounded-xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 bg-emerald-900 text-white flex items-center justify-between shrink-0">
          <h2 className="text-sm font-bold tracking-tight">
            {isEditing
              ? `Editar ${ENTITY_SINGULAR[entity]}`
              : `Novo ${ENTITY_SINGULAR[entity]}`}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="p-1 rounded text-emerald-200 hover:text-white hover:bg-emerald-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="p-5 space-y-4 overflow-y-auto"
        >
          {isCollaborator && (
            <>
              <div className="flex items-stretch gap-3.5 pr-3.5 rounded-lg bg-slate-50 border border-slate-200 overflow-hidden">
                <PersonAvatar
                  name={nome || 'Colaborador'}
                  avatarUrl={avatarUrl}
                  size="lg"
                  shape="square"
                  className="w-24 h-auto self-stretch"
                />
                <div className="py-3 space-y-1.5 flex-1 min-w-0">
                  <div className="text-xs font-semibold text-slate-700">
                    Foto de Perfil (opcional)
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Sem foto, as iniciais são geradas automaticamente.
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(e) => void handleAvatarFile(e)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploadingAvatar || isGuest}
                      onClick={() => fileInputRef.current?.click()}
                      title={
                        isGuest
                          ? 'Upload de foto disponível após conectar o Supabase'
                          : 'Enviar foto'
                      }
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {uploadingAvatar ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Camera className="w-3.5 h-3.5" />
                      )}
                      {isGuest
                        ? 'Iniciais automáticas (Convidado)'
                        : uploadingAvatar
                          ? 'Enviando...'
                          : avatarUrl
                            ? 'Trocar foto'
                            : 'Enviar foto'}
                    </button>
                    {avatarUrl && (
                      <button
                        type="button"
                        disabled={uploadingAvatar}
                        onClick={() => setAvatarUrl(null)}
                        className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-md transition cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Remover
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nome de Guerra <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    maxLength={120}
                    value={nome}
                    onChange={(e) => setNome(e.target.value)}
                    placeholder="Nome de Guerra"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    ISO (4 dígitos)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    value={iso}
                    onChange={(e) =>
                      setIso(e.target.value.replace(/\D/g, '').slice(0, 4))
                    }
                    placeholder="4 dígitos"
                    className="w-full px-3 py-2 text-sm font-mono-report tracking-widest bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nome Completo
                </label>
                <input
                  type="text"
                  maxLength={160}
                  value={nomeCompleto}
                  onChange={(e) => setNomeCompleto(e.target.value)}
                  placeholder="Nome completo"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Função
                </label>
                <select
                  value={funcao}
                  onChange={(e) => {
                    const nextFuncao = e.target.value;
                    setFuncao(nextFuncao);
                    if (canManageAccess) {
                      const autoProfile = getAutoProfileForRole(nextFuncao);
                      if (autoProfile === 'admin') {
                        setAccessProfile('admin');
                        setClearPin(false);
                      } else if (autoProfile === 'editor' && accessProfile === 'none') {
                        setAccessProfile('editor');
                        setClearPin(false);
                      }
                    }
                  }}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700 cursor-pointer"
                >
                  <option value="">Selecione a função</option>
                  {ROLE_OPTIONS.map((opt) => {
                    const isLeadershipRole = getAutoProfileForRole(opt) !== 'none';
                    return (
                      <option
                        key={opt}
                        value={opt}
                        disabled={!canManageAccess && isLeadershipRole}
                      >
                        {opt}
                      </option>
                    );
                  })}
                  {funcao && !(ROLE_OPTIONS as readonly string[]).includes(funcao) && (
                    <option value={funcao}>{funcao}</option>
                  )}
                </select>
                {canManageAccess ? (
                  <p className="mt-1 text-[11px] text-slate-500">
                    LTs recebem automaticamente acesso Editor; Supervisores e Gerência recebem Administrador.
                  </p>
                ) : (
                  <p className="mt-1 text-[11px] text-slate-500">
                    A promoção para LT, Supervisor ou Gerência é restrita a Administradores.
                  </p>
                )}
              </div>

              <div className="pt-2 border-t border-slate-200 space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Perfil de Acesso
                  </label>
                  <select
                    value={accessProfile}
                    disabled={!canManageAccess}
                    onChange={(e) => {
                      const next = e.target.value as AccessProfile;
                      setAccessProfile(next);
                      if (next !== 'none') {
                        setClearPin(false);
                      }
                    }}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700 disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
                  >
                    <option value="none">Sem Acesso</option>
                    <option value="editor">Editor (Criar e reeditar)</option>
                    <option value="admin">Administrador (CRUD completo)</option>
                  </select>
                  {!canManageAccess && (
                    <p className="mt-1 text-[11px] text-slate-500">
                      Somente Administradores podem conceder perfis Editor/Administrador ou gerenciar PINs.
                    </p>
                  )}
                </div>

                {canManageAccess && (
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-semibold text-slate-700">
                        {isEditing && existingHasPin
                          ? 'Redefinir PIN (4 dígitos — opcional)'
                          : 'PIN de acesso (4 dígitos)'}
                      </label>
                      <button
                        type="button"
                        onClick={() => setShowPin((prev) => !prev)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-emerald-800 cursor-pointer"
                      >
                        {showPin ? (
                          <EyeOff className="w-3 h-3" />
                        ) : (
                          <Eye className="w-3 h-3" />
                        )}
                        {showPin ? 'Ocultar' : 'Mostrar'}
                      </button>
                    </div>
                    <input
                      type={showPin ? 'text' : 'password'}
                      inputMode="numeric"
                      maxLength={4}
                      disabled={clearPin}
                      value={pin}
                      onChange={(e) =>
                        setPin(e.target.value.replace(/\D/g, '').slice(0, 4))
                      }
                      placeholder={
                        clearPin
                          ? 'PIN será removido'
                          : isEditing && existingHasPin
                            ? 'Manter PIN atual'
                            : '4 dígitos'
                      }
                      className="w-full px-3 py-2 text-sm font-mono-report tracking-widest bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700 disabled:bg-slate-100 disabled:text-slate-400"
                    />

                    {hasSystemAccess && !existingHasPin && !pin && (
                      <p className="mt-1 text-[11px] text-amber-700">
                        Defina um PIN de 4 dígitos para liberar o login deste usuário.
                      </p>
                    )}

                    {isEditing && existingHasPin && (
                      <label className="mt-2 flex items-center gap-2 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={clearPin}
                          onChange={(e) => {
                            setClearPin(e.target.checked);
                            if (e.target.checked) setPin('');
                          }}
                          className="w-3.5 h-3.5 rounded border-slate-300 text-red-600 focus:ring-red-600 cursor-pointer"
                        />
                        <span className="text-[11px] font-medium text-slate-600">
                          Remover PIN de acesso deste colaborador
                        </span>
                      </label>
                    )}
                  </div>
                )}
              </div>
            </>
          )}

          {entity === 'fleets' && (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Código da Frota <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  maxLength={32}
                  value={codigo}
                  onChange={(e) => setCodigo(e.target.value.toUpperCase())}
                  placeholder="Código da frota"
                  className="w-full px-3 py-2 text-sm font-mono-report uppercase bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Prefixo e número são indexados automaticamente para busca rápida (ex.: digitar 2125 sugere SRV-2125).
                </p>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Categoria / Tipo (opcional)
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={categoria}
                  onChange={(e) => setCategoria(e.target.value)}
                  placeholder="Categoria"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>
            </>
          )}

          {entity === 'islands' && (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Número da Ilha <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  maxLength={20}
                  value={numero}
                  onChange={(e) => setNumero(e.target.value.toUpperCase())}
                  placeholder="Número da ilha"
                  className="w-full px-3 py-2 text-sm font-mono-report uppercase bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Zeros à esquerda são preservados (ex.: 01, 02, 03).
                </p>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Descrição / Setor (opcional)
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={descricao}
                  onChange={(e) => setDescricao(e.target.value)}
                  placeholder="Descrição"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>
            </>
          )}

          <label className="flex items-center gap-2 pt-1 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={ativo}
              onChange={(e) => setAtivo(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700 cursor-pointer"
            />
            <span className="text-xs font-medium text-slate-700">
              Cadastro ativo (visível nas sugestões automáticas)
            </span>
          </label>

          {errorMsg && (
            <div className="flex items-start gap-2 p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              disabled={saving || uploadingAvatar}
              className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving || uploadingAvatar}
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
