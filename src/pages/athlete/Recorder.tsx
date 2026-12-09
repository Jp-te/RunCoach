import { useCallback, useEffect, useRef, useState } from 'react';
import { MapPin, Pause, Play, Square, Volume2, VolumeX } from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';
import { useAsync } from '../../hooks/useAsync';
import { listWorkouts, saveLog } from '../../services/training';
import { errorMessage } from '../../services/db';
import { SPORTS, RPE_LABELS, workoutTypeLabel } from '../../utils/constants';
import { BIKE, FOOT, addPoint, avgPaceS, breakSegment, currentPaceS, initTrack, routeToSvg, toTrackData, type TrackState } from '../../utils/geo';
import { addDays, formatDistance, formatDuration, formatPace, todayISO } from '../../utils/format';
import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';
import { Badge, ErrorBox, PageHeader, Section, Spinner } from '../../components/ui/Misc';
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
  const { data, loading, error, reload } = useAsync(async () => {
    if (!athlete) return null;
    return listWorkouts({ athleteId: athlete.id, from: addDays(today, -1), to: addDays(today, 1) });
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

  const onPos = useCallback((pos: { timestamp: number; coords: { latitude: number; longitude: number; accuracy: number; altitude: number | null } }) => {
    const prev = stRef.current;
    const next = addPoint(prev, { lat: pos.coords.latitude, lng: pos.coords.longitude, t: pos.timestamp, alt: pos.coords.altitude, acc: pos.coords.accuracy }, sportRef.current === 'ciclismo' ? BIKE : FOOT);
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
    setGpsMsg(pos.coords.accuracy > 30 ? `Sinal fraco (±${Math.round(pos.coords.accuracy)} m)` : '');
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
    }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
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
  const elapsed = phase === 'idle' ? 0 : Math.max(0, ((phase === 'paused' ? pauseStart.current : Date.now()) - startedAt.current - pausedMs.current) / 1000);
  const dist = track.distance_m;
  const avg = avgPaceS(track);
  const cur = phase === 'recording' ? currentPaceS(track) : null;
  const planned = (data ?? []).filter((w) => w.sport === 'corrida' || w.sport === sport || !w.sport);

  function start() {
    stRef.current = initTrack();
    setTrack(stRef.current);
    startedAt.current = Date.now();
    pausedMs.current = 0;
    lastSave.current = 0; lastSaveM.current = 0;
    setSaved(false); setRpe(''); setNotes(''); setGpsMsg('Procurando sinal de GPS...');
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
    setSport(r.sport); setWorkoutId(r.workoutId);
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
      localStorage.setItem(KEY, JSON.stringify({ athleteId: athlete?.id, sport, workoutId, state: stRef.current, startedAt: startedAt.current, pausedMs: pausedMs.current, savedAt: Date.now() }));
    } catch { /* ignora */ }
    if (voice) speak('Atividade finalizada.');
    setPhase('done');
  }
  function discard() { clearSaved(); stopWatch(); unlock(); stRef.current = initTrack(); setTrack(stRef.current); setPhase('idle'); }

  async function save() {
    if (!athlete) return;
    setBusy(true);
    try {
      const s = stRef.current;
      const time = Math.round(s.moving_s);
      await saveLog(athlete.professor_id, athlete.id, workoutId || null, {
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

  return (
    <div className="space-y-5">
      <PageHeader title="Gravar atividade" subtitle="Acompanhe distância, ritmo e parciais por GPS enquanto treina." />

      {phase === 'idle' && recover && (
        <div className="card space-y-3 border-amber-300 bg-amber-50 dark:bg-amber-950">
          <p className="font-semibold">Há uma gravação interrompida ({(recover.state.distance_m / 1000).toFixed(2)} km).</p>
          <p className="text-sm">A página foi fechada ou recarregada no meio da atividade. O tempo em que ficou fechada não é contado, e o trecho sem sinal não soma distância.</p>
          <div className="flex gap-2"><Button onClick={recoverNow}>Recuperar e continuar</Button><Button variant="secondary" onClick={() => { clearSaved(); setRecover(null); }}>Descartar</Button></div>
        </div>
      )}
      {phase === 'idle' && (
        <div className="card space-y-4">
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Atividade">
            {GPS_SPORTS.map((s) => (
              <button key={s.value} type="button" role="radio" aria-checked={sport === s.value} onClick={() => setSport(s.value)}
                className={`rounded-full border px-3 py-1.5 text-sm ${sport === s.value ? 'border-brand-500 bg-brand-50 font-semibold text-brand-700 dark:bg-brand-900/30 dark:text-brand-300' : 'border-gray-300 dark:border-gray-700'}`}>
                {s.emoji} {s.label}
              </button>
            ))}
          </div>
          {planned.length > 0 && (
            <Field label="Vincular a um treino planejado (opcional)">
              <select className="input" value={workoutId} onChange={(e) => setWorkoutId(e.target.value)}>
                <option value="">— atividade livre —</option>
                {planned.map((w) => <option key={w.id} value={w.id}>{w.scheduled_date.split('-').reverse().slice(0, 2).join('/')} · {w.name} ({workoutTypeLabel(w.workout_type)})</option>)}
              </select>
            </Field>
          )}
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={voice} onChange={(e) => setVoice(e.target.checked)} /> {voice ? <Volume2 size={16} /> : <VolumeX size={16} />} Treinador por voz (avisos a cada km)
          </label>
          <Button onClick={start}><Play size={16} /> Iniciar {sp.emoji}</Button>
          <p className="text-xs text-gray-500">
            Mantenha a tela ligada e esta página aberta: navegadores pausam o GPS em segundo plano. Se a página fechar, a gravação é salva neste aparelho e você pode recuperá-la. Para atividades sem GPS (esteira, natação, força, ioga), registre manualmente em “Hoje”.
          </p>
        </div>
      )}

      {(phase === 'recording' || phase === 'paused') && (
        <div className="card space-y-4 text-center">
          <div className="flex justify-center gap-2"><Badge tone={phase === 'recording' ? 'green' : 'orange'}>{phase === 'recording' ? 'Gravando' : 'Pausado'}</Badge><Badge tone="gray">{sp.emoji} {sp.label}</Badge></div>
          <p className="text-6xl font-bold tabular-nums" aria-label="Distância">{(dist / 1000).toFixed(2)} <span className="text-2xl font-medium text-gray-500">km</span></p>
          <dl className="grid grid-cols-3 gap-2 text-sm">
            <div><dt className="text-xs text-gray-500">Tempo</dt><dd className="text-xl font-semibold tabular-nums">{formatDuration(Math.round(elapsed))}</dd></div>
            <div><dt className="text-xs text-gray-500">Ritmo atual</dt><dd className="text-xl font-semibold tabular-nums">{cur ? formatPace(cur) : '—'}</dd></div>
            <div><dt className="text-xs text-gray-500">Ritmo médio</dt><dd className="text-xl font-semibold tabular-nums">{avg ? formatPace(avg) : '—'}</dd></div>
          </dl>
          {gpsMsg && <p role="status" className="flex items-center justify-center gap-1 text-sm text-amber-700 dark:text-amber-400"><MapPin size={14} /> {gpsMsg}</p>}
          <div className="flex justify-center gap-3">
            {phase === 'recording' ? <Button variant="secondary" onClick={pause}><Pause size={16} /> Pausar</Button> : <Button onClick={resume}><Play size={16} /> Continuar</Button>}
            <Button variant="danger" onClick={finish}><Square size={16} /> Finalizar</Button>
          </div>
          {track.splits.length > 0 && (
            <ul className="mx-auto max-w-xs text-sm">
              {track.splits.slice(-3).map((s) => <li key={s.km} className="flex justify-between border-t border-gray-100 py-1 dark:border-gray-800"><span>Km {s.km}</span><b>{formatPace(s.pace_s)}</b></li>)}
            </ul>
          )}
        </div>
      )}

      {phase === 'done' && td && (
        <Section title="Resumo da atividade">
          <div className="space-y-4">
            <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
              <div><dt className="text-xs text-gray-500">Distância</dt><dd className="text-lg font-semibold">{formatDistance(Math.round(stRef.current.distance_m))}</dd></div>
              <div><dt className="text-xs text-gray-500">Tempo em movimento</dt><dd className="text-lg font-semibold">{formatDuration(Math.round(stRef.current.moving_s))}</dd></div>
              <div><dt className="text-xs text-gray-500">Ritmo médio</dt><dd className="text-lg font-semibold">{avg ? formatPace(avg) : '—'}</dd></div>
              <div><dt className="text-xs text-gray-500">Ganho de altitude</dt><dd className="text-lg font-semibold">{Math.round(stRef.current.gain_m)} m</dd></div>
            </dl>
            {td.pts.length > 1 && (
              <svg viewBox="0 0 300 200" className="mx-auto w-full max-w-md rounded-lg bg-gray-50 dark:bg-gray-900" role="img" aria-label="Trajeto da atividade">
                <polyline points={routeToSvg(td.pts)} fill="none" stroke="#f97316" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
              </svg>
            )}
            {td.splits.length > 0 && (
              <table className="w-full max-w-xs text-sm"><thead><tr className="text-left text-gray-500"><th>Km</th><th>Tempo</th><th>Ritmo</th></tr></thead>
                <tbody>{td.splits.map((s) => <tr key={s.km} className="border-t border-gray-100 dark:border-gray-800"><td>{s.km}</td><td>{formatDuration(s.time_s)}</td><td>{formatPace(s.pace_s)}</td></tr>)}</tbody></table>
            )}
            {tooShort && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-950 dark:text-amber-300">Menos de 100 m registrados — provavelmente o GPS não pegou sinal. Você pode descartar ou salvar mesmo assim.</p>}
            {!saved && (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Como foi o esforço? (1–10)">
                    <select className="input" value={rpe} onChange={(e) => setRpe(e.target.value)}>
                      <option value="">—</option>
                      {Object.entries(RPE_LABELS).map(([k, v]) => <option key={k} value={k}>{k} · {v}</option>)}
                    </select>
                  </Field>
                  <Field label="Observações"><input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button loading={busy} onClick={save}>Salvar atividade</Button>
                  <Button variant="secondary" onClick={discard}>Descartar</Button>
                </div>
              </>
            )}
            {saved && <Button onClick={() => { discard(); }}>Nova atividade</Button>}
          </div>
        </Section>
      )}
    </div>
  );
}
