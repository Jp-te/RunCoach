import { describe, expect, it } from 'vitest';
import { createVoice, type VoiceEnv } from './voice';

function fake(opts: { voices?: string[]; failEnd?: boolean } = {}) {
  const spoken: string[] = [];
  const timers: { fn: () => void; ms: number }[] = [];
  let now = 0;
  let beeps = 0;
  const utts: { text: string; onend?: () => void; onerror?: () => void; voice?: { lang: string } }[] = [];
  const synth = {
    paused: false as boolean, resume() { (this as { paused: boolean }).paused = false; }, cancel() {},
    getVoices: () => (opts.voices ?? ['pt-BR']).map((lang) => ({ lang }) as SpeechSynthesisVoice),
    speak: (u: { text: string }) => { spoken.push(u.text); },
  } as unknown as SpeechSynthesis;
  const env: VoiceEnv = {
    synth,
    makeUtterance: (text) => { const u = { text } as unknown as SpeechSynthesisUtterance; utts.push(u as never); return u; },
    now: () => now,
    setTimer: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    clearTimer: () => {},
    beep: () => { beeps++; },
    vibrate: () => {},
  };
  return { env, spoken, utts, timers, advance: (ms: number) => { now += ms; }, beeps: () => beeps };
}

describe('voice', () => {
  it('fala uma de cada vez, na ordem, e escolhe a voz pt-BR', () => {
    const f = fake({ voices: ['en-US', 'pt_BR'] });
    const v = createVoice(f.env);
    v.speak('um'); v.speak('dois');
    expect(f.spoken).toEqual(['um']);
    expect(v.hasPortugueseVoice()).toBe(true);
    (f.utts[0] as { onend?: () => void }).onend?.();
    expect(f.spoken).toEqual(['um', 'dois']);
  });
  it('descarta falas velhas e limita a fila', () => {
    const f = fake();
    const v = createVoice(f.env);
    v.speak('a');
    v.speak('b'); v.speak('c'); v.speak('d'); v.speak('e');
    expect(v.queueLength()).toBe(3); // a está falando; fila cortada em 3
    f.advance(20000);
    (f.utts[0] as { onend?: () => void }).onend?.();
    expect(f.spoken).toEqual(['a']); // as demais ficaram velhas demais
  });
  it('destrava a fila se a fala travar (vigia) e apita', () => {
    const f = fake();
    const v = createVoice(f.env);
    v.speak('x'); v.speak('y');
    f.timers[0].fn();
    expect(f.beeps()).toBe(1);
    expect(f.spoken).toEqual(['x', 'y']);
    expect(v.failures()).toBe(1);
  });
  it('sem suporte de fala, apita em vez de ficar mudo', () => {
    const f = fake();
    const v = createVoice({ ...f.env, synth: null });
    v.speak('oi');
    expect(f.beeps()).toBe(1);
    expect(v.supported()).toBe(false);
  });
});
