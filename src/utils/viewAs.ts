/** Modo "ver como professor" do admin: SOMENTE LEITURA, guardado só nesta aba (sessionStorage). */
const KEY = 'rc_view_as';

export interface ViewAs { id: string; name: string; email: string }

export function getViewAs(): ViewAs | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    const v = raw ? (JSON.parse(raw) as ViewAs) : null;
    return v && typeof v.id === 'string' ? v : null;
  } catch {
    return null;
  }
}

export function enterViewAs(v: ViewAs): void {
  sessionStorage.setItem(KEY, JSON.stringify(v));
  window.location.hash = '#/professor';
  window.location.reload();
}

export function exitViewAs(): void {
  sessionStorage.removeItem(KEY);
  window.location.hash = '#/admin/professores';
  window.location.reload();
}

/** Tabelas que têm professor_id: no modo "ver como", toda leitura é filtrada pelo professor escolhido. */
export const SCOPED_TABLES = new Set([
  'athlete_groups', 'athlete_notes', 'athletes', 'calendar_events', 'categories', 'group_members', 'messages', 'modalities',
  'results', 'sheet_items', 'sheets', 'taf_enrollments', 'taf_exams', 'taf_goals', 'taf_results', 'taf_tests',
  'training_plans', 'workout_logs', 'workout_templates', 'workouts',
]);

/**
 * fetch do cliente Supabase. Fora do modo "ver como" não faz nada.
 * No modo: escrita na API de dados é recusada (somente leitura) e leitura ganha o filtro professor_id=eq.<professor>.
 * É conveniência de tela; a segurança real continua no RLS (o admin não tem permissão de escrita nessas tabelas).
 */
export const viewAwareFetch: typeof fetch = (input, init) => {
  const v = getViewAs();
  if (!v) return fetch(input, init);
  const req = input instanceof Request ? input : null;
  const rawUrl = req ? req.url : String(input);
  const url = new URL(rawUrl, window.location.href);
  if (!url.pathname.startsWith('/rest/v1/')) return fetch(input, init);
  const method = (init?.method ?? req?.method ?? 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    return Promise.resolve(
      new Response(JSON.stringify({ message: 'Modo "ver como professor": somente leitura.', code: 'VIEW_ONLY' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      })
    );
  }
  const table = url.pathname.slice('/rest/v1/'.length).split('/')[0];
  if (SCOPED_TABLES.has(table)) {
    url.searchParams.set('professor_id', `eq.${v.id}`);
    return fetch(req ? new Request(url.toString(), req) : url.toString(), init);
  }
  return fetch(input, init);
};
