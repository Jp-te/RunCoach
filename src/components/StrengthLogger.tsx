import heroGym from '../assets/hero-gym.jpg';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronLeft, Minus, Plus, Trophy } from 'lucide-react';
import type { Exercise, LogStatus, StrengthEntry, WorkoutLog } from '../types';
import type { LogInput } from '../services/training';
import { Button } from './ui/Button';
import { EXERCISE_NAMES, bestEstimates, doneSets, formatRest, formatVolume, lastLoads, newRecords, parseLoadKg, seedEntries, volumeKg } from '../utils/strength';
import { formatDuration } from '../utils/format';
import { voice } from '../utils/voice';

interface UiSet { reps: string; load: string; done: boolean }
interface UiEntry { name: string; sets: UiSet[]; planned?: Exercise }
interface Draft { entries: UiEntry[]; startedAt: number; rpe: number | null; notes: string }

interface Props {
  workoutId: string | null;
  title: string;
  planned: Exercise[];
  /** Registros anteriores do atleta (para sugerir a última carga e detectar recordes). */
  history: Pick<WorkoutLog, 'id' | 'log_date' | 'strength'>[];
  /** Registro existente (edição). */
  initial?: WorkoutLog | null;
  logDate: string;
  onSave: (input: LogInput) => Promise<void>;
  onClose: () => void;
}

const EFFORT = [
  { v: 3, e: '😌', l: 'Leve' }, { v: 5, e: '🙂', l: 'Ok' }, { v: 7, e: '😤', l: 'Forte' }, { v: 9, e: '🥵', l: 'Muito' }, { v: 10, e: '💀', l: 'Máx' },
];
const draftKey = (id: string | null) => `runcoach-forca-v1:${id ?? 'avulso'}`;
const fmtNum = (n: number | null) => (n == null ? '' : String(n).replace('.', ','));
const toNum = (s: string): number | null => {
  const n = Number(s.replace(',', '.').trim());
  return s.trim() !== '' && Number.isFinite(n) && n >= 0 ? n : null;
};

function toUi(entries: StrengthEntry[], planned: Exercise[]): UiEntry[] {
  return entries.map((e) => ({
    name: e.name,
    planned: planned.find((p) => p.name.toLowerCase() === e.name.toLowerCase()),
    sets: e.sets.map((s) => ({ reps: s.reps != null ? String(s.reps) : '', load: fmtNum(s.load_kg), done: s.done })),
  }));
}
function fromUi(entries: UiEntry[]): StrengthEntry[] {
  return entries
    .filter((e) => e.name.trim())
    .map((e) => ({
      name: e.name.trim(),
      sets: e.sets.map((s) => ({ reps: s.reps.trim() ? Math.round(Number(s.reps)) || null : null, load_kg: toNum(s.load), done: s.done })),
    }));
}

