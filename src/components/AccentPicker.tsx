import { Check } from 'lucide-react';
import { ACCENTS, useTheme, type Accent } from '../contexts/ThemeContext';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { supabase } from '../integrations/supabase/client';

/** Escolha da cor de destaque do app (fica salva na conta e neste aparelho). */
export default function AccentPicker() {
  const { accent, setAccent } = useTheme();
  const { profile } = useAuth();
  const toast = useToast();
  async function choose(a: Accent) {
    setAccent(a);
    if (!profile) return;
    const { error } = await supabase.from('profiles').update({ accent: a }).eq('id', profile.id);
    if (error) toast.error('A cor foi aplicada, mas não consegui salvar na sua conta.');
  }
  return (
    <div role="radiogroup" aria-label="Cor de destaque" className="grid grid-cols-3 gap-2">
      {ACCENTS.map((a) => {
        const on = accent === a.id;
        return (
          <button
            key={a.id}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => void choose(a.id)}
            className={`flex flex-col items-center gap-2 rounded-2xl border-2 p-3 text-center transition ${on ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/20' : 'border-gray-200 dark:border-gray-800'}`}
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-full" style={{ background: a.swatch }}>
              {on && <Check size={20} color="#0B0D10" strokeWidth={3} aria-hidden />}
            </span>
            <span className="text-sm font-bold">{a.label}</span>
            <span className="text-[11px] text-gray-500 dark:text-gray-400">{a.hint}</span>
          </button>
        );
      })}
    </div>
  );
}
