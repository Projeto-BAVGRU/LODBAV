import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  ExternalLink,
  FileText,
  Loader2,
  Paperclip,
  Trash2,
  X,
  ZoomIn,
} from 'lucide-react';
import { ReportAttachment } from '../types/report';

const MAX_ATTACHMENTS = 20;
const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
const COMPRESS_THRESHOLD_BYTES = 1.2 * 1024 * 1024; // 1.2 MB
const MAX_IMAGE_DIMENSION = 1800;

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function isImageAttachment(att: Pick<ReportAttachment, 'mimeType'>): boolean {
  return att.mimeType.startsWith('image/');
}

function isSafeDisplayUrl(url: string): boolean {
  if (!url) return false;
  return (
    url.startsWith('https://') ||
    url.startsWith('http://') ||
    url.startsWith('blob:')
  );
}

/**
 * Optimizes large mobile camera photos into a real binary Blob using canvas.toBlob
 * (never uses Base64 / data URLs). PDFs and compact images are kept untouched.
 */
async function prepareBinaryFileForUpload(
  file: File
): Promise<{ blob: Blob; fileName: string; mimeType: string }> {
  const mimeType = file.type || '';
  if (!mimeType.startsWith('image/')) {
    return { blob: file, fileName: file.name, mimeType };
  }

  let objectUrl: string | null = null;
  try {
    objectUrl = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Falha ao ler a imagem selecionada.'));
      el.src = objectUrl!;
    });

    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    const maxSide = Math.max(width, height);

    const needsResize = maxSide > MAX_IMAGE_DIMENSION;
    const needsCompress = file.size > COMPRESS_THRESHOLD_BYTES;

    if (!needsResize && !needsCompress) {
      return { blob: file, fileName: file.name, mimeType };
    }

    const scale = needsResize ? MAX_IMAGE_DIMENSION / maxSide : 1;
    const targetWidth = Math.max(1, Math.round(width * scale));
    const targetHeight = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { blob: file, fileName: file.name, mimeType };
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetWidth, targetHeight);
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    const targetMime = mimeType === 'image/webp' ? 'image/webp' : 'image/jpeg';
    const compressedBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, targetMime, 0.84)
    );

    if (!compressedBlob || compressedBlob.size >= file.size && !needsResize) {
      return { blob: file, fileName: file.name, mimeType };
    }

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'foto';
    const nextExt = targetMime === 'image/webp' ? 'webp' : 'jpg';
    return {
      blob: compressedBlob,
      fileName: `${baseName}.${nextExt}`,
      mimeType: targetMime,
    };
  } catch {
    return { blob: file, fileName: file.name, mimeType };
  } finally {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

interface AttachmentLightboxProps {
  attachment: ReportAttachment | null;
  onClose: () => void;
}

export const AttachmentLightbox: React.FC<AttachmentLightboxProps> = ({
  attachment,
  onClose,
}) => {
  useEffect(() => {
    if (!attachment) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [attachment, onClose]);

  if (!attachment || !isSafeDisplayUrl(attachment.url)) return null;

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={`Visualização do anexo ${attachment.fileName}`}
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-4xl max-h-[92vh] bg-white rounded-xl shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 bg-slate-50">
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900 truncate">
              {attachment.caption || attachment.fileName}
            </p>
            <p className="text-[11px] text-slate-500 truncate">
              {attachment.fileName} · {formatFileSize(attachment.sizeBytes)}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href={attachment.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 text-xs font-semibold transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Abrir
            </a>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200 transition-colors"
              aria-label="Fechar visualização"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto bg-slate-900 flex items-center justify-center p-3 sm:p-5">
          <img
            src={attachment.url}
            alt={attachment.caption || attachment.fileName}
            className="max-w-full max-h-[75vh] object-contain rounded"
          />
        </div>
      </div>
    </div>
  );
};

interface ReportAttachmentsManagerProps {
  attachments: ReportAttachment[];
  onChange: (next: ReportAttachment[]) => void;
  isGuest: boolean;
  authToken: string | null;
  uploadedByName?: string;
  disabled?: boolean;
}

export const ReportAttachmentsManager: React.FC<ReportAttachmentsManagerProps> = ({
  attachments,
  onChange,
  isGuest,
  authToken,
  uploadedByName,
  disabled = false,
}) => {
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgressText, setUploadProgressText] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [previewItem, setPreviewItem] = useState<ReportAttachment | null>(null);

  const remainingSlots = Math.max(0, MAX_ATTACHMENTS - attachments.length);

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || disabled) return;
    setErrorMessage(null);

    const selectedFiles = Array.from(fileList);
    if (selectedFiles.length > remainingSlots) {
      setErrorMessage(
        `Limite de ${MAX_ATTACHMENTS} anexos por relatório. Você pode adicionar mais ${remainingSlots}.`
      );
      return;
    }

    setIsUploading(true);
    const uploadedItems: ReportAttachment[] = [];
    const errors: string[] = [];

    try {
      for (let idx = 0; idx < selectedFiles.length; idx += 1) {
        const rawFile = selectedFiles[idx];
        setUploadProgressText(
          `Enviando ${idx + 1} de ${selectedFiles.length}...`
        );

        const rawType = rawFile.type.toLowerCase();
        const inferredAllowed =
          ALLOWED_MIME_TYPES.has(rawType) ||
          (!rawType && /\.(jpe?g|png|webp|pdf)$/i.test(rawFile.name));

        if (!inferredAllowed) {
          errors.push(
            `"${rawFile.name}": formato não permitido (use JPEG, PNG, WebP ou PDF).`
          );
          continue;
        }

        const prepared = await prepareBinaryFileForUpload(rawFile);

        if (prepared.blob.size > MAX_FILE_SIZE_BYTES) {
          errors.push(`"${rawFile.name}": excede o limite de 10 MB.`);
          continue;
        }

        if (isGuest || !authToken) {
          const blobUrl = URL.createObjectURL(prepared.blob);
          uploadedItems.push({
            id:
              typeof crypto !== 'undefined' && 'randomUUID' in crypto
                ? crypto.randomUUID()
                : `att-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            url: blobUrl,
            fileName: prepared.fileName || 'anexo',
            mimeType:
              prepared.mimeType ||
              (prepared.fileName.toLowerCase().endsWith('.pdf')
                ? 'application/pdf'
                : 'image/jpeg'),
            sizeBytes: prepared.blob.size,
            caption: '',
            uploadedAt: new Date().toISOString(),
            uploadedByName: uploadedByName || 'Operador',
          });
          continue;
        }

        try {
          const response = await fetch('/api/reports/attachments', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${authToken}`,
              'Content-Type': prepared.mimeType || 'application/octet-stream',
              'X-File-Name': encodeURIComponent(prepared.fileName || 'anexo'),
            },
            body: prepared.blob,
          });

          const payload = await response.json().catch(() => null);
          if (!response.ok || !payload?.attachment) {
            errors.push(
              payload?.error ||
                `Falha ao enviar "${rawFile.name}" (HTTP ${response.status}).`
            );
            continue;
          }

          uploadedItems.push(payload.attachment as ReportAttachment);
        } catch {
          errors.push(`Erro de conexão ao enviar "${rawFile.name}".`);
        }
      }

      if (uploadedItems.length > 0) {
        onChange([...attachments, ...uploadedItems]);
      }
      if (errors.length > 0) {
        setErrorMessage(errors.join(' '));
      }
    } finally {
      setIsUploading(false);
      setUploadProgressText('');
      if (cameraInputRef.current) cameraInputRef.current.value = '';
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleUpdateCaption = (id: string, caption: string) => {
    onChange(
      attachments.map((item) =>
        item.id === id ? { ...item, caption } : item
      )
    );
  };

  const handleRemove = (id: string) => {
    onChange(attachments.filter((item) => item.id !== id));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={disabled || isUploading || remainingSlots === 0}
            onClick={() => cameraInputRef.current?.click()}
            className="inline-flex [@media(min-width:1024px)_and_(pointer:fine)]:hidden items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer"
          >
            {isUploading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Camera className="w-4 h-4" />
            )}
            Tirar Foto
          </button>

          <button
            type="button"
            disabled={disabled || isUploading || remainingSlots === 0}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 hover:border-emerald-600 disabled:opacity-50 disabled:cursor-not-allowed text-slate-800 text-sm font-semibold shadow-xs transition-colors cursor-pointer"
          >
            <Paperclip className="w-4 h-4 text-emerald-700" />
            Anexar Arquivo
          </button>

          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => handleFilesSelected(e.target.files)}
          />
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            multiple
            className="hidden"
            onChange={(e) => handleFilesSelected(e.target.files)}
          />
        </div>

        <div className="text-xs text-slate-500">
          {isUploading ? (
            <span className="font-semibold text-emerald-700">
              {uploadProgressText || 'Enviando...'}
            </span>
          ) : (
            <span>
              JPEG, PNG, WebP ou PDF · até 10 MB ({attachments.length}/{MAX_ATTACHMENTS})
            </span>
          )}
        </div>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start justify-between gap-2 px-3.5 py-2.5 rounded-lg border border-rose-200 bg-rose-50 text-xs font-medium text-rose-800"
        >
          <span>{errorMessage}</span>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="text-rose-600 hover:text-rose-900 shrink-0"
            aria-label="Fechar aviso"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {attachments.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50/70 px-4 py-5 text-center">
          <p className="text-xs text-slate-500">
            Nenhum anexo adicionado. Use os botões acima para fotografar ou anexar PTs, registros de frota ou evidências do turno.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {attachments.map((item) => {
            const isImg = isImageAttachment(item);
            const safeUrl = isSafeDisplayUrl(item.url) ? item.url : '';

            return (
              <div
                key={item.id}
                className="group rounded-lg border border-slate-200 bg-white shadow-xs overflow-hidden flex flex-col"
              >
                {isImg && safeUrl ? (
                  <button
                    type="button"
                    onClick={() => setPreviewItem(item)}
                    className="relative h-36 w-full bg-slate-100 overflow-hidden text-left focus:outline-none focus:ring-2 focus:ring-emerald-600 cursor-pointer"
                    title="Clique para ampliar"
                  >
                    <img
                      src={safeUrl}
                      alt={item.caption || item.fileName}
                      loading="lazy"
                      className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                    />
                    <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900/75 text-white text-[10px] font-semibold">
                      <ZoomIn className="w-3 h-3" />
                      Ampliar
                    </span>
                  </button>
                ) : (
                  <div className="h-36 w-full bg-slate-50 border-b border-slate-100 flex flex-col items-center justify-center gap-2 px-3">
                    <div className="w-11 h-11 rounded-lg bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-700">
                      <FileText className="w-6 h-6" />
                    </div>
                    {safeUrl ? (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-900 hover:underline"
                      >
                        Abrir PDF
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    ) : (
                      <span className="text-xs text-slate-400">Documento PDF</span>
                    )}
                  </div>
                )}

                <div className="p-2.5 flex-1 flex flex-col gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p
                        className="text-xs font-semibold text-slate-800 truncate"
                        title={item.fileName}
                      >
                        {item.fileName}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {formatFileSize(item.sizeBytes)}
                      </p>
                    </div>
                    {!disabled && (
                      <button
                        type="button"
                        onClick={() => handleRemove(item.id)}
                        className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors shrink-0 cursor-pointer"
                        title="Remover anexo"
                        aria-label={`Remover ${item.fileName}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  <input
                    type="text"
                    value={item.caption ?? ''}
                    disabled={disabled}
                    maxLength={140}
                    onChange={(e) => handleUpdateCaption(item.id, e.target.value)}
                    placeholder="Legenda opcional (ex.: PT 0142, Avaria SRV-2125)"
                    className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-200 bg-slate-50 focus:bg-white focus:border-emerald-600 focus:outline-none text-slate-800 placeholder:text-slate-400"
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      <AttachmentLightbox
        attachment={previewItem}
        onClose={() => setPreviewItem(null)}
      />
    </div>
  );
};
