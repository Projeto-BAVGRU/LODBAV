const TARGET_SIZE = 256;
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Não foi possível ler a imagem selecionada.'));
    };
    img.src = objectUrl;
  });
}

export async function prepareAvatarBlob(file: File): Promise<Blob> {
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    throw new Error('Formato não suportado. Selecione uma imagem JPG, PNG ou WebP.');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('A imagem original é muito grande (máximo 10 MB antes do recorte).');
  }

  const img = await loadImageFromFile(file);
  const canvas = document.createElement('canvas');
  canvas.width = TARGET_SIZE;
  canvas.height = TARGET_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Não foi possível processar a imagem no navegador.');
  }

  const side = Math.min(img.naturalWidth, img.naturalHeight);
  const sx = (img.naturalWidth - side) / 2;
  const sy = (img.naturalHeight - side) / 2;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, side, side, 0, 0, TARGET_SIZE, TARGET_SIZE);

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', 0.86)
  );
  if (!blob) {
    throw new Error('Falha ao comprimir a foto do avatar.');
  }
  if (blob.size > MAX_UPLOAD_BYTES) {
    throw new Error('A imagem final excedeu o limite de 2 MB.');
  }
  return blob;
}

export async function uploadCatalogAvatar(
  file: File,
  authToken: string
): Promise<string> {
  const blob = await prepareAvatarBlob(file);
  const response = await fetch('/api/catalog/avatar', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${authToken}`,
      'Content-Type': blob.type || 'image/jpeg',
    },
    body: blob,
  });

  const data = (await response.json().catch(() => ({}))) as {
    avatarUrl?: string;
    error?: string;
  };

  if (!response.ok || !data.avatarUrl) {
    throw new Error(data.error || 'Falha ao enviar a foto de avatar.');
  }
  return data.avatarUrl;
}
