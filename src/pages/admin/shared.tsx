import { addDays, todayISO } from '../../utils/format';
import { loadAdminData, type AdminData } from '../../services/admin';

/** Janela de dados do painel: 90 dias de treinos. */
export const WINDOW_DAYS = 90;
export const loadPanel = (): Promise<AdminData> => loadAdminData(addDays(todayISO(), -WINDOW_DAYS));

export const fromToday = (n: number) => addDays(todayISO(), n);

/** Nome do professor responsável; avisa quando o dono não é mais um professor ativo (ex.: conta de admin). */
export function ownerOf(data: AdminData, professorId: string): { name: string; active: boolean } {
  const p = data.profiles.find((x) => x.id === professorId);
  return { name: p?.full_name || p?.email || '—', active: p?.role === 'professor' };
}
