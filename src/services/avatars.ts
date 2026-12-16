import { supabase } from '../integrations/supabase/client';

const BUCKET = 'avatars';
const TTL_S = 3600;
const path = (userId: string) => `${userId}/avatar.jpg`;

// cache de links temporários (a pasta é privada: o link expira em 1 h)
const cache = new Map<string, { url: string | null; exp: number }>();
const listeners = new Set<() => void>();
export const onAvatarChange = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

export async function getAvatarUrls(userIds: string[]): Promise<Record<string, string | null>> {
  const now = Date.now();
  const need = [...new Set(userIds)].filter((id) => !cache.get(id) || cache.get(id)!.exp < now);
  if (need.length) {
    const { data } = await supabase.storage.from(BUCKET).createSignedUrls(need.map(path), TTL_S);
    need.forEach((id, i) => cache.set(id, { url: data?.[i]?.signedUrl ?? null, exp: now + (TTL_S - 300) * 1000 }));
  }
  return Object.fromEntries(userIds.map((id) => [id, cache.get(id)?.url ?? null]));
}

/** Reduz para 256×256 (recorte central) em JPEG: arquivo pequeno e sem dados de localização (EXIF). */
async function resize(file: File, size = 256): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const side = Math.min(bmp.width, bmp.height);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Não foi possível processar a imagem neste navegador.');
  ctx.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, size, size);
  bmp.close();
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('Falha ao preparar a foto.'))), 'image/jpeg', 0.85));
}

export async function uploadAvatar(userId: string, file: File): Promise<void> {
  if (!file.type.startsWith('image/')) throw new Error('Escolha um arquivo de imagem.');
  const blob = await resize(file);
  const { error } = await supabase.storage.from(BUCKET).upload(path(userId), blob, { upsert: true, contentType: 'image/jpeg', cacheControl: '3600' });
  if (error) throw new Error('Não foi possível enviar a foto: ' + error.message);
  cache.delete(userId);
  listeners.forEach((f) => f());
}

export async function removeAvatar(userId: string): Promise<void> {
  const { error } = await supabase.storage.from(BUCKET).remove([path(userId)]);
  if (error) throw new Error('Não foi possível remover a foto: ' + error.message);
  cache.set(userId, { url: null, exp: Date.now() + TTL_S * 1000 });
  listeners.forEach((f) => f());
}
