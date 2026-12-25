import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { enterViewAs, getViewAs, viewAwareFetch } from './viewAs';

const BASE = 'https://x.supabase.co';

describe('viewAwareFetch (modo ver como professor)', () => {
  const spy = vi.fn(async (_i: RequestInfo | URL, _init?: RequestInit) => new Response('[]', { status: 200 }));
  const store = new Map<string, string>();
  beforeEach(() => {
    spy.mockClear();
    store.clear();
    vi.stubGlobal('fetch', spy);
    vi.stubGlobal('sessionStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
    vi.stubGlobal('window', { location: { href: 'https://app.example.com/' } });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('sem o modo ligado, não mexe em nada', async () => {
    await viewAwareFetch(`${BASE}/rest/v1/athletes?select=*`, { method: 'POST' });
    expect(spy).toHaveBeenCalledWith(`${BASE}/rest/v1/athletes?select=*`, { method: 'POST' });
  });

  describe('com o modo ligado', () => {
    beforeEach(() => sessionStorage.setItem('rc_view_as', JSON.stringify({ id: 'prof-1', name: 'Prof', email: 'p@x.com' })));

    it('lê só dados do professor escolhido', async () => {
      await viewAwareFetch(`${BASE}/rest/v1/athletes?select=*&order=full_name`);
      const sent = String(spy.mock.calls[0][0]);
      expect(sent).toContain('professor_id=eq.prof-1');
      expect(sent).toContain('order=full_name');
    });

    it('também filtra leituras do tipo HEAD (contagens)', async () => {
      await viewAwareFetch(`${BASE}/rest/v1/workouts?select=id`, { method: 'HEAD' });
      expect(String(spy.mock.calls[0][0])).toContain('professor_id=eq.prof-1');
    });

    it.each(['POST', 'PATCH', 'PUT', 'DELETE'])('recusa %s na API de dados (somente leitura)', async (method) => {
      const r = await viewAwareFetch(`${BASE}/rest/v1/athletes`, { method });
      expect(r.status).toBe(403);
      expect(spy).not.toHaveBeenCalled();
    });

    it('recusa chamadas de função (rpc) que escrevem', async () => {
      const r = await viewAwareFetch(`${BASE}/rest/v1/rpc/assign_sheet`, { method: 'POST' });
      expect(r.status).toBe(403);
    });

    it('não filtra tabelas sem professor_id nem outras APIs', async () => {
      await viewAwareFetch(`${BASE}/rest/v1/profiles?select=id`);
      await viewAwareFetch(`${BASE}/auth/v1/token`, { method: 'POST' });
      expect(String(spy.mock.calls[0][0])).not.toContain('professor_id');
      expect(spy).toHaveBeenCalledTimes(2);
    });
  });

  it('getViewAs ignora valor corrompido', () => {
    sessionStorage.setItem('rc_view_as', '{lixo');
    expect(getViewAs()).toBeNull();
    expect(typeof enterViewAs).toBe('function');
  });
});
