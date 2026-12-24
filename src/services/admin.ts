import { supabase } from '../integrations/supabase/client';
import { fetchAll, unwrap } from './db';
import type { Message } from '../types';

export interface AdminProfile {
  id: string;
  email: string;
  full_name: string;
  role: 'professor' | 'atleta' | 'admin';
  created_at: string;
}
export interface AdminAthlete {
  id: string;
  professor_id: string;
  user_id: string | null;
  full_name: string;
  email: string;
  modalities: string[];
  status: 'ativo' | 'inativo';
  is_demo: boolean;
  created_at: string;
}
export interface AdminLog {
  id: string;
  athlete_id: string;
  professor_id: string;
  log_date: string;
  distance_m: number | null;
  time_s: number | null;
  status: string;
  sport: string | null;
  source: string | null;
  created_at: string;
}
export interface AuditEntry {
  id: string;
  admin_id: string;
  action: string;
  target_type: string | null;
  target_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export interface AdminData {
  profiles: AdminProfile[];
  athletes: AdminAthlete[];
  logs: AdminLog[];
}

/** Carrega tudo que o painel precisa (o admin lê todas as tabelas pelo RLS; os logs vêm dos últimos 90 dias). */
export async function loadAdminData(sinceISO: string): Promise<AdminData> {
  const [profiles, athletes, logs] = await Promise.all([
    fetchAll<AdminProfile>((f, t) => supabase.from('profiles').select('id,email,full_name,role,created_at').order('created_at').range(f, t)),
    fetchAll<AdminAthlete>((f, t) =>
      supabase.from('athletes').select('id,professor_id,user_id,full_name,email,modalities,status,is_demo,created_at').order('full_name').range(f, t)
    ),
    fetchAll<AdminLog>((f, t) =>
      supabase
        .from('workout_logs')
        .select('id,athlete_id,professor_id,log_date,distance_m,time_s,status,sport,source,created_at')
        .gte('log_date', sinceISO)
        .order('log_date', { ascending: false })
        .range(f, t)
    ),
  ]);
  return { profiles, athletes, logs };
}

export async function listAudit(limit = 300): Promise<AuditEntry[]> {
  return unwrap<AuditEntry[]>(await supabase.from('admin_audit_log').select('*').order('created_at', { ascending: false }).limit(limit));
}

/** Lê a conversa de um atleta. A função do banco registra a abertura na auditoria. */
export async function readConversation(athleteId: string): Promise<Message[]> {
  return unwrap<Message[]>(await supabase.rpc('admin_read_conversation', { p_athlete_id: athleteId }));
}

/** Derivados usados em várias telas. */
export function lastLogByAthlete(logs: AdminLog[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const l of logs) if (!m.has(l.athlete_id) || l.log_date > (m.get(l.athlete_id) as string)) m.set(l.athlete_id, l.log_date);
  return m;
}
export function countByAthlete(logs: AdminLog[], fromISO: string): Map<string, number> {
  const m = new Map<string, number>();
  for (const l of logs) if (l.log_date >= fromISO) m.set(l.athlete_id, (m.get(l.athlete_id) ?? 0) + 1);
  return m;
}

export interface UserStatus { user_id: string; last_sign_in_at: string | null; blocked: boolean; confirmed: boolean }
export interface TransferSummary { treinos: number; registros: number; resultados: number; mensagens: number; eventos: number; anotacoes: number; planos: number; grupos_removidos: number }

export async function listUserStatus(): Promise<Map<string, UserStatus>> {
  const rows = unwrap<UserStatus[]>(await supabase.rpc('admin_user_status'));
  return new Map(rows.map((r) => [r.user_id, r]));
}
export async function transferAthlete(athleteId: string, newProfessorId: string): Promise<TransferSummary> {
  return unwrap<TransferSummary>(await supabase.rpc('admin_transfer_athlete', { p_athlete_id: athleteId, p_new_professor: newProfessorId }));
}
export async function addProfessor(email: string): Promise<void> {
  unwrap(await supabase.rpc('admin_add_professor', { p_email: email }));
}
export async function addAthlete(professorId: string, name: string, email: string): Promise<void> {
  unwrap(await supabase.rpc('admin_add_athlete', { p_professor: professorId, p_name: name, p_email: email }));
}
export async function setAthleteStatus(athleteId: string, status: 'ativo' | 'inativo'): Promise<void> {
  unwrap(await supabase.rpc('admin_set_athlete_status', { p_athlete_id: athleteId, p_status: status }));
}
export async function setProfessorBlocked(professorId: string, blocked: boolean): Promise<void> {
  unwrap(await supabase.rpc('admin_set_professor_blocked', { p_professor: professorId, p_blocked: blocked }));
}
export async function deleteAthlete(athleteId: string, confirmName: string): Promise<void> {
  unwrap(await supabase.rpc('admin_delete_athlete', { p_athlete_id: athleteId, p_confirm_name: confirmName }));
}