/** Registro de musculação em tela cheia: carga e repetições por série, descanso automático e resumo com recordes. */
export default function StrengthLogger({ workoutId, title, planned, history, initial, logDate, onSave, onClose }: Props) {
  const last = useMemo(() => lastLoads(history.filter((l) => l.id !== initial?.id)), [history, initial?.id]);
  const prior = useMemo(() => bestEstimates(history.filter((l) => l.id !== initial?.id), logDate), [history, initial?.id, logDate]);

  const [state, setState] = useState<Draft>(() => {
    if (initial?.strength?.length) return { entries: toUi(initial.strength, planned), startedAt: Date.now() - (initial.time_s ?? 0) * 1000, rpe: initial.rpe, notes: initial.notes ?? '' };
    try {
      const raw = localStorage.getItem(draftKey(workoutId));
      if (raw) {
        const d = JSON.parse(raw) as Draft;
        if (Array.isArray(d.entries) && d.entries.length) return { ...d, entries: d.entries.map((e) => ({ ...e, planned: planned.find((p) => p.name.toLowerCase() === e.name.toLowerCase()) })) };
      }
    } catch { /* sem rascunho */ }
    return { entries: toUi(seedEntries(planned, last), planned), startedAt: Date.now(), rpe: null, notes: '' };
  });
  const { entries, rpe, notes } = state;
  const setEntries = (fn: (e: UiEntry[]) => UiEntry[]) => setState((s) => ({ ...s, entries: fn(s.entries) }));

  const [step, setStep] = useState<'work' | 'summary'>('work');
  const [now, setNow] = useState(Date.now());
  const [restEnd, setRestEnd] = useState<number | null>(null);
  const [restTotal, setRestTotal] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState('');
  const [ci, setCi] = useState(0);
  const saved = useRef(false);

  // relógio + descanso
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (restEnd != null && now >= restEnd) {
      setRestEnd(null);
      voice().cue(); // vibra (Android) e apita (iPhone não vibra)
    }
  }, [now, restEnd]);

  // tela ligada enquanto treina
  useEffect(() => {
    type WL = { release: () => Promise<void> };
    let lock: WL | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<WL> } };
    nav.wakeLock?.request('screen').then((l) => (lock = l)).catch(() => undefined);
    return () => void lock?.release().catch(() => undefined);
  }, []);

  // rascunho (sobrevive a fechar a página); não grava em edição de registro existente
  useEffect(() => {
    if (initial || saved.current) return;
    try { localStorage.setItem(draftKey(workoutId), JSON.stringify({ ...state, entries: state.entries.map(({ planned: _p, ...e }) => e) })); } catch { /* cheio/bloqueado */ }
  }, [state, initial, workoutId]);

  const elapsed = Math.max(0, Math.floor((now - state.startedAt) / 1000));
  const strengthNow = fromUi(entries);
  const nDone = doneSets(strengthNow);
  const nTotal = entries.reduce((n, e) => n + e.sets.length, 0);
  const restLeft = restEnd != null ? Math.max(0, Math.ceil((restEnd - now) / 1000)) : 0;

  function patchSet(ei: number, si: number, patch: Partial<UiSet>) {
    setEntries((es) => es.map((e, i) => (i !== ei ? e : { ...e, sets: e.sets.map((s, j) => (j === si ? { ...s, ...patch } : s)) })));
  }
  function toggle(ei: number, si: number) {
    const s = entries[ei].sets[si];
    const becomingDone = !s.done;
    // série marcada sem carga/reps: usa o que foi sugerido (plano ou última carga)
    patchSet(ei, si, { done: becomingDone });
    if (becomingDone) {
      voice().prime();
      const rest = entries[ei].planned?.rest_s ?? 60;
      if (rest > 0) { setRestTotal(rest); setRestEnd(Date.now() + rest * 1000); }
      try { navigator.vibrate?.(30); } catch { /* sem vibração */ }
    } else setRestEnd(null);
  }
  function addSet(ei: number) {
    setEntries((es) => es.map((e, i) => {
      if (i !== ei) return e;
      const l = e.sets[e.sets.length - 1];
      return { ...e, sets: [...e.sets, { reps: l?.reps ?? '', load: l?.load ?? '', done: false }] };
    }));
  }
  function removeSet(ei: number) {
    setEntries((es) => es.map((e, i) => (i !== ei || e.sets.length <= 1 ? e : { ...e, sets: e.sets.slice(0, -1) })));
  }
  function addExercise(name: string) {
    const n = name.trim();
    if (!n) return;
    const load = last[n.toLowerCase()] ?? null;
    setEntries((es) => [...es, { name: n.slice(0, 80), sets: Array.from({ length: 3 }, () => ({ reps: '10', load: fmtNum(load), done: false })) }]);
    setAdding('');
  }

  function close() {
    if (nDone > 0 && !initial && !window.confirm('Sair sem salvar? Suas séries ficam guardadas como rascunho neste aparelho.')) return;
    onClose();
  }

  const records = step === 'summary' ? newRecords(strengthNow, prior) : [];
  const volume = volumeKg(strengthNow);

  async function save() {
    setError('');
    if (nDone === 0) { setError('Marque pelo menos uma série como feita.'); return; }
    const status: LogStatus = nDone >= nTotal ? 'concluido' : 'parcial';
    const finalList = fromUi(entries).map((e) => ({ ...e, sets: e.sets.filter((s) => s.done || s.reps != null || s.load_kg != null) }));
    setBusy(true);
    try {
      await onSave({
        log_date: logDate,
        distance_m: null,
        time_s: initial?.time_s ?? Math.max(60, elapsed),
        avg_pace_s: null,
        rpe: rpe,
        notes: notes.trim() || null,
        status,
        sport: 'forca',
        source: 'manual',
        strength: finalList,
      });
      saved.current = true;
      try { localStorage.removeItem(draftKey(workoutId)); } catch { /* ok */ }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro ao salvar.');
    } finally {
      setBusy(false);
    }
  }

  const pct = nTotal ? Math.round((nDone / nTotal) * 100) : 0;
  const cur = Math.min(ci, Math.max(0, entries.length - 1));
  const ce = entries[cur];
  const nextE = entries[cur + 1];
  const activeSet = ce ? ce.sets.findIndex((x) => !x.done) : -1;
  const mmss = (t: number) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;

  return createPortal(
    <div className="dark fixed inset-0 z-[60] flex flex-col bg-gray-950 text-gray-100" role="dialog" aria-modal="true" aria-label={`Registrar musculação: ${title}`}>
      {step === 'summary' && (
      <header className="relative isolate overflow-hidden border-b border-gray-200 bg-white px-3 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] dark:border-gray-800 dark:bg-gray-900">
        <img src={heroGym} alt="" aria-hidden className="absolute inset-0 -z-10 h-full w-full object-cover opacity-25 mix-blend-luminosity" />
        <div className="flex items-center gap-2">
          <button className="rounded-xl p-2 hover:bg-gray-100 dark:hover:bg-gray-800" onClick={() => setStep('work')} aria-label="Voltar"><ChevronLeft size={22} /></button>
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-3xl uppercase leading-none tracking-wide">🏋️ {title}</p>
            <p className="text-xs text-gray-500">{formatDuration(elapsed)} · {nDone}/{nTotal} séries</p>
          </div>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-800" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Séries feitas"><div className="h-full rounded-full bg-brand-500 transition-all" style={{ width: `${pct}%` }} /></div>
      </header>
      )}

      {step === 'work' ? (
        <>
          <div className="relative h-[230px] shrink-0">
            <div aria-hidden className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `linear-gradient(180deg, rgba(11,13,16,0.2) 0%, rgb(11,13,16) 100%), url(${heroGym})` }} />
            <div className="absolute inset-x-4 top-[max(1.25rem,env(safe-area-inset-top))] flex items-center gap-2.5">
              <button className="flex h-11 w-11 items-center justify-center rounded-full border border-[#3A4552] bg-gray-950/50" onClick={close} aria-label="Voltar"><ChevronLeft size={22} /></button>
              <span className="flex-1 text-[13px] uppercase tracking-[0.06em] text-gray-300">{mmss(elapsed)} · {nDone} de {nTotal} séries</span>
              <button className="h-10 rounded-[14px] bg-brand-500 px-4 text-sm font-bold text-on-brand disabled:opacity-40" onClick={() => setStep('summary')} disabled={nDone === 0}>Finalizar</button>
            </div>
            {ce && (
              <div className="absolute inset-x-5 bottom-0 flex flex-col gap-1.5">
                <span className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-400">Exercício {cur + 1} de {entries.length}{ce.planned ? ` · ${ce.planned.sets} × ${ce.planned.reps}` : ''}{ce.planned?.rest_s != null ? ` · desc. ${formatRest(ce.planned.rest_s)}` : ''}</span>
                <h1 className="font-display text-[38px] leading-[1.1]">{ce.name}</h1>
                <span className="text-sm text-gray-400">{last[ce.name.toLowerCase()] != null ? `Última vez: ${fmtNum(last[ce.name.toLowerCase()])} kg` : ce.planned?.load ? `Carga: ${ce.planned.load}` : 'Sem registro anterior'}</span>
              </div>
            )}
          </div>

          <div className="flex-1 space-y-2 overflow-y-auto px-5 pb-52 pt-5">
            {entries.length === 0 && <p className="rounded-2xl bg-gray-900 p-4 text-sm text-gray-300">Seu professor não listou exercícios para este treino. Adicione os que você fez abaixo.</p>}
            {ce && (
              <>
                {ce.planned?.notes && <p className="pb-1 text-xs italic text-gray-400">{ce.planned.notes}</p>}
                <div className="grid grid-cols-[32px_minmax(0,1fr)_minmax(0,1fr)_52px] gap-2.5 text-center text-[11px] font-semibold tracking-[0.1em] text-gray-400"><span>Nº</span><span>KG</span><span>REPS</span><span /></div>
                {ce.sets.map((x, si) => {
                  const active = si === activeSet;
                  const box = `h-[52px] w-full min-w-0 rounded-[14px] bg-gray-900 text-center font-display text-[32px] outline-none ${active ? 'border-2 border-brand-400' : 'border-2 border-transparent'} ${x.done ? '' : active ? '' : 'text-gray-400'}`;
                  return (
                    <div key={si} className={`grid grid-cols-[32px_minmax(0,1fr)_minmax(0,1fr)_52px] items-center gap-2.5 ${x.done ? 'opacity-65' : ''}`}>
                      <span className={`text-center font-display text-[25px] ${active ? 'text-brand-400' : x.done ? '' : 'text-gray-400'}`}>{si + 1}</span>
                      <input className={box} inputMode="decimal" value={x.load} onChange={(ev) => patchSet(cur, si, { load: ev.target.value })} placeholder={ce.planned && parseLoadKg(ce.planned.load) == null ? 'corp.' : '—'} aria-label={`${ce.name}, série ${si + 1}, carga em kg`} />
                      <input className={box} inputMode="numeric" value={x.reps} onChange={(ev) => patchSet(cur, si, { reps: ev.target.value.replace(/\D/g, '') })} placeholder="—" aria-label={`${ce.name}, série ${si + 1}, repetições`} />
                      <button type="button" onClick={() => toggle(cur, si)} aria-pressed={x.done} aria-label={`Série ${si + 1} ${x.done ? 'feita' : 'não feita'}`}
                        className={`flex h-[52px] w-[52px] items-center justify-center rounded-[14px] ${x.done ? 'bg-[#6FB58A] text-gray-950' : 'border-2 border-[#3A4552] text-transparent'}`}>
                        <Check size={24} strokeWidth={3} />
                      </button>
                    </div>
                  );
                })}
                <div className="flex gap-2 pt-1">
                  <button type="button" className="flex h-10 flex-1 items-center justify-center gap-1 rounded-[14px] bg-gray-900 text-sm font-semibold text-gray-300" onClick={() => addSet(cur)}><Plus size={15} /> Série</button>
                  <button type="button" className="flex h-10 items-center justify-center gap-1 rounded-[14px] bg-gray-900 px-4 text-sm font-semibold text-gray-300 disabled:opacity-40" onClick={() => removeSet(cur)} disabled={ce.sets.length <= 1} aria-label="Remover última série"><Minus size={15} /></button>
                </div>
              </>
            )}

            {(!nextE) && (
              <div className="mt-4 rounded-[14px] border border-dashed border-gray-800 p-3">
                <datalist id="strength-names">{EXERCISE_NAMES.map((n) => <option key={n} value={n} />)}</datalist>
                <div className="flex gap-2">
                  <input className="input flex-1" list="strength-names" value={adding} onChange={(ev) => setAdding(ev.target.value)} placeholder="Adicionar exercício extra" aria-label="Nome do exercício extra" onKeyDown={(ev) => ev.key === 'Enter' && (ev.preventDefault(), addExercise(adding))} />
                  <Button variant="secondary" onClick={() => addExercise(adding)} disabled={!adding.trim()}><Plus size={16} /></Button>
                </div>
              </div>
            )}
          </div>

          <div className="fixed inset-x-5 bottom-[max(1.5rem,env(safe-area-inset-bottom))] z-[61] flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-3 text-[13px] text-gray-400">
              {cur > 0 ? <button type="button" onClick={() => setCi(cur - 1)} className="font-semibold">‹ Anterior</button> : <span />}
              {nextE
                ? <button type="button" onClick={() => setCi(cur + 1)} className="min-w-0 truncate text-right font-semibold">Depois: {nextE.name}{nextE.planned ? ` · ${nextE.planned.sets} × ${nextE.planned.reps}` : ''} ›</button>
                : entries.length > 0 ? <span>Último exercício</span> : <span />}
            </div>
            {restEnd != null ? (
              <div className="relative flex h-[68px] items-center gap-2.5 overflow-hidden rounded-[14px] bg-[#F4F6F8] pl-[18px] pr-3 text-gray-950" role="timer" aria-live="off">
                <div className="absolute inset-y-0 left-0 bg-brand-500/25" style={{ width: `${restTotal ? (100 * (restTotal - restLeft)) / restTotal : 0}%` }} />
                <div className="relative flex flex-1 flex-col"><span className="text-[11px] font-bold tracking-[0.12em] text-[#3D4651]">DESCANSO</span><span className="font-display text-[38px] leading-[1.05] tabular-nums">{mmss(restLeft)}</span></div>
                <button type="button" className="relative h-[42px] rounded-[14px] border border-gray-950 px-3.5 text-sm font-bold" onClick={() => { setRestEnd((r) => (r ?? Date.now()) + 15000); setRestTotal((t) => t + 15); }}>+15 s</button>
                <button type="button" className="relative h-[42px] rounded-[14px] bg-gray-950 px-4 text-sm font-bold text-[#F4F6F8]" onClick={() => setRestEnd(null)}>Pular</button>
              </div>
            ) : (
              <button type="button" className="h-[68px] rounded-[14px] bg-[#F4F6F8] px-[18px] text-left text-gray-950 disabled:opacity-60" disabled={!ce || activeSet < 0} onClick={() => activeSet >= 0 && toggle(cur, activeSet)}>
                <span className="block text-[11px] font-bold tracking-[0.12em] text-[#3D4651]">{activeSet >= 0 ? `SÉRIE ${activeSet + 1}` : 'EXERCÍCIO COMPLETO'}</span>
                <span className="block font-display text-[30px] leading-[1.05]">{activeSet >= 0 ? 'Marcar como feita' : nextE ? 'Vá para o próximo' : 'Toque em Finalizar'}</span>
              </button>
            )}
          </div>
        </>
      ) : (
        <div className="flex-1 space-y-4 overflow-y-auto p-4 pb-28">
          <div className="rounded-3xl bg-gradient-to-br from-green-600 to-emerald-700 p-5 text-white shadow-lg">
            <p className="text-xs font-semibold uppercase tracking-wider text-white/80">Resumo do treino</p>
            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              <div><p className="font-display text-5xl">{formatDuration(Math.max(60, elapsed))}</p><p className="text-xs text-white/80">tempo</p></div>
              <div><p className="font-display text-5xl">{nDone}</p><p className="text-xs text-white/80">séries</p></div>
              <div><p className="font-display text-5xl">{volume > 0 ? formatVolume(volume) : '—'}</p><p className="text-xs text-white/80">volume</p></div>
            </div>
            {nDone < nTotal && <p className="mt-3 rounded-xl bg-white/15 p-2 text-center text-sm">Você fez {nDone} de {nTotal} séries — será salvo como parcial.</p>}
          </div>

          {records.length > 0 && (
            <div className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-3 text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200">
              <Trophy className="mt-0.5 shrink-0" size={20} />
              <div className="text-sm"><p className="font-bold">Novo recorde estimado!</p><p>{records.join(', ')}</p><p className="mt-1 text-xs opacity-80">Comparado ao seu melhor 1RM estimado (fórmula de Epley) nos registros anteriores.</p></div>
            </div>
          )}

          <section className="card p-3">
            <h3 className="mb-2 font-bold">Séries feitas</h3>
            <ul className="space-y-2 text-sm">
              {strengthNow.map((e, i) => {
                const ds = e.sets.filter((s) => s.done);
                if (!ds.length) return null;
                return <li key={i}><b>{e.name}</b><br /><span className="text-gray-600 dark:text-gray-400">{ds.map((s) => `${s.load_kg != null ? fmtNum(s.load_kg) + ' kg' : 'corp.'}×${s.reps ?? '?'}`).join(' · ')}</span></li>;
              })}
            </ul>
          </section>

          <section className="card p-3">
            <h3 className="mb-2 font-bold">Como foi o esforço?</h3>
            <div className="grid grid-cols-5 gap-2">
              {EFFORT.map((x) => (
                <button key={x.v} type="button" onClick={() => setState((s) => ({ ...s, rpe: x.v }))} aria-pressed={rpe === x.v}
                  className={`flex min-h-[64px] flex-col items-center justify-center rounded-2xl border-2 text-xs font-semibold ${rpe === x.v ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/30' : 'border-gray-200 dark:border-gray-700'}`}>
                  <span className="text-2xl">{x.e}</span>{x.l}
                </button>
              ))}
            </div>
            <textarea className="input mt-3" rows={2} value={notes} onChange={(ev) => setState((s) => ({ ...s, notes: ev.target.value }))} placeholder="Observações (dor, carga fácil/difícil, ajustes…)" aria-label="Observações" />
          </section>
          {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}
        </div>
      )}

      {step === 'summary' && (
        <div className="fixed inset-x-0 bottom-0 z-[61] border-t border-gray-200 bg-white p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] dark:border-gray-800 dark:bg-gray-900">
          <Button className="w-full" onClick={save} loading={busy}>Salvar treino</Button>
        </div>
      )}
    </div>,
    document.body
  );
}
