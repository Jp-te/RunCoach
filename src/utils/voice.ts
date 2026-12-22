/**
 * Treinador por voz confiável no celular.
 * Problemas que resolve: (1) iPhone/Android só liberam a fala depois de um toque do usuário; (2) a voz padrão
 * pode não ser em português; (3) falas fora de ordem ou travadas (bug do Chrome); (4) sem voz, o atleta fica sem aviso.
 * Por isso: desbloqueio no toque, escolha de voz pt-BR, fila com descarte de falas velhas, vigia de travamento,
 * bipe + vibração como reserva.
 */
export interface VoiceEnv {
  synth: SpeechSynthesis | null;
  makeUtterance: (text: string) => SpeechSynthesisUtterance;
  now: () => number;
  setTimer: (fn: () => void, ms: number) => unknown;
  clearTimer: (id: unknown) => void;
  beep: () => void;
  /** Prepara o áudio dentro de um toque (iPhone só toca som se foi liberado por um toque). */
  prime?: () => void;
  vibrate: (p: number[]) => void;
}

const MAX_QUEUE = 3;
const STALE_MS = 12000; // fala que esperou mais que isso já não faz sentido
const WATCHDOG_MS = 9000; // se a fala não terminar, destrava a fila

interface Item { text: string; at: number }

export function createVoice(env: VoiceEnv) {
  const queue: Item[] = [];
  let speaking = false;
  let watchdog: unknown = null;
  let failures = 0;

  const pickVoice = (): SpeechSynthesisVoice | null => {
    const vs = env.synth?.getVoices() ?? [];
    const norm = (l: string) => l.replace('_', '-').toLowerCase();
    return vs.find((v) => norm(v.lang) === 'pt-br') ?? vs.find((v) => norm(v.lang).startsWith('pt')) ?? null;
  };

  function done() {
    if (watchdog != null) env.clearTimer(watchdog);
    watchdog = null;
    speaking = false;
    next();
  }

  function next() {
    if (speaking) return;
    while (queue.length && env.now() - queue[0].at > STALE_MS) queue.shift();
    const item = queue.shift();
    if (!item) return;
    if (!env.synth) { env.beep(); return next(); }
    try {
      if (env.synth.paused) env.synth.resume();
      const u = env.makeUtterance(item.text);
      const v = pickVoice();
      if (v) u.voice = v;
      u.lang = v?.lang ?? 'pt-BR';
      u.rate = 1;
      u.onend = () => { failures = 0; done(); };
      u.onerror = () => { failures++; env.beep(); done(); };
      speaking = true;
      watchdog = env.setTimer(() => { try { env.synth?.cancel(); } catch { /* ignora */ } failures++; env.beep(); done(); }, WATCHDOG_MS);
      env.synth.speak(u);
    } catch {
      speaking = false;
      env.beep();
    }
  }

  return {
    /** Fala o texto (em fila). Textos velhos ou em excesso são descartados para não falar atrasado. */
    speak(text: string) {
      queue.push({ text, at: env.now() });
      while (queue.length > MAX_QUEUE) queue.shift();
      next();
    },
    /** Aviso sem voz: vibra e apita. */
    cue() { env.vibrate([180, 80, 180]); env.beep(); },
    /** Chamar dentro de um toque: deixa o apito pronto para tocar depois, sem toque do usuário. */
    prime() { env.prime?.(); },
    /** Chamar dentro de um toque (iniciar, ligar a voz): libera a fala no iPhone/Android. */
    unlock() {
      try {
        if (!env.synth) return;
        env.synth.getVoices();
        const u = env.makeUtterance(' ');
        u.volume = 0;
        env.synth.speak(u);
      } catch { /* ignora */ }
    },
    hasPortugueseVoice: () => pickVoice() != null,
    /** A lista de vozes carrega depois da tela em muitos aparelhos: vazia = ainda não sabemos. */
    hasAnyVoice: () => (env.synth?.getVoices().length ?? 0) > 0,
    supported: () => env.synth != null,
    /** Falhas seguidas: a tela pode avisar que a voz não está funcionando. */
    failures: () => failures,
    queueLength: () => queue.length,
  };
}

function browserEnv(): VoiceEnv {
  const synth = typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;
  let ctx: AudioContext | null = null;
  return {
    synth,
    makeUtterance: (t) => new SpeechSynthesisUtterance(t),
    now: () => Date.now(),
    setTimer: (fn, ms) => setTimeout(fn, ms),
    clearTimer: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
    prime: () => {
      try {
        const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AC) return;
        ctx ??= new AC();
        if (ctx.state === 'suspended') void ctx.resume();
      } catch { /* ignora */ }
    },
    beep: () => {
      try {
        const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AC) return;
        ctx ??= new AC();
        if (ctx.state === 'suspended') void ctx.resume();
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.frequency.value = 880;
        g.gain.value = 0.15;
        o.connect(g); g.connect(ctx.destination);
        o.start(); o.stop(ctx.currentTime + 0.18);
      } catch { /* ignora */ }
    },
    vibrate: (p) => { try { navigator.vibrate?.(p); } catch { /* ignora */ } },
  };
}

let shared: ReturnType<typeof createVoice> | null = null;
export const voice = () => (shared ??= createVoice(browserEnv()));
export const speak = (t: string) => voice().speak(t);
