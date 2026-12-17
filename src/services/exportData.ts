import { supabase } from '../integrations/supabase/client';

/** Tabelas com dados do atleta. A segurança por linha (RLS) já limita ao próprio atleta. */
const TABLES = ['workout_logs', 'results', 'taf_results', 'taf_enrollments', 'taf_goals', 'training_plans', 'messages'] as const;

/** Monta um arquivo JSON com os dados do atleta logado e dispara o download. */
export async function downloadMyData(athleteId: string, email: string): Promise<void> {
  const out: Record<string, unknown> = { gerado_em: new Date().toISOString(), email };
  const { data: ath, error: aErr } = await supabase.from('athletes').select('*').eq('id', athleteId).maybeSingle();
  if (aErr) throw aErr;
  out.cadastro = ath;
  for (const t of TABLES) {
    const { data, error } = await supabase.from(t).select('*').eq('athlete_id', athleteId);
    if (error) throw error;
    out[t] = data ?? [];
  }
  const blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `meus-dados-runcoach-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
