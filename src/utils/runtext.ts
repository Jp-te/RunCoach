/** Leitura de treinos de corrida escritos em texto livre (ex.: planilhas importadas de PDF). Nada aqui inventa valores: só organiza o que o professor escreveu. */

export type SegKind = 'run' | 'walk' | 'fast' | 'rest';
export interface RunSeg { minutes: number; label: string; kind: SegKind; /** etapa por distância (m); então `minutes` é 0 */ meters?: number; rep?: number; reps?: number }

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


// ---------------------------------------------------------------------------
// Guia de gravação para qualquer treino de corrida (por tempo, por distância ou tiros)
// ---------------------------------------------------------------------------

export interface Guide { segs: RunSeg[]; hasDistance: boolean; totalMin: number }
export interface GuideInput {
  main_part: string | null;
  warmup?: string | null;
  cooldown?: string | null;
  rest?: string | null;
  distance_m?: number | null;
  planned_time_s?: number | null;
}

const toMeters = (n: string, unit: string) => {
  const v = parseFloat(n.replace(/\./g, '').replace(',', '.'));
  return /km/i.test(unit) ? Math.round(parseFloat(n.replace(',', '.')) * 1000) : Math.round(v);
};

/** "1'30\"" → 1.5 · "2'" → 2 · "60–90s" → 1.5 (usa o maior) · "2 min" → 2 · inválido → null */
export function parseRestMinutes(text: string | null | undefined): number | null {
  if (!text) return null;
  const t = text.replace(/\s+/g, ' ').trim();
  const ms = t.match(/(\d+)\s*'\s*(\d{1,2})\s*"?/);
  if (ms) return Number(ms[1]) + Number(ms[2]) / 60;
  const range = t.match(/(\d+)\s*[–-]\s*(\d+)\s*(?:s|seg)/i);
  if (range) return Math.max(Number(range[1]), Number(range[2])) / 60;
  const sec = t.match(/(\d+)\s*(?:s|seg)\b/i);
  if (sec) return Number(sec[1]) / 60;
  const min = t.match(/(\d+(?:[.,]\d+)?)\s*(?:'|min)/i);
  return min ? Number(min[1].replace(',', '.')) : null;
}

function edgeSeg(text: string | null | undefined, kindHint: 'warm' | 'cool'): RunSeg | null {
  const m = (text ?? '').split(/\r?\n/).map((l) => l.trim()).find(Boolean)?.match(/^(?:aquec\.?|desaquec\.?)?\s*(\d{1,2})\s*(?:'|min)\s*(.*)$/i);
  if (!m) return null;
  const label = m[2].replace(/^[:\-–]\s*/, '').trim() || (kindHint === 'warm' ? 'aquecimento' : 'desaquecimento');
  return { minutes: Number(m[1]), label, kind: kindOf(label) === 'fast' ? 'run' : kindOf(label) };
}

export function buildGuide(w: GuideInput): Guide | null {
  const main = w.main_part ?? '';
  const finish = (segs: RunSeg[]): Guide | null => {
    if (!segs.length) return null;
    const hasDistance = segs.some((x) => x.meters);
    return { segs, hasDistance, totalMin: segs.reduce((n, x) => n + x.minutes, 0) };
  };
  const warm = edgeSeg(w.warmup, 'warm');
  const cool = edgeSeg(w.cooldown, 'cool');

  // 1) por tempo (alternando / sequência de etapas)
  const alt = parseAlternating(main);
  if (alt) return finish(alt.timeline);

  // 2) tiros por distância: "8' trote leve + 6x 400m (1'40"–1'45") | Pausa: 1'30" + 5' solto"
  const iv = main.match(/(\d{1,2})\s*[x×]\s*([\d.,]+)\s*(km|m)\b(?:\s*[^|+\n]*?\(([^)]*)\))?/i);
  if (iv) {
    const n = Number(iv[1]);
    const meters = toMeters(iv[2], iv[3]);
    if (n >= 1 && n <= 40 && meters >= 50) {
      const restText = main.match(/Pausa:\s*([^|+\n]+)/i)?.[1] ?? w.rest ?? null;
      const rest = parseRestMinutes(restText);
      const pace = iv[4]?.trim();
      const segs: RunSeg[] = [];
      const lead = main.slice(0, iv.index).match(/(?:aquec\.?\s*)?(\d{1,2})\s*(?:'|min)\s*([^+]*)\+\s*$/i);
      if (lead) segs.push({ minutes: Number(lead[1]), label: lead[2].trim() || 'aquecimento', kind: 'run' });
      else if (warm) segs.push(warm);
      for (let i = 0; i < n; i++) {
        segs.push({ minutes: 0, meters, label: `${meters >= 1000 ? meters / 1000 + ' km' : meters + ' m'}${pace ? ` · ritmo ${pace}` : ''}`, kind: 'fast', rep: i + 1, reps: n });
        if (rest && i < n - 1) segs.push({ minutes: rest, label: 'recuperação', kind: 'rest' });
      }
      const tail = main.slice((iv.index ?? 0) + iv[0].length).match(/\+\s*(\d{1,2})\s*(?:'|min)\s*([^+|]*)$/i);
      if (tail) segs.push({ minutes: Number(tail[1]), label: tail[2].trim() || 'desaquecimento', kind: kindOf(tail[2]) === 'fast' ? 'run' : kindOf(tail[2]) });
      else if (cool) segs.push(cool);
      return finish(segs);
    }
  }

  // 3) uma distância (contínuo longo, simulado, prova): "2.400m (Meta: …)" / "5 km contínuo"
  const one = main.match(/(?:^|[\s:+])([\d.,]{1,6})\s*(km|m)\b/i);
  if (one) {
    const meters = toMeters(one[1], one[2]);
    if (meters >= 200 && meters <= 60000) {
      const segs: RunSeg[] = [];
      const lead = main.slice(0, one.index).match(/(?:aquec\.?\s*)?(\d{1,2})\s*(?:'|min)\s*([^+]*)\+\s*$/i);
      if (lead) segs.push({ minutes: Number(lead[1]), label: lead[2].trim() || 'aquecimento', kind: 'run' });
      else if (warm) segs.push(warm);
      const race = /simulado|meta|prova|teste|taf/i.test(main);
      segs.push({ minutes: 0, meters, label: `${meters >= 1000 ? (meters / 1000).toString().replace('.', ',') + ' km' : meters + ' m'}${race ? ' · ritmo de prova' : ''}`, kind: race ? 'fast' : 'run' });
      if (cool) segs.push(cool);
      return finish(segs);
    }
  }

  // 4) por tempo corrido: "28 min corrida contínua em Z2" ou tempo planejado
  const t = main.match(/^\s*(\d{1,3})\s*(?:min|')/i);
  const minutes = t ? Number(t[1]) : w.planned_time_s ? Math.round(w.planned_time_s / 60) : 0;
  if (minutes > 0 && minutes <= 300) {
    const label = main.split(/\r?\n/)[0].replace(/^\s*\d{1,3}\s*(?:min|')\s*/i, '').trim() || 'corrida contínua';
    return finish([...(warm ? [warm] : []), { minutes, label, kind: kindOf(label) === 'rest' ? 'run' : kindOf(label) }, ...(cool ? [cool] : [])]);
  }

  // 5) só a distância planejada
  if (w.distance_m && w.distance_m >= 200) {
    return finish([...(warm ? [warm] : []), { minutes: 0, meters: w.distance_m, label: `${(w.distance_m / 1000).toString().replace('.', ',')} km`, kind: 'run' }, ...(cool ? [cool] : [])]);
  }
  return null;
}

export interface GuideTrack { idx: number; t0: number; d0: number }

/** Avança as etapas conforme o tempo (min) e a distância (m) já percorridos. Idempotente. */
export function advanceGuide(segs: RunSeg[], st: GuideTrack, tMin: number, dM: number): GuideTrack {
  let cur = st;
  for (let guard = 0; guard < segs.length + 1; guard++) {
    const seg = segs[cur.idx];
    if (!seg) break;
    if (seg.meters) {
      if (dM - cur.d0 < seg.meters) break;
      cur = { idx: cur.idx + 1, t0: tMin, d0: dM };
    } else {
      if (tMin - cur.t0 < seg.minutes) break;
      cur = { idx: cur.idx + 1, t0: cur.t0 + seg.minutes, d0: dM };
    }
  }
  return cur;
}
