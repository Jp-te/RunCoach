import { useEffect, useState } from 'react';
import clsx from 'clsx';
import { getAvatarUrls, onAvatarChange } from '../services/avatars';

const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('') || '?';

interface Props {
  /** id do usuário (auth) dono da foto; sem ele mostra só as iniciais */
  userId?: string | null;
  name: string;
  size?: number;
  className?: string;
}

export default function Avatar({ userId, name, size = 44, className }: Props) {
  const [url, setUrl] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => onAvatarChange(() => setTick((t) => t + 1)), []);
  useEffect(() => {
    let off = false;
    if (!userId) {
      setUrl(null);
      return;
    }
    getAvatarUrls([userId]).then((m) => !off && setUrl(m[userId] ?? null)).catch(() => !off && setUrl(null));
    return () => {
      off = true;
    };
  }, [userId, tick]);

  return (
    <span
      className={clsx('grid shrink-0 place-items-center overflow-hidden rounded-full bg-gray-200 font-display text-gray-700 dark:bg-gray-800 dark:text-gray-200', className)}
      style={{ width: size, height: size, fontSize: size * 0.42 }}
      aria-hidden
    >
      {url ? <img src={url} alt="" className="h-full w-full object-cover" onError={() => setUrl(null)} /> : initials(name)}
    </span>
  );
}
