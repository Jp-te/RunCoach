import { Flame, Snowflake, Target, Lightbulb, TriangleAlert, CalendarDays } from 'lucide-react';
import type { ReactNode } from 'react';
import type { WorkoutFields } from '../types';
import { ZONES, linesOf, parseAlternating, stepEmoji, tokenize, zoneOf, type SegKind } from '../utils/runtext';
import { formatDistance, formatDuration, formatPace } from '../utils/format';

const SEG_CLS: Record<SegKind, string> = {
  run: 'bg-orange-500', walk: 'bg-emerald-500', fast: 'bg-red-500', rest: 'bg-sky-400',
};
const SEG_LABEL: Record<SegKind, string> = { run: 'Trote/corrida', walk: 'Caminhada', fast: 'Forte', rest: 'Descanso' };

function Rich({ text }: { text: string }) {
  return (
    <>
      {tokenize(text).map((t, i) =>
        t.t === 'zone' ? <span key={i} className={`mx-0.5 rounded-md px-1.5 py-0.5 text-xs font-bold ${ZONES[Number(t.v.slice(1))].cls}`}>{t.v.toUpperCase()}</span>
        : t.t === 'num' ? <b key={i} className="font-extrabold text-brand-700 dark:text-brand-300">{t.v}</b>
        : <span key={i}>{t.v}</span>
      )}
    </>
  );
}

function Block({ icon, title, accent, children }: { icon: ReactNode; title: string; accent?: boolean; children: ReactNode }) {
  return (
    <section className={`rounded-2xl border p-3 ${accent ? 'border-brand-300 bg-brand-50/60 dark:border-brand-700 dark:bg-brand-950/20' : 'border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900'}`}>
      <h4 className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-gray-500 dark:text-gray-400">{icon}{title}</h4>
      {children}
    </section>
  );
}

function Steps({ lines }: { lines: string[] }) {
  return (
    <ul className="space-y-1.5">
      {lines.map((l, i) => (
        <li key={i} className="flex gap-2.5 text-[15px] leading-snug">
          <span className="mt-0.5 shrink-0 text-lg leading-none" aria-hidden>{stepEmoji(l)}</span>
          <span className="min-w-0"><Rich text={l} /></span>
        </li>
      ))}
    </ul>
  );
}

/** Treino de corrida/caminhada em etapas: resumo, aquecimento → parte principal → desaquecimento, barra dos ciclos e orientações. */
export default function RunPlan({ w }: { w: WorkoutFields }) {
  const alt = parseAlternating(w.main_part);
  const zones = Array.from(new Set([w.main_part, w.warmup, w.cooldown].map(zoneOf).filter((z): z is number => z != null)));
  const tiles: [string, string][] = [];
  if (w.planned_time_s != null) tiles.push(['Tempo', formatDuration(w.planned_time_s)]);
  else if (alt) tiles.push(['Tempo', `${alt.total} min`]);
  if (w.distance_m != null) tiles.push(['Distância', formatDistance(w.distance_m)]);
  if (w.planned_pace_s != null) tiles.push(['Ritmo', formatPace(w.planned_pace_s)]);
  if (zones.length) tiles.push(['Zona', zones.map((z) => `Z${z}`).join(' · ')]);

  const guide = linesOf(w.notes);
  const warns = guide.filter((l) => /^obs/i.test(l));
  const caps = guide.filter((l) => !/^obs/i.test(l) && l === l.toUpperCase() && /[A-ZÀ-Ú]{4}/.test(l));
  const tips = guide.filter((l) => !warns.includes(l) && !caps.includes(l));

  return (
    <div className="space-y-3">
      {tiles.length > 0 && (
        <div className={`grid gap-2 text-center ${tiles.length >= 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
          {tiles.slice(0, 4).map(([k, v]) => (
            <div key={k} className="rounded-2xl bg-gray-100 px-2 py-2.5 dark:bg-gray-800">
              <p className="text-lg font-extrabold leading-tight">{v}</p>
              <p className="text-[11px] uppercase tracking-wide text-gray-500">{k}</p>
            </div>
          ))}
        </div>
      )}

      {w.warmup && <Block icon={<Flame size={14} />} title="Aquecimento"><Steps lines={linesOf(w.warmup)} /></Block>}

      {w.main_part && (
        <Block icon={<Target size={14} />} title="Parte principal" accent>
          <Steps lines={linesOf(w.main_part)} />
          {alt && (
            <div className="mt-3">
              <div className="flex h-5 overflow-hidden rounded-full ring-1 ring-black/5" role="img" aria-label={`Linha do tempo: ${alt.cycle.map((c) => `${c.minutes} min ${c.label}`).join(' + ')}, repetidos até ${alt.total} minutos`}>
                {alt.timeline.map((s, i) => <span key={i} className={`${SEG_CLS[s.kind]} ${i > 0 ? 'border-l border-white/70 dark:border-gray-900' : ''}`} style={{ width: `${(100 * s.minutes) / alt.total}%` }} />)}
              </div>
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-gray-600 dark:text-gray-400">
                <span className="flex flex-wrap gap-x-3">
                  {alt.cycle.map((c, i) => <span key={i} className="flex items-center gap-1"><span className={`h-2.5 w-2.5 rounded-full ${SEG_CLS[c.kind]}`} />{c.minutes} min · {SEG_LABEL[c.kind]}</span>)}
                </span>
                <span>≈ {String(alt.cycles).replace('.', ',')} ciclos em {alt.total} min</span>
              </div>
            </div>
          )}
        </Block>
      )}

      {w.cooldown && <Block icon={<Snowflake size={14} />} title="Desaquecimento"><Steps lines={linesOf(w.cooldown)} /></Block>}

      {zones.length > 0 && (
        <div className="space-y-1">
          {zones.map((z) => (
            <p key={z} className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-400">
              <span className={`rounded-md px-1.5 py-0.5 font-bold ${ZONES[z].cls}`}>Z{z}</span>
              {ZONES[z].name} — {ZONES[z].hint}
            </p>
          ))}
        </div>
      )}

      {caps.map((c, i) => (
        <p key={i} className="flex items-center gap-2 rounded-xl bg-violet-50 px-3 py-2 text-xs font-bold uppercase tracking-wide text-violet-800 dark:bg-violet-950/40 dark:text-violet-200"><CalendarDays size={14} className="shrink-0" />{c}</p>
      ))}
      {tips.length > 0 && (
        <div className="flex gap-2 rounded-2xl bg-sky-50 p-3 text-sm text-sky-900 dark:bg-sky-950/40 dark:text-sky-200">
          <Lightbulb size={18} className="mt-0.5 shrink-0" /><div className="space-y-0.5">{tips.map((l, i) => <p key={i}>{l}</p>)}</div>
        </div>
      )}
      {warns.length > 0 && (
        <div className="flex gap-2 rounded-2xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <TriangleAlert size={18} className="mt-0.5 shrink-0" /><div className="space-y-0.5">{warns.map((l, i) => <p key={i}>{l}</p>)}</div>
        </div>
      )}
    </div>
  );
}
