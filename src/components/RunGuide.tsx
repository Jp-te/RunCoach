import { useEffect, useRef, useState } from 'react';
import { ChevronDown, CheckCircle2 } from 'lucide-react';
import type { WorkoutFields } from '../types';
import { ZONES, linesOf, parseAlternating, stepEmoji, tokenize, zoneOf, type SegKind } from '../utils/runtext';

const BAR: Record<SegKind, string> = { run: 'bg-orange-400', walk: 'bg-emerald-400', fast: 'bg-red-500', rest: 'bg-sky-400' };
const NAME: Record<SegKind, string> = { run: 'Trote', walk: 'Caminhada', fast: 'Forte', rest: 'Descanso' };
const EMOJI: Record<SegKind, string> = { run: '🏃', walk: '🚶', fast: '⚡', rest: '💤' };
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
    <section className="rounded-3xl bg-white/10 p-4 ring-1 ring-white/10" aria-label="Seu treino">
      <p className="truncate text-xs font-bold uppercase tracking-wide text-white/60">📋 {w.name}</p>

      {alt ? (
        <>
          {done ? (
            <p className="mt-2 flex items-center gap-2 text-xl font-extrabold text-green-300"><CheckCircle2 /> Treino do dia cumprido!</p>
          ) : seg && (
            <div className="mt-2 flex items-end justify-between gap-3">
              <div className="min-w-0">
                <p className="text-3xl font-black leading-none">{EMOJI[seg.kind]} {NAME[seg.kind]}</p>
                <p className="mt-1 truncate text-sm text-white/70">{spoken(seg.label)}{zone && seg.kind === 'run' ? ` · ${ZONES[zone].name}` : ''}</p>
              </div>
              <p className="font-display text-6xl tabular-nums leading-none" aria-label="Tempo restante nesta etapa">{mmss(segLeft)}</p>
            </div>
          )}
          <div className="mt-3 flex h-3 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuemin={0} aria-valuemax={alt.total} aria-valuenow={Math.min(alt.total, Math.round(elapsedS / 60))} aria-label="Progresso do treino">
            {alt.timeline.map((s, i) => {
              const startMin = alt.timeline.slice(0, i).reduce((n, x) => n + x.minutes, 0);
              const fill = Math.max(0, Math.min(1, (elapsedS / 60 - startMin) / s.minutes));
              return (
                <span key={i} className={`relative h-full ${i > 0 ? 'border-l border-gray-900/60' : ''}`} style={{ width: `${(100 * s.minutes) / alt.total}%` }}>
                  <span className={`absolute inset-y-0 left-0 ${BAR[s.kind]} ${fill < 1 && fill > 0 ? 'animate-pulse' : ''}`} style={{ width: `${fill * 100}%` }} />
                  <span className={`absolute inset-0 ${BAR[s.kind]} opacity-25`} />
                </span>
              );
            })}
          </div>
          <div className="mt-1.5 flex justify-between text-xs text-white/60">
            <span>{next ? `Depois: ${next.minutes} min ${NAME[next.kind].toLowerCase()}` : done ? '' : 'Última etapa'}</span>
            <span>{Math.min(alt.total, Math.floor(elapsedS / 60))} / {alt.total} min</span>
          </div>
        </>
      ) : (
        <ul className={`mt-2 space-y-1.5 ${open ? '' : 'max-h-[4.5rem] overflow-hidden'}`}>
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
