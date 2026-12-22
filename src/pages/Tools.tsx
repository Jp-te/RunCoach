import { useMemo, useState } from 'react';
import { Info } from 'lucide-react';
import { PageHeader, Section } from '../components/ui/Misc';
import { Field } from '../components/ui/Field';
import { RACES, estimateMaxHr, formatClock, formatPaceS, hrZones, pacePerKm, paceZones, predictTime } from '../utils/predict';
import { maskTime, parseDuration } from '../utils/format';

/** Calculadoras para corredores — estimativas, não substituem avaliação profissional. */
export default function Tools() {
  const [raceKey, setRaceKey] = useState('5k');
  const [time, setTime] = useState('');
  const [age, setAge] = useState('');
  const [maxHr, setMaxHr] = useState('');
  const [restHr, setRestHr] = useState('');

  const race = RACES.find((r) => r.key === raceKey)!;
  const t = time.trim() ? parseDuration(time) : null;
  const preds = useMemo(() => (t ? RACES.map((r) => ({ r, s: predictTime(t, race.m, r.m) })) : []), [t, race.m]);
  const pace5k = t ? predictTime(t, race.m, 5000) / 5 : null;
  const zones = useMemo(() => (pace5k ? paceZones(pace5k) : []), [pace5k]);

  const maxN = Number(maxHr) || (Number(age) > 10 ? estimateMaxHr(Number(age)) : null);
  const restN = Number(restHr) || undefined;
  const hz = maxN && maxN > 100 && maxN < 230 ? hrZones(maxN, restN && restN > 30 && restN < maxN ? restN : undefined) : [];

  return (
    <div className="space-y-5">
      <PageHeader title="Ferramentas" subtitle="Previsão de provas, zonas de ritmo e zonas de frequência cardíaca." />
      <p className="flex items-start gap-2 text-sm text-gray-600 dark:text-gray-400">
        <Info size={16} className="mt-0.5 shrink-0" /> São estimativas por fórmulas conhecidas (Riegel, Tanaka, Karvonen). Funcionam melhor com um tempo recente de prova ou teste máximo.
      </p>

      <Section title="Previsão de provas e zonas de ritmo">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Prova de referência">
            <select className="input" value={raceKey} onChange={(e) => setRaceKey(e.target.value)}>
              {RACES.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
            </select>
          </Field>
          <Field label="Tempo feito" hint="Digite só os números: 1500 vira 15:00" error={time.trim() && t == null ? 'Formato inválido.' : undefined}>
            <input className="input" value={time} onChange={(e) => setTime(maskTime(e.target.value))} placeholder="25:00" inputMode="numeric" />
          </Field>
        </div>
        {t != null && (
          <div className="mt-4 grid gap-5 lg:grid-cols-2">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="mb-1 text-left text-xs font-semibold uppercase text-gray-500">Tempos previstos</caption>
                <thead><tr className="text-left text-gray-500"><th className="py-1">Prova</th><th>Tempo</th><th>Ritmo</th></tr></thead>
                <tbody>
                  {preds.map(({ r, s }) => (
                    <tr key={r.key} className="border-t border-gray-100 dark:border-gray-800">
                      <td className="py-1.5">{r.label}</td><td className="font-semibold">{formatClock(s)}</td><td>{formatPaceS(pacePerKm(s, r.m))}/km</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="mb-1 text-left text-xs font-semibold uppercase text-gray-500">Zonas de ritmo</caption>
                <tbody>
                  {zones.map((z) => (
                    <tr key={z.key} className="border-t border-gray-100 dark:border-gray-800">
                      <td className="py-1.5"><p className="font-medium">{z.label}</p><p className="text-xs text-gray-500">{z.hint}</p></td>
                      <td className="whitespace-nowrap font-semibold">{formatPaceS(z.fastS)}–{formatPaceS(z.slowS)}/km</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
        <p className="mt-3 text-xs text-gray-500">Previsões de maratona costumam ser otimistas para quem treina pouco volume semanal.</p>
      </Section>

      <Section title="Zonas de frequência cardíaca">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Idade (estima a FC máxima)"><input className="input" inputMode="numeric" value={age} onChange={(e) => setAge(e.target.value)} placeholder="30" /></Field>
          <Field label="FC máxima real (opcional)"><input className="input" inputMode="numeric" value={maxHr} onChange={(e) => setMaxHr(e.target.value)} placeholder="190" /></Field>
          <Field label="FC de repouso (opcional)" hint="Com ela, usa a reserva cardíaca (Karvonen)."><input className="input" inputMode="numeric" value={restHr} onChange={(e) => setRestHr(e.target.value)} placeholder="55" /></Field>
        </div>
        {hz.length > 0 && (
          <table className="mt-4 w-full text-sm">
            <caption className="mb-1 text-left text-xs font-semibold uppercase text-gray-500">FC máxima usada: {maxN} bpm{Number(maxHr) ? '' : ' (estimada)'}</caption>
            <tbody>
              {hz.map((z) => (
                <tr key={z.key} className="border-t border-gray-100 dark:border-gray-800">
                  <td className="py-1.5"><p className="font-medium">{z.label}</p><p className="text-xs text-gray-500">{z.hint}</p></td>
                  <td className="whitespace-nowrap font-semibold">{z.fromBpm}–{z.toBpm} bpm</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>
    </div>
  );
}
