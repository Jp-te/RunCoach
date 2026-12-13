import heroRun from '../../assets/hero-run.png';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, MapPin, Pause, Play, Satellite, Trophy } from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';
import { useAsync } from '../../hooks/useAsync';
import { listWorkouts, saveLog } from '../../services/training';
import { errorMessage } from '../../services/db';
import { SPORTS, workoutTypeLabel } from '../../utils/constants';
import { isStrengthWorkout } from '../../utils/strength';
import RunGuide from '../../components/RunGuide';
import RunPlan from '../../components/RunPlan';
import { BIKE, FOOT, addPoint, avgPaceS, breakSegment, currentPaceS, initTrack, routeToSvg, toTrackData, type TrackState } from '../../utils/geo';
import { addDays, formatDistance, formatDuration, formatPace, todayISO } from '../../utils/format';
import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';
import { ErrorBox, Spinner } from '../../components/ui/Misc';
import NoAthleteRecord from '../../components/NoAthleteRecord';
import { useMe } from './useMe';

type Phase = 'idle' | 'recording' | 'paused' | 'done';
const KEY = 'runcoach-gravacao-v1';
interface Saved { athleteId: string; sport: string; workoutId: string; state: TrackState; startedAt: number; pausedMs: number; savedAt: number }
const readSaved = (athleteId?: string): Saved | null => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Saved | null;
    return v && v.athleteId === athleteId && v.state?.pts?.length && Date.now() - v.savedAt < 12 * 3600 * 1000 ? v : null;
  } catch { return null; }
};
const clearSaved = () => { try { localStorage.removeItem(KEY); } catch { /* ignora */ } };
const GPS_SPORTS = SPORTS.filter((s) => s.gps);

function speak(text: string) {
  try {
    if (!('speechSynthesis' in window)) return;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'pt-BR';
    window.speechSynthesis.speak(u);
  } catch { /* sem voz disponível */ }
}
const spokenTime = (s: number) => {
  const m = Math.floor(s / 60), sec = Math.round(s % 60);
  return `${m} minuto${m === 1 ? '' : 's'} e ${sec} segundos`;
};

