import { ACTION_LABELS, type ActionType, type MemoryKind, type Tone } from '../shared/types';

export function pad2(n: number): string {
  return String(Math.floor(n)).padStart(2, '0');
}

export function formatClock(totalMinutes: number): string {
  const m = ((Math.floor(totalMinutes) % 1440) + 1440) % 1440;
  return `${pad2(m / 60)}:${pad2(m % 60)}`;
}

export function dayOf(at: number): number {
  return Math.floor(at / 1440) + 1;
}

export function formatDateTime(at: number): string {
  return `第 ${dayOf(at)} 天 · ${formatClock(at)}`;
}

export function formatEventTime(at: number, now: number): string {
  if (dayOf(at) === dayOf(now)) return formatClock(at);
  return `D${dayOf(at)} ${formatClock(at)}`;
}

export function timeWord(totalMinutes: number): string {
  const h = (((totalMinutes % 1440) + 1440) % 1440) / 60;
  if (h < 5) return '夜深了';
  if (h < 8) return '清晨';
  if (h < 11) return '上午';
  if (h < 13) return '正午';
  if (h < 17) return '午后';
  if (h < 19) return '傍晚';
  if (h < 22) return '入夜';
  return '夜深了';
}

export function weekdayLabel(dayIndexZeroBased: number): string {
  return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][((dayIndexZeroBased % 7) + 7) % 7]!;
}

export function moodInfo(mood: number): { label: string; emoji: string } {
  if (mood >= 80) return { label: '心花怒放', emoji: '✨' };
  if (mood >= 66) return { label: '神采奕奕', emoji: '😊' };
  if (mood >= 52) return { label: '平和自在', emoji: '🙂' };
  if (mood >= 38) return { label: '有点倦了', emoji: '😌' };
  if (mood >= 24) return { label: '蔫蔫的', emoji: '😮‍💨' };
  return { label: '急需充电', emoji: '🥀' };
}

export function relationshipInfo(affinity: number, familiarity: number): { label: string; tone: string } {
  if (familiarity < 16) return { label: '点头之交', tone: '#94a3ad' };
  if (affinity <= -40) return { label: '冤家', tone: '#e58f9e' };
  if (affinity <= -10) return { label: '有点不对付', tone: '#dba17c' };
  if (affinity >= 62) return { label: '挚友', tone: '#f0c36c' };
  if (affinity >= 36) return { label: '朋友', tone: '#8fd2b2' };
  if (affinity >= 18) return { label: '熟人', tone: '#a5c5cf' };
  return { label: '街坊', tone: '#94a3ad' };
}

export function actionLabel(action?: ActionType): string {
  return action ? ACTION_LABELS[action] : '发呆';
}

export const MEMORY_ICONS: Record<MemoryKind, string> = {
  conversation: '💬',
  event: '✦',
  observation: '👁',
  reflection: '🪞',
  work: '🛠',
  thought: '💭',
};

export function eventIcon(type: string): string {
  switch (type) {
    case 'conversation':
      return '💬';
    case 'player_chat':
      return '🪶';
    case 'garden':
      return '🌱';
    case 'weather':
      return '🌧';
    case 'festival':
      return '✨';
    case 'rumor':
      return '🗣';
    case 'newspaper':
      return '📰';
    case 'milestone':
      return '🏅';
    case 'thought':
      return '💭';
    default:
      return '☀';
  }
}

export function eventLabel(type: string): string {
  switch (type) {
    case 'conversation':
      return '闲聊';
    case 'player_chat':
      return '交谈';
    case 'garden':
      return '小院';
    case 'weather':
      return '天气';
    case 'festival':
      return '节庆';
    case 'rumor':
      return '流言';
    case 'newspaper':
      return '日报';
    case 'milestone':
      return '里程碑';
    case 'thought':
      return '心声';
    default:
      return '小镇';
  }
}

export const TONE_HEX: Record<Tone, string> = {
  amber: '#f0b45f',
  cool: '#74b9e8',
  green: '#79c99e',
  rose: '#e998a6',
  violet: '#b4a2f0',
  muted: '#94a3ad',
};

export function percent(value: number | null | undefined, digits = 0): string {
  if (value == null || Number.isNaN(value)) return '—';
  return `${value.toFixed(digits)}%`;
}

export function remainingLabel(until: number | null, now: number): string {
  if (until == null) return '';
  const left = Math.max(0, Math.ceil(until - now));
  return `${left} 分钟`;
}
