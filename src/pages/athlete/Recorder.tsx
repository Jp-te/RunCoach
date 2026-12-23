import heroRun from '../../assets/hero-run.jpg';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, MapPin, Pause, Play, Satellite, Trophy } from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';
import { useAsync } from '../../hooks/useAsync';
import { listWorkouts, saveLog } from '../../services/training';
import { errorMessage } from '../../services/db';
import { SPORTS, workoutTypeLabel } from '../../utils/constants';
import { isStrengthWorkout } from '../../utils/strength';
import RunGuide from '../../components/RunGuide';
import { speak, voice as voiceSvc } from '../../utils/voice';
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
  const [, setVoicesTick] = useState(0);
  useEffect(() => { // a lista de vozes carrega depois da tela
    const synth = 'speechSynthesis' in window ? window.speechSynthesis : null;
    if (!synth) return;
    const h = () => setVoicesTick((n) => n + 1);
    synth.addEventListener('voiceschanged', h);
    return () => synth.removeEventListener('voiceschanged', h);
  }, []);
  const [rpe, setRpe] = useState('');
  const [notes, setNotes] = useState('');
  const [distAdj, setDistAdj] = useState('');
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

  /** Aquece o GPS enquanto o atleta ainda está na tela inicial: o sinal já está travado quando ele toca em Iniciar. */
  const stopWarm = useCallback(() => {
    if (warmWatch.current != null) navigator.geolocation.clearWatch(warmWatch.current);
    warmWatch.current = null;
  }, []);
  const startWarm = useCallback(() => {
    if (!('geolocation' in navigator)) { setGps({ state: 'error', msg: 'Este aparelho não tem GPS.' }); return; }
    stopWarm();
    setGps({ state: 'checking' });
    warmWatch.current = navigator.geolocation.watchPosition(
      (pos) => {
        warmLast.current = { pos, at: Date.now() };
        setGps({ state: pos.coords.accuracy <= 20 ? 'ok' : 'weak', acc: Math.round(pos.coords.accuracy) });
      },
      (e) => setGps({ state: 'error', msg: e.code === e.PERMISSION_DENIED ? 'Permissão negada. Libere a localização nas configurações do navegador (e deixe a localização precisa ligada).' : 'Ainda sem sinal. Vá para um local aberto, longe de prédios e árvores.' }),
      { enableHighAccuracy: true, timeout: 30000, maximumAge: 0 },
    );
  }, [stopWarm]);
  useEffect(() => {
    if (phase !== 'idle') { stopWarm(); return; }
    startWarm();
    return stopWarm;
  }, [phase, startWarm, stopWarm]);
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
  const phaseRef = useRef<Phase>(phase);
  phaseRef.current = phase;
  const waitStart = useRef(0);
  const warmWatch = useRef<number | null>(null);
  const warmLast = useRef<{ pos: GeolocationPosition; at: number } | null>(null);
  const restartTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startWatchRef = useRef<() => void>(() => undefined);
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
    if (Date.now() - pos.timestamp > 15000) return; // leitura antiga em cache: não é a posição atual
    const prev = stRef.current;
    const base = sportRef.current === 'ciclismo' ? BIKE : FOOT;
    // Esperou mais de 20 s pelo 1º ponto: aceita um sinal um pouco pior (até o limite geral) em vez de ficar parado.
    const waited = prev.pts.length === 0 && waitStart.current > 0 && Date.now() - waitStart.current > 20000;
    const next = addPoint(prev, { lat: pos.coords.latitude, lng: pos.coords.longitude, t: pos.timestamp, alt: pos.coords.altitude, acc: pos.coords.accuracy, speed: pos.coords.speed }, waited ? { ...base, startAccuracyM: base.maxAccuracyM } : base);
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
    setGpsMsg(next.pts.length === 0 ? `Buscando sinal melhor (±${Math.round(pos.coords.accuracy)} m) — aguarde antes de começar a correr` : pos.coords.accuracy > 20 ? `Sinal fraco (±${Math.round(pos.coords.accuracy)} m) — ignorando leituras imprecisas` : '');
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
      if (e.code === e.PERMISSION_DENIED) { setGpsMsg('Permissão de localização negada. Libere nas configurações do navegador.'); return; }
      setGpsMsg('Sem sinal de GPS no momento. Tentando reconectar…');
      // alguns navegadores deixam de entregar posições depois de um erro: religa o GPS sozinho
      if (restartTimer.current) clearTimeout(restartTimer.current);
      restartTimer.current = setTimeout(() => {
        if (phaseRef.current === 'recording' && watchRef.current != null) { stopWatch(); startWatchRef.current(); }
      }, 4000);
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
  }, [onPos, stopWatch]);
  startWatchRef.current = startWatch;

  async function lock() {
    try {
      const wl = (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock;
      if (wl) lockRef.current = await wl.request('screen');
    } catch { /* opcional */ }
  }
  const unlock = () => { void lockRef.current?.release().catch(() => undefined); lockRef.current = null; };

  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 1000);
    return () => { clearInterval(id); stopWatch(); unlock(); if (restartTimer.current) clearTimeout(restartTimer.current); };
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
    waitStart.current = Date.now();
    stopWarm();
    startWatch();
    // o GPS já estava travado na tela inicial: aproveita a leitura recente como 1º ponto, sem esperar de novo
    const w = warmLast.current;
    if (w && Date.now() - w.at < 8000 && w.pos.coords.accuracy <= FOOT.startAccuracyM) onPos(w.pos);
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
      // distância corrigida pelo atleta (percurso conhecido, pista, outro app): vale no lugar da medida pelo GPS
      const adjKm = Number(distAdj.replace(',', '.'));
      const adjusted = distAdj.trim() !== '' && Number.isFinite(adjKm) && adjKm > 0;
      if (adjusted && (adjKm * 1000 < s.distance_m * 0.5 || adjKm * 1000 > s.distance_m * 2)) { toast.error('A distância informada difere muito da medida pelo GPS. Confira o valor.'); setBusy(false); return; }
      const distFinal = adjusted ? Math.round(adjKm * 1000) : Math.round(s.distance_m);
      const track = s.pts.length >= 2 ? toTrackData(s, pausedMs.current / 1000) : null;
      if (track && adjusted) { track.splits = []; if (track.dbg) track.dbg.adj_m = distFinal; }
      await saveLog(athlete.professor_id, athlete.id, workoutRef.current || null, {
        log_date: todayISO(),
        distance_m: distFinal,
        time_s: time || null,
        avg_pace_s: time && distFinal >= 50 ? Math.round(time / (distFinal / 1000)) : null,
        rpe: rpe ? Number(rpe) : null,
        notes: notes.trim() || null,
        status: 'concluido',
        sport,
        source: 'gps',
        track,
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
          <div className="relative -mx-4 -mt-5 h-[290px] overflow-hidden rounded-b-3xl sm:-mx-6 lg:mx-0 lg:mt-0 lg:rounded-3xl dark:rounded-none lg:dark:rounded-3xl">
            <img src={heroRun} alt="" aria-hidden className="absolute inset-0 h-full w-full object-cover" />
            <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-gray-950/15 via-gray-950/5 to-gray-950" />
            <span className="absolute left-5 top-[calc(1.5rem+env(safe-area-inset-top))] text-[13px] font-semibold tracking-[0.14em] text-white lg:hidden">RUNCOACH</span>
            <div className="absolute inset-x-5 bottom-6 flex flex-col gap-1.5 text-white">
              <span className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-400">Pronto para gravar</span>
              <h1 className="font-display text-[52px] leading-none">Vamos treinar?</h1>
              <span className="text-[15px] leading-snug text-gray-300">Escolha a atividade, confira o GPS e toque em iniciar.</span>
            </div>
          </div>

          {recover && (
            <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950">
              <p className="font-bold">Há uma gravação interrompida ({(recover.state.distance_m / 1000).toFixed(2)} km)</p>
              <p className="mt-1 text-sm">A página foi fechada no meio. O tempo fechada não conta e o trecho sem sinal não soma distância.</p>
              <div className="mt-3 flex gap-2"><Button onClick={recoverNow}>Recuperar e continuar</Button><Button variant="secondary" onClick={() => { clearSaved(); setRecover(null); }}>Descartar</Button></div>
            </div>
          )}

          <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Atividade">
            {GPS_SPORTS.map((x) => (
              <button key={x.value} type="button" role="radio" aria-checked={sport === x.value} onClick={() => setSport(x.value)}
                className={`flex h-[78px] flex-col items-center justify-center gap-1 rounded-[14px] border-2 px-1 text-center transition active:scale-95 ${sport === x.value ? 'border-brand-400 bg-gray-100 text-brand-700 dark:bg-gray-900 dark:text-brand-400' : 'border-transparent bg-gray-100 dark:bg-gray-900'}`}>
                <span className="text-2xl leading-none" aria-hidden>{x.emoji}</span>
                <span className="text-xs font-bold">{x.label.split(' / ')[0]}</span>
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between gap-3 rounded-[14px] bg-gray-100 p-3.5 dark:bg-gray-900">
            <div className="flex min-w-0 items-center gap-3">
              <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${gps.state === 'ok' ? 'bg-green-100 text-green-600' : gps.state === 'weak' ? 'bg-amber-100 text-amber-600' : gps.state === 'error' ? 'bg-red-100 text-red-600' : 'bg-gray-100 text-gray-500 dark:bg-gray-800'}`}>
                <Satellite size={20} className={gps.state === 'checking' ? 'animate-pulse' : ''} />
              </span>
              <div>
                <p className="font-bold">{gps.state === 'ok' ? ((gps.acc ?? 99) <= FOOT.startAccuracyM ? 'GPS pronto' : 'GPS quase pronto') : gps.state === 'weak' ? 'Sinal fraco' : gps.state === 'checking' ? 'Procurando sinal...' : gps.state === 'error' ? 'GPS indisponível' : 'Sinal de GPS'}</p>
                <p className="text-xs text-gray-500">{gps.state === 'ok' || gps.state === 'weak' ? `Precisão de ±${gps.acc} m${gps.state === 'weak' ? ((gps.acc ?? 0) > 100 ? ' — ligue a localização precisa do aparelho e vá para um local aberto' : ' — vá para um local aberto e aguarde') : (gps.acc ?? 99) > FOOT.startAccuracyM ? ' — aguarde mais um pouco para a gravação começar já' : ' — pode iniciar'}` : gps.msg ?? 'Procurando sinal. Fique em local aberto.'}</p>
              </div>
            </div>
            <Button size="sm" variant="secondary" onClick={startWarm}>Procurar de novo</Button>
          </div>

          {planned.length > 0 && (
            <div>
              <p className="mb-2 font-display text-2xl uppercase leading-none tracking-wide">Qual treino você vai fazer?</p>
              <div className="flex gap-2 overflow-x-auto pb-1">
                <button onClick={() => setWorkoutId('none')} className={`shrink-0 rounded-[14px] border-2 px-4 py-2.5 text-sm font-bold ${chosen === '' ? 'border-brand-400 bg-gray-100 text-brand-700 dark:bg-gray-900 dark:text-brand-400' : 'border-transparent bg-gray-100 dark:bg-gray-900'}`}>Livre</button>
                {planned.map((w) => (
                  <button key={w.id} onClick={() => setWorkoutId(w.id)} className={`shrink-0 rounded-[14px] border-2 px-4 py-2.5 text-left text-sm ${chosen === w.id ? 'border-brand-400 bg-gray-100 dark:bg-gray-900' : 'border-transparent bg-gray-100 dark:bg-gray-900'}`}>
                    <span className="block font-display text-xl leading-tight">{w.name}</span>
                    <span className="block text-xs text-gray-500">{w.distance_m ? formatDistance(w.distance_m) : workoutTypeLabel(w.workout_type)}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {wk && <div className="card p-3"><p className="mb-2 font-display text-2xl uppercase leading-none tracking-wide">O que fazer hoje</p><RunPlan w={wk} /></div>}

          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-[14px] bg-gray-100 p-3.5 dark:bg-gray-900">
            <span><span className="block font-bold">Treinador por voz</span><span className="text-xs text-gray-500">Avisa o tempo e o ritmo a cada km</span></span>
            <span className={`relative h-7 w-12 shrink-0 rounded-full transition ${voice ? 'bg-brand-500' : 'bg-gray-300 dark:bg-gray-700'}`}>
              <input type="checkbox" className="peer sr-only" checked={voice} onChange={(e) => { setVoice(e.target.checked); if (e.target.checked) { voiceSvc().unlock(); speak('Voz ligada.'); } }} aria-label="Treinador por voz" />
              <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${voice ? 'left-[22px]' : 'left-0.5'}`} />
            </span>
          </label>

          {voice && (
            <div className="flex items-center justify-between gap-3 px-1 text-xs text-gray-500">
              <span>{!voiceSvc().supported() ? 'Este navegador não fala: você receberá bipes e vibração.' : (voiceSvc().hasPortugueseVoice() || !voiceSvc().hasAnyVoice()) ? 'Aumente o volume do celular (não deixe no silencioso).' : 'Sem voz em português neste aparelho: pode falar com sotaque. Bipes e vibração avisam as trocas.'}</span>
              <Button size="sm" variant="secondary" onClick={() => { voiceSvc().unlock(); speak('Teste de voz. Se você ouviu isto, está tudo certo.'); voiceSvc().cue(); }}>Testar voz</Button>
            </div>
          )}

          <p className="px-2 text-center text-xs text-gray-500">Mantenha a tela ligada e esta página aberta: o navegador pausa o GPS em segundo plano. Se a página fechar, a gravação fica salva e dá para recuperar.</p>
          <div className="sticky bottom-24 z-20 lg:bottom-4">
            <button onClick={() => { voiceSvc().unlock(); setCount(3); }} aria-label={`Iniciar ${sp.label}`} className="flex h-14 w-full items-center justify-center gap-2 rounded-[14px] bg-brand-500 text-base font-bold tracking-[0.04em] text-on-brand shadow-xl transition active:scale-[0.98]">
              <Play size={20} fill="currentColor" /> Iniciar {sp.label.split(' / ')[0].toLowerCase()}
            </button>
          </div>
        </>
      )}

      {(phase === 'recording' || phase === 'paused') && (
        <div className="fixed inset-0 z-[45] overflow-y-auto bg-gray-950 text-gray-100">
          <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[220px] bg-cover bg-center" style={{ backgroundImage: `linear-gradient(180deg, rgba(11,13,16,0.15) 0%, rgb(11,13,16) 100%), url(${heroRun})` }} />
          <div className="relative mx-auto flex max-w-md flex-col gap-3.5 px-4 pb-40 pt-[calc(1.5rem+env(safe-area-inset-top))]">
            <div className="flex items-center justify-between">
              <span className={`inline-flex items-center gap-2 rounded-full px-3 py-[7px] text-xs font-bold uppercase tracking-[0.08em] ${phase === 'recording' ? 'bg-[#3A1518] text-[#FF9A9A]' : 'bg-amber-500/20 text-amber-300'}`}>
                <span className={`h-2 w-2 rounded-full ${phase === 'recording' ? 'animate-pulse bg-[#FF5C5C]' : 'bg-amber-400'}`} />{phase === 'recording' ? 'Gravando' : 'Pausado'}
              </span>
              <span className="inline-flex items-center gap-2 text-[13px] text-gray-400"><span className={`h-[9px] w-[9px] rounded-full ${gpsDot}`} aria-hidden />GPS · {sp.label.split(' / ')[0]}</span>
            </div>

            <div className={wk ? 'mt-14' : 'mt-14'}>{wk && <RunGuide w={wk} elapsedS={elapsed} distanceM={stRef.current.distance_m} recording={phase === 'recording'} voice={voice} speak={speak} />}</div>

            <div className={`flex flex-col items-center pt-1.5 ${wk ? '' : 'mt-14'}`}>
              <p className="font-display text-[130px] leading-[0.95] tracking-[-0.03em] tabular-nums" aria-label="Distância em quilômetros">{(dist / 1000).toFixed(2).replace('.', ',')}</p>
              <p className="mt-1 text-[15px] font-semibold text-gray-400">quilômetros</p>
              {target ? <p className="mt-1 text-xs font-semibold text-brand-400">{Math.round(progress * 100)}% de {formatDistance(target)}</p> : null}
            </div>

            <dl className="grid grid-cols-3 rounded-[20px] border border-gray-800 bg-gray-900 text-center">
              {[['Tempo', formatDuration(Math.round(elapsed))], ['Ritmo', cur ? formatPace(cur).replace('/km', '') : '—'], ['Médio', avg ? formatPace(avg).replace('/km', '') : '—']].map(([k, v], i) => (
                <div key={k} className={`px-1 py-3 ${i === 1 ? 'border-x border-gray-800' : ''}`}><dt className="text-[11px] uppercase tracking-[0.06em] text-gray-400">{k}</dt><dd className="font-display text-[30px] leading-tight tabular-nums">{v}</dd></div>
              ))}
            </dl>

            {liveRoute && liveEnd && (
              <div className="h-[120px] overflow-hidden rounded-[20px] border border-gray-800 bg-gray-900">
                <svg viewBox="0 0 300 140" className="h-full w-full" role="img" aria-label="Seu trajeto até agora">
                  <polyline points={liveRoute} fill="none" style={{ stroke: 'rgb(var(--brand-400))' }} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
                  <circle cx={liveEnd[0]} cy={liveEnd[1]} r="9" style={{ fill: 'rgb(var(--brand-400))' }} opacity=".35"><animate attributeName="r" values="6;14;6" dur="1.6s" repeatCount="indefinite" /></circle>
                  <circle cx={liveEnd[0]} cy={liveEnd[1]} r="5" fill="#F4F6F8" />
                </svg>
              </div>
            )}

            {gpsMsg && <p role="status" className="flex items-center justify-center gap-1 rounded-xl bg-amber-500/15 py-2 text-sm font-semibold text-amber-200"><MapPin size={14} /> {gpsMsg}</p>}

            {track.splits.length > 0 && (
              <div className="flex gap-2 overflow-x-auto pb-1" aria-label="Parciais por quilômetro">
                {track.splits.map((x) => (
                  <div key={x.km} className={`shrink-0 rounded-xl px-3 py-2 text-center ${x.pace_s === bestKm ? 'bg-green-500/20 text-green-200' : 'bg-gray-900'}`}>
                    <p className="text-[11px] font-semibold text-gray-400">KM {x.km}</p>
                    <p className="font-extrabold tabular-nums">{formatPace(x.pace_s)}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="fixed inset-x-0 bottom-0 z-[46] flex h-[120px] items-center justify-center gap-9 bg-gradient-to-b from-transparent to-gray-950 pb-[env(safe-area-inset-bottom)] pt-5" style={{ backgroundImage: 'linear-gradient(180deg, rgba(11,13,16,0), #0B0D10 40%)' }}>
            {phase === 'recording' ? (
              <button onClick={pause} aria-label="Pausar" className="flex h-[76px] w-[76px] items-center justify-center rounded-full bg-[#F4F6F8] text-gray-950 transition active:scale-90"><Pause size={30} fill="currentColor" /></button>
            ) : (
              <button onClick={resume} aria-label="Continuar" className="flex h-[76px] w-[76px] items-center justify-center rounded-full bg-brand-500 text-on-brand transition active:scale-90"><Play size={30} fill="currentColor" /></button>
            )}
            <div className="flex flex-col items-center gap-1.5">
              <button onPointerDown={holdStart} onPointerUp={holdEnd} onPointerLeave={holdEnd} onPointerCancel={holdEnd} onKeyDown={(e) => { if (e.key === 'Enter') finish(); }} aria-label="Segure para finalizar" className="relative flex h-[76px] w-[76px] touch-none select-none items-center justify-center rounded-full bg-[#E5484D] text-white">
                <svg viewBox="0 0 80 80" className="absolute inset-0 -rotate-90" aria-hidden><circle cx="40" cy="40" r="36" fill="none" stroke="rgba(255,255,255,.9)" strokeWidth="5" strokeDasharray={2 * Math.PI * 36} strokeDashoffset={2 * Math.PI * 36 * (1 - hold)} strokeLinecap="round" /></svg>
                <span className="h-6 w-6 rounded-md bg-white" />
              </button>
              <span className="text-[11px] text-gray-400">segure p/ finalizar</span>
            </div>
          </div>
        </div>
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
              <Field label="Distância real em km (opcional)" hint={`O GPS mediu ${(stRef.current.distance_m / 1000).toFixed(2).replace('.', ',')} km. Se você sabe o percurso exato (pista, trajeto conhecido ou outro app), informe aqui para corrigir.`}>
                <input className="input" inputMode="decimal" value={distAdj} onChange={(e) => setDistAdj(e.target.value.replace(/[^\d.,]/g, ''))} placeholder="ex.: 3,09" />
              </Field>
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
