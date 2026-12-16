import { useRef, useState } from 'react';
import { Camera, Trash2 } from 'lucide-react';
import { useToast } from '../contexts/ToastContext';
import { removeAvatar, uploadAvatar } from '../services/avatars';
import { errorMessage } from '../services/db';
import Avatar from './Avatar';
import { Button } from './ui/Button';

export default function AvatarUploader({ userId, name }: { userId: string; name: string }) {
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<void>, ok: string) {
    setBusy(true);
    try {
      await fn();
      toast.success(ok);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  }

  return (
    <div className="flex items-center gap-4">
      <Avatar userId={userId} name={name} size={80} />
      <div className="flex flex-wrap gap-2">
        <input ref={input} type="file" accept="image/*" className="sr-only" aria-label="Escolher foto de perfil" onChange={(e) => { const f = e.target.files?.[0]; if (f) void run(() => uploadAvatar(userId, f), 'Foto atualizada.'); }} />
        <Button variant="secondary" loading={busy} onClick={() => input.current?.click()}><Camera size={16} aria-hidden /> Trocar foto</Button>
        <Button variant="ghost" disabled={busy} onClick={() => void run(() => removeAvatar(userId), 'Foto removida.')} aria-label="Remover foto"><Trash2 size={16} aria-hidden /></Button>
      </div>
    </div>
  );
}
