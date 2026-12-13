import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

type Theme = 'light' | 'dark';
export type Accent = 'orange' | 'lime' | 'ice';
export const ACCENTS: { id: Accent; label: string; hint: string; swatch: string; meta: string }[] = [
  { id: 'lime', label: 'Verde-limão', hint: 'Energia e foco', swatch: '#C8F031', meta: '#0B0D10' },
  { id: 'orange', label: 'Laranja', hint: 'Quente e esportivo', swatch: '#F97316', meta: '#f97316' },
  { id: 'ice', label: 'Azul-gelo', hint: 'Frio e limpo', swatch: '#4CC9F0', meta: '#0B0D10' },
];
interface ThemeState {
  theme: Theme;
  toggle: () => void;
  accent: Accent;
  setAccent: (a: Accent) => void;
}
const ThemeContext = createContext<ThemeState | null>(null);

function initial(): Theme {
  try {
    const saved = localStorage.getItem('runcoach-theme');
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    /* armazenamento indisponível */
  }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function initialAccent(): Accent {
  try {
    const saved = localStorage.getItem('runcoach-accent');
    if (saved === 'lime' || saved === 'ice' || saved === 'orange') return saved;
  } catch {
    /* armazenamento indisponível */
  }
  return 'orange';
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(initial);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('runcoach-theme', theme);
    } catch {
      /* ignora */
    }
  }, [theme]);

  const [accent, setAccentState] = useState<Accent>(initialAccent);
  useEffect(() => {
    document.documentElement.dataset.accent = accent;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', ACCENTS.find((a) => a.id === accent)?.meta ?? '#f97316');
    try {
      localStorage.setItem('runcoach-accent', accent);
    } catch {
      /* ignora */
    }
  }, [accent]);
  const setAccent = useCallback((a: Accent) => setAccentState(a), []);

  const toggle = useCallback(() => setTheme((t) => (t === 'dark' ? 'light' : 'dark')), []);
  return <ThemeContext.Provider value={{ theme, toggle, accent, setAccent }}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme fora do ThemeProvider');
  return ctx;
}
