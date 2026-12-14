/** Leitura de treinos de corrida escritos em texto livre (ex.: planilhas importadas de PDF). Nada aqui inventa valores: só organiza o que o professor escreveu. */

export type SegKind = 'run' | 'walk' | 'fast' | 'rest';
export interface RunSeg { minutes: number; label: string; kind: SegKind }

export const ZONES: Record<number, { name: string; hint: string; cls: string }> = {
  1: { name: 'Recuperação', hint: 'muito leve, conversa fácil', cls: 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200' },
  2: { name: 'Aeróbico leve', hint: 'dá para conversar', cls: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200' },
  3: { name: 'Moderado', hint: 'respiração mais forte', cls: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-200' },
  4: { name: 'Limiar', hint: 'forte e controlado', cls: 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-200' },
  5: { name: 'Máximo', hint: 'muito forte, curto', cls: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200' },
};

export function kindOf(label: string): SegKind {
  const l = label.toLowerCase();
  if (/caminh|andar|walk/.test(l)) return 'walk';
  if (/tiro|forte|r[aá]pid[oa]\b(?!.*caminh)|sprint|acelera|intens/.test(l) && !/caminh/.test(l)) return 'fast';
  if (/descans|parad|recupera[çc][aã]o passiva|pausa/.test(l)) return 'rest';
  return 'run';
}

export const zoneOf = (text: string | null | undefined): number | null => {
  const m = text?.match(/\bZ([1-5])\b/i);
  return m ? Number(m[1]) : null;
};

/** "28 min alternando: 4' trote Z2 + 1' caminhada rápida" → ciclos de trote/caminhada dentro do tempo total. */
export function parseAlternating(text: string | null | undefined): { total: number; cycle: RunSeg[]; timeline: RunSeg[]; cycles: number } | null {
  const m = text?.match(/(\d{1,3})\s*min[^:\n]*:\s*([^\n]+)/i);
  if (!m) return parseSteps(text);
  const total = Number(m[1]);
  const cycle: RunSeg[] = [];
  for (const part of m[2].split('+')) {
    const s = part.trim().match(/^(\d{1,2})\s*(?:'|min|minutos?)\s*(.+)$/i);
    if (!s) return null;
    cycle.push({ minutes: Number(s[1]), label: s[2].trim(), kind: kindOf(s[2]) });
  }
  const len = cycle.reduce((n, c) => n + c.minutes, 0);
  if (cycle.length < 2 || len <= 0 || len > total) return null;
  const timeline: RunSeg[] = [];
  let left = total;
  while (left > 0 && timeline.length < 80) {
    for (const c of cycle) {
      if (left <= 0) break;
      const mm = Math.min(c.minutes, left);
      timeline.push({ ...c, minutes: mm });
      left -= mm;
    }
  }
  return { total, cycle, timeline, cycles: Math.round((total / len) * 10) / 10 };
}

export type Token = { t: 'text' | 'num' | 'zone'; v: string };
const TOKEN_RE = /(\bZ[1-5]\b|\d{1,2}:\d{2}(?:\s*\/\s*km)?|\d+(?:[.,]\d+)?\s*(?:km|min|seg|m|h)\b|\d+(?:[.,]\d+)?'(?:\d{1,2}")?|\d+\s*[x×]\s*\d+(?:[.,]\d+)?\s*(?:km|m|min|')?)/gi;

/** Separa números/zonas/ritmos para destacá-los no texto. */
export function tokenize(line: string): Token[] {
  const out: Token[] = [];
  let last = 0;
  for (const m of line.matchAll(TOKEN_RE)) {
    const i = m.index ?? 0;
    if (i > last) out.push({ t: 'text', v: line.slice(last, i) });
    out.push({ t: /^Z[1-5]$/i.test(m[0]) ? 'zone' : 'num', v: m[0] });
    last = i + m[0].length;
  }
  if (last < line.length) out.push({ t: 'text', v: line.slice(last) });
  return out;
}

export const linesOf = (text: string | null | undefined): string[] =>
  (text ?? '').split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-•*]|\d+[.)])\s*/, '').trim()).filter(Boolean);

/** Emoji de uma etapa pelo que está escrito. */
export function stepEmoji(line: string): string {
  const l = line.toLowerCase();
  if (/caminh/.test(l) && !/trote|corr/.test(l)) return '🚶';
  if (/tiro|sprint|acelera|intervalad|\d+\s*[x×]\s*\d/.test(l)) return '⚡';
  if (/alongam|mobilidade/.test(l)) return '🧘';
  if (/descans|recupera/.test(l)) return '💤';
  if (/trote|corrida|correr|rodagem|ritmo|cont[ií]nu/.test(l)) return '🏃';
  if (/\bkm\b|\d\s*m\b/.test(l)) return '📏';
  return '🔹';
}

const SEG_RE = /^(\d{1,3})\s*(?:'|min|minutos?)\s*(.+)$/i;

/** "5' caminhada + 4x (5' trote Z2 / 1' caminhada) + 5' solto" → linha do tempo etapa a etapa. */
export function parseSteps(text: string | null | undefined): { total: number; cycle: RunSeg[]; timeline: RunSeg[]; cycles: number } | null {
  const line = (text ?? '').split(/\r?\n/).map((l) => l.trim()).find((l) => /\d\s*(?:'|min)/.test(l) && l.includes('+'));
  if (!line) return null;
  // separa por "+" fora de parênteses
  const parts: string[] = [];
  let depth = 0, cur = '';
  for (const ch of line) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === '+' && depth === 0) { parts.push(cur.trim()); cur = ''; } else cur += ch;
  }
  parts.push(cur.trim());
  const seg = (t: string): RunSeg | null => {
    const s = t.trim().match(SEG_RE);
    return s ? { minutes: Number(s[1]), label: s[2].trim(), kind: kindOf(s[2]) } : null;
  };
  const timeline: RunSeg[] = [];
  for (const p of parts) {
    const rep = p.match(/^(\d{1,2})\s*[x×]\s*\((.+)\)$/i);
    if (rep) {
      const inner = rep[2].split(/[\/,;]/).map(seg);
      if (inner.some((x) => !x)) return null;
      for (let i = 0; i < Number(rep[1]); i++) timeline.push(...(inner as RunSeg[]).map((x) => ({ ...x })));
    } else {
      const one = seg(p);
      if (!one) return null;
      timeline.push(one);
    }
  }
  const total = timeline.reduce((n, x) => n + x.minutes, 0);
  if (timeline.length < 2 || total <= 0 || total > 300) return null;
  return { total, cycle: [], timeline, cycles: 1 };
}
