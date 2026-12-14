import { useEffect, useRef, useState } from 'react';
import { ChevronDown, CheckCircle2 } from 'lucide-react';
import type { WorkoutFields } from '../types';
import { ZONES, linesOf, parseAlternating, stepEmoji, tokenize, zoneOf, type SegKind } from '../utils/runtext';

const BAR: Record<SegKind, string> = { run: '#FF9442', walk: '#34D399', fast: '#EF4444', rest: '#38BDF8' };
const DIM: Record<SegKind, string> = { run: '#5A3A22', walk: '#1F3A33', fast: '#4A1F22', rest: '#1F3342' };
const NAME: Record<SegKind, string> = { run: 'Trote', walk: 'Caminhada', fast: 'Forte', rest: 'Descanso' };
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, Math.floor(s % 60))).padStart(2, '0')}`;
const spoken = (label: string) => label.replace(/\bZ[1-5]\b/gi, '').replace(/\s+/g, ' ').trim();

function Rich({ text }: { text: string }) {
  return (
    <>
      {tokenize(text).map((t, i) =>
        t.t === 'zone' ? <span key={i} className="mx-0.5 rounded-md bg-white/15 px-1.5 py-0.5 text-xs font-bold">{t.v.toUpperCase()}</span>
        : t.t === 'num' ? <b key={i} className="font-extrabold text-brand-300">{t.v}</b>
        : <span key={i}>{t.v}</span>
      )}
    </>
  );
}

interface Props {
  w: WorkoutFields & { name: string };
  /** Segundos de treino gravados (sem as pausas). */
  elapsedS: number;
  recording: boolean;
  voice: boolean;
  speak: (t: string) => void;
}

/** Painel do plano na tela de gravação: o que fazer agora e o que vem depois. */
export default function RunGuide({ w, elapsedS, recording, voice, speak }: Props) {
  const alt = parseAlternating(w.main_part);
  const [open, setOpen] = useState(false);
  const lastIdx = useRef(-1);

  // posição dentro da linha do tempo (em minutos de treino)
  let idx = -1, segLeft = 0, segEnd = 0, done = false;
  if (alt) {
    const t = elapsedS / 60;
    let acc = 0;
    for (let i = 0; i < alt.timeline.length; i++) {
      acc += alt.timeline[i].minutes;
      if (t < acc) { idx = i; segEnd = acc; break; }
    }
    if (idx === -1) done = true;
    else segLeft = Math.max(0, (segEnd - t) * 60);
  }
  const seg = alt && idx >= 0 ? alt.timeline[idx] : null;
  const next = alt && idx >= 0 ? alt.timeline[idx + 1] ?? null : null;

  useEffect(() => {
    if (!alt || !voice || !recording || elapsedS <= 0) return;
    const i = done ? alt.timeline.length : idx;
    if (i === lastIdx.current) return;
    lastIdx.current = i;
    speak(done ? 'Treino do dia concluído. Você pode finalizar ou continuar livre.' : `${spoken(alt.timeline[i].label) || NAME[alt.timeline[i].kind]}. ${alt.timeline[i].minutes} ${alt.timeline[i].minutes === 1 ? 'minuto' : 'minutos'}.`);
  });

  const zone = zoneOf(seg?.label) ?? zoneOf(w.main_part);
  const lines = [...linesOf(w.warmup).map((l) => `Aquecimento: ${l}`), ...linesOf(w.main_part), ...linesOf(w.cooldown).map((l) => `Desaquecimento: ${l}`)];
  const tips = linesOf(w.notes).filter((l) => !/^obs/i.test(l) && l !== l.toUpperCase());

  return (
    <section className="flex flex-col gap-3 rounded-3xl border border-gray-800 bg-gray-900 p-4" aria-label="Seu treino">
      <p className="truncate text-xs font-bold uppercase tracking-[0.06em] text-gray-400">{w.name}</p>

      {alt ? (
        <>
          {done ? (
            <p className="flex items-center gap-2 text-xl font-extrabold text-green-300"><CheckCircle2 /> Treino do dia cumprido!</p>
          ) : seg && (
            <div className="flex items-end justify-between gap-3">
              <div className="min-w-0">
                <p className="font-display text-[40px] leading-none" style={{ color: BAR[seg.kind] }}>{NAME[seg.kind]}</p>
                <p className="mt-0.5 truncate text-[13px] text-gray-400">{spoken(seg.label)}{zone && seg.kind === 'run' ? ` · ${ZONES[zone].name}` : ''}</p>
              </div>
              <p className="font-display text-[55px] tabular-nums leading-none" aria-label="Tempo restante nesta etapa">{mmss(segLeft)}</p>
            </div>
          )}
          <div className="flex h-2.5 gap-0.5" role="progressbar" aria-valuemin={0} aria-valuemax={alt.total} aria-valuenow={Math.min(alt.total, Math.round(elapsedS / 60))} aria-label="Progresso do treino">
            {alt.timeline.map((s, i) => {
              const startMin = alt.timeline.slice(0, i).reduce((n, x) => n + x.minutes, 0);
              const fill = Math.max(0, Math.min(1, (elapsedS / 60 - startMin) / s.minutes));
              const first = i === 0, last = i === alt.timeline.length - 1;
              return (
                <span key={i} style={{ flex: s.minutes, background: fill >= 1 ? BAR[s.kind] : `linear-gradient(90deg, ${BAR[s.kind]} ${fill * 100}%, ${DIM[s.kind]} ${fill * 100}%)`, borderRadius: `${first ? 5 : 0}px ${last ? 5 : 0}px ${last ? 5 : 0}px ${first ? 5 : 0}px` }} />
              );
            })}
          </div>
          <div className="flex justify-between text-xs text-gray-400">
            <span>{next ? `Depois: ${next.minutes} min ${NAME[next.kind].toLowerCase()}` : done ? '' : 'Última etapa'}</span>
            <span>{Math.min(alt.total, Math.floor(elapsedS / 60))} / {alt.total} min</span>
          </div>
        </>
      ) : (
        <ul className={`space-y-1.5 ${open ? '' : 'max-h-[4.5rem] overflow-hidden'}`}>
          {lines.map((l, i) => (
            <li key={i} className="flex gap-2 text-[15px] leading-snug"><span aria-hidden>{stepEmoji(l)}</span><span><Rich text={l} /></span></li>
          ))}
        </ul>
      )}

      {(!alt && lines.length > 2) || tips.length > 0 ? (
        <>
          {open && tips.length > 0 && <div className="mt-2 space-y-0.5 rounded-xl bg-white/5 p-2 text-sm text-white/80">{tips.map((l, i) => <p key={i}>💡 {l}</p>)}</div>}
          <button type="button" onClick={() => setOpen(!open)} className="mt-2 flex w-full items-center justify-center gap-1 text-xs font-semibold text-white/60" aria-expanded={open}>
            {open ? 'Mostrar menos' : 'Ver treino completo'} <ChevronDown size={14} className={open ? 'rotate-180' : ''} />
          </button>
        </>
      ) : null}
      {alt && open && <ul className="mt-2 space-y-1.5">{lines.map((l, i) => <li key={i} className="flex gap-2 text-sm"><span aria-hidden>{stepEmoji(l)}</span><span><Rich text={l} /></span></li>)}</ul>}
    </section>
  );
}
