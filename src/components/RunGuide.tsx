import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, CheckCircle2 } from 'lucide-react';
import type { WorkoutFields } from '../types';
import { voice as voiceSvc } from '../utils/voice';
import { ZONES, advanceGuide, buildGuide, linesOf, stepEmoji, tokenize, zoneOf, type GuideTrack, type SegKind } from '../utils/runtext';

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
  /** Distância gravada até agora (m). */
  distanceM: number;
  recording: boolean;
  voice: boolean;
  speak: (t: string) => void;
}

/** Painel do plano na tela de gravação: o que fazer agora e o que vem depois. */
export default function RunGuide({ w, elapsedS, distanceM, recording, voice, speak }: Props) {
  const guide = useMemo(() => buildGuide(w), [w]);
  const [open, setOpen] = useState(false);
  const lastIdx = useRef(-1);
  const track = useRef<GuideTrack>({ idx: 0, t0: 0, d0: 0 });
  const guideKey = useRef<string>('');

  // reinicia o acompanhamento se o treino escolhido mudar
  const key = `${w.name}|${w.main_part}`;
  if (guideKey.current !== key) {
    guideKey.current = key;
    track.current = { idx: 0, t0: 0, d0: 0 };
    lastIdx.current = -1;
  }
  if (elapsedS <= 0 && distanceM <= 0) track.current = { idx: 0, t0: 0, d0: 0 };

  const segs = guide?.segs ?? [];
  const tMin = elapsedS / 60;
  if (guide) track.current = advanceGuide(segs, track.current, tMin, distanceM);
  const idx = track.current.idx;
  const done = Boolean(guide) && idx >= segs.length;
  const seg = guide && !done ? segs[idx] : null;
  const next = guide && !done ? segs[idx + 1] ?? null : null;
  const remainingS = seg ? (seg.meters ? 0 : Math.max(0, (track.current.t0 + seg.minutes - tMin) * 60)) : 0;
  const remainingM = seg?.meters ? Math.max(0, seg.meters - (distanceM - track.current.d0)) : 0;
  // peso de cada etapa na barra: minutos; etapas por distância valem ~6 min/km
  const weight = (x: (typeof segs)[number]) => (x.meters ? Math.max(0.4, (x.meters / 1000) * 6) : x.minutes);
  const fillOf = (i: number) => {
    if (i < idx) return 1;
    if (i > idx || !seg) return 0;
    return seg.meters ? Math.min(1, (distanceM - track.current.d0) / seg.meters) : Math.min(1, (tMin - track.current.t0) / seg.minutes);
  };
  const phrase = (x: (typeof segs)[number]) => (x.meters ? `${x.meters >= 1000 ? x.meters / 1000 + ' quilômetros' : x.meters + ' metros'}` : `${x.minutes} ${x.minutes === 1 ? 'minuto' : 'minutos'}`);
  const short = (x: (typeof segs)[number]) => (x.meters ? (x.meters >= 1000 ? `${String(x.meters / 1000).replace('.', ',')} km` : `${x.meters} m`) : `${Math.round(x.minutes * 10) / 10} min`);
  const segTitle = (x: (typeof segs)[number]) => (x.kind === 'fast' && x.rep ? `Tiro ${x.rep}/${x.reps}` : NAME[x.kind]);

  const warned = useRef(-1);
  useEffect(() => {
    if (!guide || !voice || !recording || (elapsedS <= 0 && distanceM <= 0)) return;
    if (idx !== lastIdx.current) {
      lastIdx.current = idx;
      warned.current = -1;
      voiceSvc().cue(); // vibra e apita: avisa mesmo se a voz falhar ou o som estiver baixo
      speak(done ? 'Treino do dia concluído. Você pode finalizar ou continuar livre.' : `${segTitle(segs[idx])}. ${phrase(segs[idx])}.`);
      return;
    }
    // aviso antecipado da próxima etapa (uma vez por etapa)
    if (seg && next && warned.current !== idx) {
      const closing = seg.meters ? remainingM <= 50 && seg.meters > 150 : remainingS <= 10 && seg.minutes * 60 > 30;
      if (closing) {
        warned.current = idx;
        speak(`Prepare-se: ${segTitle(next).toLowerCase()} em ${seg.meters ? '50 metros' : '10 segundos'}.`);
      }
    }
  });

  const zone = zoneOf(seg?.label) ?? zoneOf(w.main_part);
  const lines = [...linesOf(w.warmup).map((l) => `Aquecimento: ${l}`), ...linesOf(w.main_part), ...linesOf(w.cooldown).map((l) => `Desaquecimento: ${l}`)];
  const tips = linesOf(w.notes).filter((l) => !/^obs/i.test(l) && l !== l.toUpperCase());

  return (
    <section className="flex flex-col gap-3 rounded-3xl border border-gray-800 bg-gray-900 p-4" aria-label="Seu treino">
      <p className="truncate text-xs font-bold uppercase tracking-[0.06em] text-gray-400">{w.name}</p>

      {guide ? (
        <>
          {done ? (
            <p className="flex items-center gap-2 text-xl font-extrabold text-green-300"><CheckCircle2 /> Treino do dia cumprido!</p>
          ) : seg && (
            <div className="flex items-end justify-between gap-3">
              <div className="min-w-0">
                <p className="font-display text-[40px] leading-none" style={{ color: BAR[seg.kind] }}>{segTitle(seg)}</p>
                <p className="mt-0.5 truncate text-[13px] text-gray-400">{spoken(seg.label)}{zone && seg.kind === 'run' ? ` · ${ZONES[zone].name}` : ''}</p>
              </div>
              {seg.meters ? (
                <p className="text-right font-display text-[55px] tabular-nums leading-none" aria-label="Distância restante nesta etapa">{Math.round(remainingM)}<span className="ml-1 text-xl text-gray-400">m</span></p>
              ) : (
                <p className="font-display text-[55px] tabular-nums leading-none" aria-label="Tempo restante nesta etapa">{mmss(remainingS)}</p>
              )}
            </div>
          )}
          <div className="flex h-2.5 gap-0.5" role="progressbar" aria-valuemin={0} aria-valuemax={segs.length} aria-valuenow={Math.min(segs.length, idx)} aria-label="Progresso do treino">
            {segs.map((x, i) => {
              const fill = fillOf(i);
              const first = i === 0, last = i === segs.length - 1;
              return (
                <span key={i} style={{ flex: weight(x), background: fill >= 1 ? BAR[x.kind] : `linear-gradient(90deg, ${BAR[x.kind]} ${fill * 100}%, ${DIM[x.kind]} ${fill * 100}%)`, borderRadius: `${first ? 5 : 0}px ${last ? 5 : 0}px ${last ? 5 : 0}px ${first ? 5 : 0}px` }} />
              );
            })}
          </div>
          <div className="flex justify-between text-xs text-gray-400">
            <span>{next ? `Depois: ${short(next)} ${next.kind === 'fast' && next.rep ? `tiro ${next.rep}` : NAME[next.kind].toLowerCase()}` : done ? '' : 'Última etapa'}</span>
            <span>{guide.hasDistance ? `etapa ${Math.min(segs.length, idx + 1)} / ${segs.length}` : `${Math.min(Math.round(guide.totalMin), Math.floor(tMin))} / ${Math.round(guide.totalMin)} min`}</span>
          </div>
        </>
      ) : (
        <ul className={`space-y-1.5 ${open ? '' : 'max-h-[4.5rem] overflow-hidden'}`}>
          {lines.map((l, i) => (
            <li key={i} className="flex gap-2 text-[15px] leading-snug"><span aria-hidden>{stepEmoji(l)}</span><span><Rich text={l} /></span></li>
          ))}
        </ul>
      )}

      {(!guide && lines.length > 2) || tips.length > 0 ? (
        <>
          {open && tips.length > 0 && <div className="mt-2 space-y-0.5 rounded-xl bg-white/5 p-2 text-sm text-white/80">{tips.map((l, i) => <p key={i}>💡 {l}</p>)}</div>}
          <button type="button" onClick={() => setOpen(!open)} className="mt-2 flex w-full items-center justify-center gap-1 text-xs font-semibold text-white/60" aria-expanded={open}>
            {open ? 'Mostrar menos' : 'Ver treino completo'} <ChevronDown size={14} className={open ? 'rotate-180' : ''} />
          </button>
        </>
      ) : null}
      {guide && open && <ul className="mt-2 space-y-1.5">{lines.map((l, i) => <li key={i} className="flex gap-2 text-sm"><span aria-hidden>{stepEmoji(l)}</span><span><Rich text={l} /></span></li>)}</ul>}
    </section>
  );
}