/** Gravação de atividade por GPS. O GPS funciona com a tela ligada e o app aberto (limite dos navegadores). */
export default function Recorder() {
  const { athlete } = useMe();
  const toast = useToast();
  const today = todayISO();
  const wanted = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('treino') ?? '';
  const { data, loading, error, reload } = useAsync(async () => {
    if (!athlete) return null;
    return listWorkouts({ athleteId: athlete.id, from: addDays(today, -7), to: addDays(today, 1) });
  }, [athlete?.id]);

  const [phase, setPhase] = useState<Phase>('idle');
  const [sport, setSport] = useState('corrida');
  const [workoutId, setWorkoutId] = useState('');
  const [voice, setVoice] = useState(true);
  const [track, setTrack] = useState<TrackState>(initTrack());
  const [gpsMsg, setGpsMsg] = useState('');
  const [, setTick] = useState(0);
  const [rpe, setRpe] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [recover, setRecover] = useState<Saved | null>(() => readSaved(athlete?.id));
  const lastSave = useRef(0);
  const lastSaveM = useRef(0);
  const [count, setCount] = useState<number | null>(null);
  const [gps, setGps] = useState<{ state: 'idle' | 'checking' | 'ok' | 'weak' | 'error'; acc?: number; msg?: string }>({ state: 'idle' });
  const [hold, setHold] = useState(0);
  const holdTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const startFn = useRef<() => void>(() => undefined);
  const finishFn = useRef<() => void>(() => undefined);

  useEffect(() => {
    if (count === null) return;
    if (count === 0) { setCount(null); startFn.current(); return; }
    const id = setTimeout(() => setCount((c) => (c == null ? null : c - 1)), 900);
    return () => clearTimeout(id);
  }, [count]);

  function checkGps() {
    if (!('geolocation' in navigator)) { setGps({ state: 'error', msg: 'Este aparelho não tem GPS.' }); return; }
    setGps({ state: 'checking' });
    navigator.geolocation.getCurrentPosition(
      (pos) => setGps({ state: pos.coords.accuracy <= 25 ? 'ok' : 'weak', acc: Math.round(pos.coords.accuracy) }),
      (e) => setGps({ state: 'error', msg: e.code === e.PERMISSION_DENIED ? 'Permissão negada. Libere a localização no navegador.' : 'Não consegui achar sinal. Vá para um local aberto.' }),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  }
  function holdStart() {
    if (holdTimer.current) return;
    setHold(0);
    holdTimer.current = setInterval(() => {
      setHold((h) => {
        const n = h + 50 / 1300;
        if (n >= 1) { if (holdTimer.current) clearInterval(holdTimer.current); holdTimer.current = null; setTimeout(() => finishFn.current(), 0); return 0; }
        return n;
      });
    }, 50);
  }
  function holdEnd() {
    if (holdTimer.current) clearInterval(holdTimer.current);
    holdTimer.current = null;
    setHold(0);
  }

  const stRef = useRef<TrackState>(track);
  const watchRef = useRef<number | null>(null);
  const lockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const voiceRef = useRef(voice);
  voiceRef.current = voice;
  const startedAt = useRef(0);
  const pausedMs = useRef(0);
  const pauseStart = useRef(0);
  const athleteRef = useRef<string | undefined>(athlete?.id);
  athleteRef.current = athlete?.id;
  const workoutRef = useRef(workoutId);
  workoutRef.current = workoutId;
  const sportRef = useRef(sport);
  sportRef.current = sport;

  const onPos = useCallback((pos: { timestamp: number; coords: { latitude: number; longitude: number; accuracy: number; altitude: number | null; speed?: number | null } }) => {
    const prev = stRef.current;
    const next = addPoint(prev, { lat: pos.coords.latitude, lng: pos.coords.longitude, t: pos.timestamp, alt: pos.coords.altitude, acc: pos.coords.accuracy, speed: pos.coords.speed }, sportRef.current === 'ciclismo' ? BIKE : FOOT);
    if (prev.pts.length === 0 && next.pts.length === 1) { startedAt.current = Date.now(); pausedMs.current = 0; }
    stRef.current = next;
    setTrack(next);
    if ((Date.now() - lastSave.current > 4000 || next.distance_m - lastSaveM.current >= 50) && athleteRef.current) {
      lastSaveM.current = next.distance_m;
      lastSave.current = Date.now();
      try {
        const snap: Saved = { athleteId: athleteRef.current, sport: sportRef.current, workoutId: workoutRef.current, state: next, startedAt: startedAt.current, pausedMs: pausedMs.current, savedAt: Date.now() };
        localStorage.setItem(KEY, JSON.stringify(snap));
      } catch { /* armazenamento cheio/indisponível: segue gravando */ }
    }
    setGpsMsg(pos.coords.accuracy > 20 ? `Sinal fraco (±${Math.round(pos.coords.accuracy)} m) — ignorando leituras imprecisas` : '');
    if (voiceRef.current && next.splits.length > prev.splits.length) {
      const sp = next.splits[next.splits.length - 1];
      const avg = avgPaceS(next);
      speak(`Quilômetro ${sp.km}. Tempo ${spokenTime(sp.time_s)}.${avg ? ` Ritmo médio ${spokenTime(avg)} por quilômetro.` : ''}`);
    }
  }, []);

  const stopWatch = useCallback(() => {
    if (watchRef.current != null) navigator.geolocation.clearWatch(watchRef.current);
    watchRef.current = null;
  }, []);
  const startWatch = useCallback(() => {
    if (!('geolocation' in navigator)) { setGpsMsg('Este aparelho/navegador não tem GPS.'); return; }
    watchRef.current = navigator.geolocation.watchPosition(onPos, (e) => {
      setGpsMsg(e.code === e.PERMISSION_DENIED ? 'Permissão de localização negada. Libere nas configurações do navegador.' : 'Sem sinal de GPS no momento.');
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
  }, [onPos]);

  async function lock() {
    try {
      const wl = (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock;
      if (wl) lockRef.current = await wl.request('screen');
    } catch { /* opcional */ }
  }
  const unlock = () => { void lockRef.current?.release().catch(() => undefined); lockRef.current = null; };

  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 1000);
    return () => { clearInterval(id); stopWatch(); unlock(); };
  }, [stopWatch]);
  useEffect(() => {
    if (phase !== 'recording' && phase !== 'paused') return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [phase]);
  useEffect(() => { // wake lock é liberado quando a aba some; pede de novo ao voltar
    const h = () => {
      if (document.visibilityState === 'hidden' && phase === 'recording' && athleteRef.current) {
        try { localStorage.setItem(KEY, JSON.stringify({ athleteId: athleteRef.current, sport: sportRef.current, workoutId: workoutRef.current, state: stRef.current, startedAt: startedAt.current, pausedMs: pausedMs.current, savedAt: Date.now() })); } catch { /* ignora */ }
      }
      if (document.visibilityState !== 'visible' || phase !== 'recording') return;
      void lock();
      stopWatch(); startWatch(); // o navegador pode ter suspendido o GPS em segundo plano
      stRef.current = breakSegment(stRef.current); // o trecho percorrido sem sinal não é contado como reta
    };
    document.addEventListener('visibilitychange', h);
    return () => document.removeEventListener('visibilitychange', h);
  }, [phase, startWatch, stopWatch]);

  if (!athlete) return <NoAthleteRecord />;
  if (loading && !data) return <Spinner />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;

  const sp = SPORTS.find((s) => s.value === sport)!;
  const elapsed = phase === 'idle' || track.pts.length === 0 ? 0 : Math.max(0, ((phase === 'paused' ? pauseStart.current : Date.now()) - startedAt.current - pausedMs.current) / 1000);
  const dist = track.distance_m;
  const avg = avgPaceS(track);
  const cur = phase === 'recording' ? currentPaceS(track) : null;
  const planned = (data ?? []).filter((w) => !isStrengthWorkout(w) && (w.sport === 'corrida' || w.sport === sport || !w.sport) && (w.id === wanted || (w.scheduled_date >= addDays(todayISO(), -1) && w.scheduled_date <= addDays(todayISO(), 1))));
  const chosen = workoutId === 'none' ? '' : workoutId || (planned.find((w) => w.id === wanted) ?? planned.find((w) => w.scheduled_date === todayISO()) ?? null)?.id || '';
  const wk = planned.find((w) => w.id === chosen) ?? null;

  function start() {
    setWorkoutId(chosen || 'none');
    workoutRef.current = chosen;
    stRef.current = initTrack();
    setTrack(stRef.current);
    startedAt.current = Date.now();
    pausedMs.current = 0;
    lastSave.current = 0; lastSaveM.current = 0;
    setSaved(false); setRpe(''); setNotes(''); setGpsMsg('Aguardando sinal preciso (±20 m ou melhor). Fique em local aberto — o tempo só começa quando o GPS travar.');
    startWatch();
    void lock();
    if (voice) speak('Atividade iniciada. Bom treino!');
    setPhase('recording');
  }
  function recoverNow() {
    const r = recover;
    if (!r) return;
    stRef.current = breakSegment(r.state);
    setTrack(stRef.current);
    setSport(r.sport); setWorkoutId(r.workoutId || 'none'); workoutRef.current = r.workoutId;
    startedAt.current = r.startedAt;
    pausedMs.current = r.pausedMs + (Date.now() - r.savedAt); // o tempo com a página fechada conta como pausa
    pauseStart.current = Date.now();
    setRecover(null);
    setPhase('paused');
    setGpsMsg('Gravação recuperada. Toque em Continuar quando voltar a correr.');
  }
  function pause() {
    stopWatch();
    pauseStart.current = Date.now();
    stRef.current = breakSegment(stRef.current);
    setPhase('paused');
    if (voice) speak('Atividade pausada.');
  }
  function resume() {
    pausedMs.current += Date.now() - pauseStart.current;
    startWatch();
    setPhase('recording');
    if (voice) speak('Retomando.');
  }
  function finish() {
    stopWatch(); unlock();
    if (phase === 'paused') pausedMs.current += Date.now() - pauseStart.current;
    try {
      localStorage.setItem(KEY, JSON.stringify({ athleteId: athlete?.id, sport, workoutId: workoutRef.current, state: stRef.current, startedAt: startedAt.current, pausedMs: pausedMs.current, savedAt: Date.now() }));
    } catch { /* ignora */ }
    if (voice) speak('Atividade finalizada.');
    setPhase('done');
  }
  function discard() { clearSaved(); stopWatch(); unlock(); stRef.current = initTrack(); setTrack(stRef.current); setPhase('idle'); }

  startFn.current = start;
  finishFn.current = finish;

  async function save() {
    if (!athlete) return;
    setBusy(true);
    try {
      const s = stRef.current;
      const time = Math.round(s.moving_s);
      await saveLog(athlete.professor_id, athlete.id, workoutRef.current || null, {
        log_date: todayISO(),
        distance_m: Math.round(s.distance_m),
        time_s: time || null,
        avg_pace_s: avgPaceS(s) != null ? Math.round(avgPaceS(s)!) : null,
        rpe: rpe ? Number(rpe) : null,
        notes: notes.trim() || null,
        status: 'concluido',
        sport,
        source: 'gps',
        track: s.pts.length >= 2 ? toTrackData(s, pausedMs.current / 1000) : null,
        elevation_gain_m: Math.round(s.gain_m),
      });
      setSaved(true);
      clearSaved();
      toast.success('Atividade salva nos seus registros.');
    } catch (e) {
      toast.error(errorMessage(e).includes('sport') ? 'O banco ainda não recebeu a atualização 006 (modalidades e GPS). Peça ao professor para rodá-la.' : errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const td = phase === 'done' ? toTrackData(stRef.current) : null;
  const tooShort = stRef.current.distance_m < 100;

  const target = wk?.distance_m ?? null;
  const kmFrac = (dist % 1000) / 1000;
  const progress = target ? Math.min(1, dist / target) : kmFrac;
  const R = 112, C = 2 * Math.PI * R;
  const liveRoute = (() => {
    const pts = track.pts;
    if (pts.length < 2) return '';
    const step = Math.max(1, Math.ceil(pts.length / 300));
    return routeToSvg(pts.filter((_, i) => i % step === 0 || i === pts.length - 1).map((p) => [p.lat, p.lng]), 300, 140, 14);
  })();
  const liveEnd = liveRoute ? liveRoute.split(' ').pop()!.split(',') : null;
  const bestKm = track.splits.length ? Math.min(...track.splits.map((x) => x.pace_s)) : 0;
  const gpsDot = gpsMsg.includes('fraco') || gpsMsg.includes('Sem sinal') || gpsMsg.includes('Procurando') ? 'bg-amber-400' : 'bg-green-400';

  return (
    <div className="space-y-5">
      {count !== null && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-gradient-to-br from-brand-500 to-brand-700 text-on-brand" role="status" aria-live="assertive">
          <p className="text-lg font-semibold opacity-80">Prepare-se</p>
          <p key={count} className="animate-pulse font-display text-[13rem] leading-none">{count === 0 ? 'VAI!' : count}</p>
          <button className="mt-8 rounded-full bg-on-brand/15 px-5 py-2 text-sm font-semibold" onClick={() => setCount(null)}>Cancelar</button>
        </div>
      )}

      {phase === 'idle' && (
        <>
          <div className="relative isolate overflow-hidden rounded-3xl bg-gray-900 p-5 pt-16 text-white">
            <img src={heroRun} alt="" aria-hidden className="absolute inset-0 -z-10 h-full w-full object-cover opacity-50" />
            <div className="absolute inset-0 -z-10 bg-gradient-to-t from-gray-950 via-gray-950/50 to-transparent" aria-hidden />
            <h1 className="font-display text-4xl uppercase leading-none tracking-wide">Vamos treinar? 🏃</h1>
            <p className="mt-1 text-sm text-white/80">Escolha a atividade, confira o GPS e toque em iniciar.</p>
          </div>

          {recover && (
            <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950">
              <p className="font-bold">Há uma gravação interrompida ({(recover.state.distance_m / 1000).toFixed(2)} km)</p>
              <p className="mt-1 text-sm">A página foi fechada no meio. O tempo fechada não conta e o trecho sem sinal não soma distância.</p>
              <div className="mt-3 flex gap-2"><Button onClick={recoverNow}>Recuperar e continuar</Button><Button variant="secondary" onClick={() => { clearSaved(); setRecover(null); }}>Descartar</Button></div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" role="radiogroup" aria-label="Atividade">
            {GPS_SPORTS.map((x) => (
              <button key={x.value} type="button" role="radio" aria-checked={sport === x.value} onClick={() => setSport(x.value)}
                className={`flex min-h-[96px] flex-col items-center justify-center gap-1 rounded-2xl border-2 p-3 text-center transition active:scale-95 ${sport === x.value ? 'scale-[1.02] border-brand-500 bg-brand-50 text-brand-700 shadow-md dark:bg-brand-900/30 dark:text-brand-300' : 'border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900'}`}>
                <span className="text-3xl" aria-hidden>{x.emoji}</span>
                <span className="text-sm font-bold">{x.label.split(' / ')[0]}</span>
              </button>
            ))}
          </div>

          <div className="card flex items-center justify-between gap-3 p-4">
            <div className="flex items-center gap-3">
              <span className={`flex h-10 w-10 items-center justify-center rounded-full ${gps.state === 'ok' ? 'bg-green-100 text-green-600' : gps.state === 'weak' ? 'bg-amber-100 text-amber-600' : gps.state === 'error' ? 'bg-red-100 text-red-600' : 'bg-gray-100 text-gray-500 dark:bg-gray-800'}`}>
                <Satellite size={20} className={gps.state === 'checking' ? 'animate-pulse' : ''} />
              </span>
              <div>
                <p className="font-bold">{gps.state === 'ok' ? 'GPS pronto' : gps.state === 'weak' ? 'Sinal fraco' : gps.state === 'checking' ? 'Procurando sinal...' : gps.state === 'error' ? 'GPS indisponível' : 'Sinal de GPS'}</p>
                <p className="text-xs text-gray-500">{gps.state === 'ok' || gps.state === 'weak' ? `Precisão de ±${gps.acc} m${gps.state === 'weak' ? ' — vá para um local aberto' : ''}` : gps.msg ?? 'Confira antes de sair para correr.'}</p>
              </div>
            </div>
            <Button size="sm" variant="secondary" onClick={checkGps} disabled={gps.state === 'checking'}>{gps.state === 'idle' ? 'Verificar' : 'Testar de novo'}</Button>
          </div>

          {planned.length > 0 && (
            <div>
              <p className="mb-2 text-sm font-bold">Qual treino você vai fazer?</p>
              <div className="flex gap-2 overflow-x-auto pb-1">
                <button onClick={() => setWorkoutId('none')} className={`shrink-0 rounded-2xl border-2 px-4 py-2.5 text-sm font-bold ${chosen === '' ? 'border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-900/30' : 'border-gray-200 dark:border-gray-800'}`}>Livre</button>
                {planned.map((w) => (
                  <button key={w.id} onClick={() => setWorkoutId(w.id)} className={`shrink-0 rounded-2xl border-2 px-4 py-2.5 text-left text-sm ${chosen === w.id ? 'border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-900/30' : 'border-gray-200 dark:border-gray-800'}`}>
                    <span className="block font-bold">{w.name}</span>
                    <span className="block text-xs text-gray-500">{w.distance_m ? formatDistance(w.distance_m) : workoutTypeLabel(w.workout_type)}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {wk && <div className="card p-3"><p className="mb-2 text-sm font-bold">📋 O que fazer hoje</p><RunPlan w={wk} /></div>}

          <label className="card flex cursor-pointer items-center justify-between gap-3 p-4">
            <span><span className="block font-bold">Treinador por voz</span><span className="text-xs text-gray-500">Avisa o tempo e o ritmo a cada km</span></span>
            <span className={`relative h-7 w-12 shrink-0 rounded-full transition ${voice ? 'bg-brand-500' : 'bg-gray-300 dark:bg-gray-700'}`}>
              <input type="checkbox" className="peer sr-only" checked={voice} onChange={(e) => setVoice(e.target.checked)} aria-label="Treinador por voz" />
              <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${voice ? 'left-[22px]' : 'left-0.5'}`} />
            </span>
          </label>

          <p className="px-2 text-center text-xs text-gray-500">Mantenha a tela ligada e esta página aberta: o navegador pausa o GPS em segundo plano. Se a página fechar, a gravação fica salva e dá para recuperar.</p>
          <div className="sticky bottom-24 z-20 lg:bottom-4">
            <button onClick={() => setCount(3)} aria-label={`Iniciar ${sp.label}`} className="flex h-16 w-full items-center justify-center gap-3 rounded-2xl bg-gradient-to-r from-brand-500 to-brand-600 text-xl font-black tracking-wide text-on-brand shadow-xl ring-4 ring-gray-50 transition active:scale-[0.98] dark:ring-gray-950">
              <Play size={26} fill="currentColor" /> INICIAR {sp.label.split(' / ')[0].toUpperCase()}
            </button>
          </div>
        </>
      )}

      {(phase === 'recording' || phase === 'paused') && (
        <div className="fixed inset-0 z-[45] overflow-y-auto bg-gradient-to-b from-gray-950 to-gray-900 text-white"><div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-64 bg-cover bg-center opacity-30" style={{ backgroundImage: `url(${heroRun})`, WebkitMaskImage: 'linear-gradient(to bottom, black, transparent)', maskImage: 'linear-gradient(to bottom, black, transparent)' }} /><div className="relative mx-auto max-w-md space-y-5 px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-[calc(1.25rem+env(safe-area-inset-top))]">
          <div className="flex items-center justify-between">
            <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wide ${phase === 'recording' ? 'bg-red-500/20 text-red-300' : 'bg-amber-500/20 text-amber-300'}`}>
              <span className={`h-2 w-2 rounded-full ${phase === 'recording' ? 'animate-pulse bg-red-500' : 'bg-amber-400'}`} />{phase === 'recording' ? 'Gravando' : 'Pausado'}
            </span>
            <span className="flex items-center gap-2 text-sm font-semibold text-white/70"><span className={`h-2.5 w-2.5 rounded-full ${gpsDot}`} aria-hidden /> GPS · {sp.emoji} {sp.label.split(' / ')[0]}</span>
          </div>

          {wk && <RunGuide w={wk} elapsedS={elapsed} recording={phase === 'recording'} voice={voice} speak={speak} />}

          <div className={`relative mx-auto flex items-center justify-center ${wk ? 'h-[210px] w-[210px]' : 'h-[280px] w-[280px]'}`}>
            <svg viewBox="0 0 260 260" className="absolute inset-0 -rotate-90" aria-hidden>
              <circle cx="130" cy="130" r={R} fill="none" stroke="rgba(255,255,255,.1)" strokeWidth="14" />
              <circle cx="130" cy="130" r={R} fill="none" strokeWidth="14" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - progress)} style={{ stroke: 'rgb(var(--brand-400))', transition: 'stroke-dashoffset .8s ease' }} />
            </svg>
            <div className="text-center">
              <p className={`font-display ${wk ? 'text-8xl' : 'text-[9rem]'} tabular-nums leading-none`} aria-label="Distância em quilômetros">{(dist / 1000).toFixed(2)}</p>
              <p className="mt-1 text-lg font-semibold text-white/60">quilômetros</p>
              <p className="mt-1 text-xs font-semibold text-brand-300">{target ? `${Math.round(progress * 100)}% de ${formatDistance(target)}` : `Km ${track.splits.length + 1} em andamento`}</p>
            </div>
          </div>

          <dl className="grid grid-cols-3 gap-2 text-center">
            {[['Tempo', formatDuration(Math.round(elapsed))], ['Ritmo atual', cur ? formatPace(cur) : '—'], ['Ritmo médio', avg ? formatPace(avg) : '—']].map(([k, v]) => (
              <div key={k} className="rounded-2xl bg-white/5 py-3"><dt className="text-[11px] font-semibold uppercase tracking-wide text-white/50">{k}</dt><dd className="mt-0.5 font-display text-3xl tracking-wide tabular-nums">{v}</dd></div>
            ))}
          </dl>

          {liveRoute && liveEnd && (
            <svg viewBox="0 0 300 140" className="w-full rounded-2xl bg-white/5" role="img" aria-label="Seu trajeto até agora">
              <polyline points={liveRoute} fill="none" style={{ stroke: 'rgb(var(--brand-400))' }} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx={liveEnd[0]} cy={liveEnd[1]} r="9" style={{ fill: 'rgb(var(--brand-400))' }} opacity=".35"><animate attributeName="r" values="6;14;6" dur="1.6s" repeatCount="indefinite" /></circle>
              <circle cx={liveEnd[0]} cy={liveEnd[1]} r="5" fill="#fff" />
            </svg>
          )}

          {gpsMsg && <p role="status" className="flex items-center justify-center gap-1 rounded-xl bg-amber-500/15 py-2 text-sm font-semibold text-amber-200"><MapPin size={14} /> {gpsMsg}</p>}

          {track.splits.length > 0 && (
            <div className="flex gap-2 overflow-x-auto pb-1" aria-label="Parciais por quilômetro">
              {track.splits.map((x) => (
                <div key={x.km} className={`shrink-0 rounded-xl px-3 py-2 text-center ${x.pace_s === bestKm ? 'bg-green-500/20 text-green-200' : 'bg-white/5'}`}>
                  <p className="text-[11px] font-semibold text-white/50">KM {x.km}</p>
                  <p className="font-extrabold tabular-nums">{formatPace(x.pace_s)}</p>
                </div>
              ))}
            </div>
          )}

          <div className="sticky bottom-0 -mx-4 flex items-center justify-center gap-8 bg-gradient-to-t from-gray-900 via-gray-900/95 to-transparent px-4 pb-1 pt-4">
            {phase === 'recording' ? (
              <button onClick={pause} aria-label="Pausar" className="flex h-20 w-20 items-center justify-center rounded-full bg-white text-gray-900 shadow-xl transition active:scale-90"><Pause size={34} fill="currentColor" /></button>
            ) : (
              <button onClick={resume} aria-label="Continuar" className="flex h-20 w-20 items-center justify-center rounded-full bg-brand-500 text-on-brand shadow-xl transition active:scale-90"><Play size={34} fill="currentColor" /></button>
            )}
            <div className="flex flex-col items-center gap-1">
              <button onPointerDown={holdStart} onPointerUp={holdEnd} onPointerLeave={holdEnd} onPointerCancel={holdEnd} onKeyDown={(e) => { if (e.key === 'Enter') finish(); }} aria-label="Segure para finalizar" className="relative flex h-20 w-20 touch-none select-none items-center justify-center rounded-full bg-red-600 text-white shadow-xl">
                <svg viewBox="0 0 80 80" className="absolute inset-0 -rotate-90" aria-hidden><circle cx="40" cy="40" r="36" fill="none" stroke="rgba(255,255,255,.9)" strokeWidth="5" strokeDasharray={2 * Math.PI * 36} strokeDashoffset={2 * Math.PI * 36 * (1 - hold)} strokeLinecap="round" /></svg>
                <span className="h-6 w-6 rounded-md bg-white" />
              </button>
              <span className="text-[11px] font-semibold text-white/60">Segure p/ finalizar</span>
            </div>
          </div>
        </div></div>
      )}

      {phase === 'done' && td && (
        <>
          <div className="rounded-3xl bg-gradient-to-br from-green-600 to-emerald-700 p-5 text-white shadow-lg">
            <p className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-white/80"><Trophy size={18} /> Treino concluído</p>
            <p className="mt-1 font-display text-7xl tabular-nums">{(stRef.current.distance_m / 1000).toFixed(2)} <span className="text-2xl font-semibold text-white/80">km</span></p>
            <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
              {[['Tempo', formatDuration(Math.round(stRef.current.moving_s))], ['Ritmo médio', avg ? formatPace(avg) : '—'], ['Subida', `${Math.round(stRef.current.gain_m)} m`]].map(([k, v]) => (
                <div key={k} className="rounded-2xl bg-white/15 py-2.5"><dt className="text-[11px] font-semibold uppercase text-white/70">{k}</dt><dd className="font-display text-3xl tracking-wide tabular-nums">{v}</dd></div>
              ))}
            </dl>
          </div>

          {td.pts.length > 1 && (
            <svg viewBox="0 0 300 200" className="mx-auto w-full max-w-md rounded-2xl bg-gray-100 dark:bg-gray-900" role="img" aria-label="Trajeto da atividade">
              <polyline points={routeToSvg(td.pts)} fill="none" style={{ stroke: 'rgb(var(--brand-500))' }} strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round" />
            </svg>
          )}
          {td.splits.length > 0 && (
            <div className="card divide-y divide-gray-100 p-2 dark:divide-gray-800">
              {td.splits.map((x) => (
                <div key={x.km} className="flex items-center justify-between px-2 py-2 text-sm"><span className="font-semibold">Km {x.km}</span><span>{formatDuration(x.time_s)}</span><b className="tabular-nums">{formatPace(x.pace_s)}</b></div>
              ))}
            </div>
          )}
          {tooShort && <p className="rounded-2xl bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-950 dark:text-amber-300">Menos de 100 m registrados — provavelmente o GPS não pegou sinal. Você pode descartar ou salvar mesmo assim.</p>}

          {!saved ? (
            <div className="card space-y-4 p-4">
              <div>
                <p className="mb-2 text-sm font-bold">Como foi o esforço?</p>
                <div className="grid grid-cols-5 gap-2" role="radiogroup" aria-label="Esforço">
                  {[['😌', 'Leve', '3'], ['🙂', 'Ok', '5'], ['😅', 'Forte', '7'], ['🥵', 'Muito', '9'], ['💀', 'Máx', '10']].map(([e, l, v]) => (
                    <button key={v} type="button" role="radio" aria-checked={rpe === v} onClick={() => setRpe(rpe === v ? '' : v)}
                      className={`flex flex-col items-center rounded-2xl border-2 py-2 text-xs font-bold transition active:scale-95 ${rpe === v ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/30' : 'border-gray-200 dark:border-gray-800'}`}>
                      <span className="text-2xl">{e}</span>{l}
                    </button>
                  ))}
                </div>
              </div>
              <Field label="Observações (opcional)"><input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Como se sentiu, clima, percurso..." /></Field>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Button className="flex-1" loading={busy} onClick={save}><CheckCircle2 size={18} /> Salvar atividade</Button>
                <Button variant="secondary" onClick={discard}>Descartar</Button>
              </div>
            </div>
          ) : (
            <div className="space-y-3 text-center">
              <p className="font-bold text-green-700 dark:text-green-400">Atividade salva! Seu professor já pode ver. 🎉</p>
              <Button className="w-full" onClick={discard}>Gravar outra atividade</Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
