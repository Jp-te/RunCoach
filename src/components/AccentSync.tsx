import { useEffect, useRef } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';

/** Ao entrar, aplica a cor guardada na conta (vale em todos os aparelhos). Sem cor na conta, mantém a do aparelho. */
export default function AccentSync() {
  const { profile } = useAuth();
  const { setAccent } = useTheme();
  const done = useRef<string | null>(null);
  useEffect(() => {
    if (!profile || done.current === profile.id) return;
    done.current = profile.id;
    if (profile.accent) setAccent(profile.accent);
  }, [profile, setAccent]);
  return null;
}
