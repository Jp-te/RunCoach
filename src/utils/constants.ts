export const WORKOUT_TYPES: { value: string; label: string }[] = [
  { value: 'corrida_continua', label: 'Corrida contínua' },
  { value: 'corrida_intervalada', label: 'Corrida intervalada' },
  { value: 'fartlek', label: 'Fartlek' },
  { value: 'longao', label: 'Longão' },
  { value: 'regenerativo', label: 'Regenerativo' },
  { value: 'tiro', label: 'Tiro de velocidade' },
  { value: 'resistencia', label: 'Treinamento de resistência' },
  { value: 'forca', label: 'Treinamento de força' },
  { value: 'tecnica', label: 'Técnica de corrida' },
  { value: 'mobilidade', label: 'Mobilidade' },
  { value: 'limiar', label: 'Ritmo de limiar (tempo run)' },
  { value: 'cross', label: 'Treino cruzado' },
  { value: 'prova', label: 'Prova / teste' },
];
export interface Sport {
  value: string;
  label: string;
  /** Pode ser gravada por GPS (distância ao ar livre). */
  gps: boolean;
  /** Usa distância/ritmo (senão só tempo). */
  distance: boolean;
  emoji: string;
}
export const SPORTS: Sport[] = [
  { value: 'corrida', label: 'Corrida', gps: true, distance: true, emoji: '🏃' },
  { value: 'caminhada', label: 'Caminhada', gps: true, distance: true, emoji: '🚶' },
  { value: 'trilha', label: 'Trilha / caminhada em trilha', gps: true, distance: true, emoji: '🥾' },
  { value: 'ciclismo', label: 'Ciclismo', gps: true, distance: true, emoji: '🚴' },
  { value: 'esteira', label: 'Esteira', gps: false, distance: true, emoji: '🏃‍♂️' },
  { value: 'natacao', label: 'Natação', gps: false, distance: true, emoji: '🏊' },
  { value: 'remo', label: 'Remo', gps: false, distance: true, emoji: '🚣' },
  { value: 'eliptico', label: 'Elíptico / bicicleta ergométrica', gps: false, distance: true, emoji: '🚲' },
  { value: 'forca', label: 'Musculação / funcional', gps: false, distance: false, emoji: '🏋️' },
  { value: 'ioga', label: 'Ioga / pilates / mobilidade', gps: false, distance: false, emoji: '🧘' },
  { value: 'outro', label: 'Outra atividade', gps: false, distance: false, emoji: '⚡' },
];
export const sportOf = (v: string | null | undefined): Sport => SPORTS.find((s) => s.value === v) ?? SPORTS[0];
export const sportLabel = (v: string | null | undefined) => sportOf(v).label;

export const workoutTypeLabel = (v: string) => WORKOUT_TYPES.find((t) => t.value === v)?.label ?? v;

export const INTENSITIES: { value: string; label: string }[] = [
  { value: 'muito_leve', label: 'Muito leve' },
  { value: 'leve', label: 'Leve' },
  { value: 'moderada', label: 'Moderada' },
  { value: 'forte', label: 'Forte' },
  { value: 'maxima', label: 'Máxima' },
];
export const intensityLabel = (v: string | null) => INTENSITIES.find((t) => t.value === v)?.label ?? '—';

export const EXPERIENCE: { value: string; label: string }[] = [
  { value: 'iniciante', label: 'Iniciante' },
  { value: 'intermediario', label: 'Intermediário' },
  { value: 'avancado', label: 'Avançado' },
];
export const experienceLabel = (v: string | null) => EXPERIENCE.find((t) => t.value === v)?.label ?? '—';

export const SHEET_KINDS: { value: string; label: string }[] = [
  { value: 'diaria', label: 'Diária' },
  { value: 'semanal', label: 'Semanal' },
  { value: 'mensal', label: 'Mensal' },
  { value: 'personalizada', label: 'Personalizada' },
];
export const sheetKindLabel = (v: string) => SHEET_KINDS.find((t) => t.value === v)?.label ?? v;

export const EVENT_KINDS: { value: string; label: string }[] = [
  { value: 'competicao', label: 'Competição' },
  { value: 'avaliacao', label: 'Avaliação física' },
  { value: 'taf', label: 'Teste de TAF' },
  { value: 'evento', label: 'Evento importante' },
];
export const eventKindLabel = (v: string) => EVENT_KINDS.find((t) => t.value === v)?.label ?? v;

export const MODALITY_KINDS: { value: string; label: string }[] = [
  { value: 'velocidade', label: 'Velocidade' },
  { value: 'meio-fundo', label: 'Meio-fundo' },
  { value: 'fundo', label: 'Fundo' },
  { value: 'rua', label: 'Corrida de rua / longa distância' },
  { value: 'geral', label: 'Preparação física geral' },
  { value: 'taf', label: 'TAF (teste de aptidão física)' },
  { value: 'outra', label: 'Outra' },
];

export const LOG_STATUS: { value: string; label: string }[] = [
  { value: 'concluido', label: 'Concluído' },
  { value: 'parcial', label: 'Parcialmente concluído' },
  { value: 'nao_realizado', label: 'Não realizado' },
];
export const logStatusLabel = (v: string) => LOG_STATUS.find((t) => t.value === v)?.label ?? v;

export const MESSAGE_KINDS: { value: string; label: string }[] = [
  { value: 'orientacao', label: 'Orientação' },
  { value: 'aviso', label: 'Aviso' },
  { value: 'comentario', label: 'Comentário' },
  { value: 'notificacao', label: 'Notificação' },
];
export const messageKindLabel = (v: string) => MESSAGE_KINDS.find((t) => t.value === v)?.label ?? v;

export const RPE_LABELS: Record<number, string> = {
  1: 'Muito fácil', 2: 'Fácil', 3: 'Leve', 4: 'Moderado', 5: 'Um pouco pesado',
  6: 'Pesado', 7: 'Muito pesado', 8: 'Intenso', 9: 'Quase máximo', 10: 'Máximo',
};

export const CHART_COLORS = ['#f97316', '#0ea5e9', '#16a34a', '#a855f7', '#e11d48', '#ca8a04'];
