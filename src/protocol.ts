const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f]/g;
/** 零宽、文字方向覆盖等不可见字符：可用来伪装名字（保留表情用的 U+200D） */
const INVISIBLE_CHARS = /[\u00ad\u200b\u200c\u200e\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/g;

function cleanText(input: unknown, max: number): string {
  if (typeof input !== 'string') return '';
  const s = input
    .replace(CONTROL_CHARS, ' ')
    .replace(INVISIBLE_CHARS, '')
    .replace(/\s+/g, ' ')
    .trim();
  return [...s].slice(0, max).join('');
}
export const NAME_MAX_LENGTH = 12;

/** 清理昵称：同上，最长 12 个字符；为空时返回空字符串 */
export function cleanPlayerName(input: unknown): string {
  return cleanText(input, NAME_MAX_LENGTH);
}
export const ROOM_CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const ROOM_CODE_LENGTH = 4;

export const gifts = {
  coffee: '咖啡',
  melon: '西瓜',
  apple: '苹果',
  rose: '玫瑰',
  egg: '鸡蛋',
  tomato: '番茄',
} as const;
export type Gift = keyof typeof gifts;
export const giftCooldown = 2000;
export type GiftEvent = { t: 'gift'; gift: Gift; from: number; round: number };

export function normalizeRoomCode(input: string): string {
  return input
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .slice(0, ROOM_CODE_LENGTH);
}

import type { View, Action } from './rules';
export type RoomView = {
  code: string;
  id: string;
  seat: number;
  names: string[];
  ready: boolean[];
  online: boolean[];
  waitUntil: number;
  round: number;
  game?: View;
};
export type ClientMessage =
  | { t: 'gift'; gift: Gift; round: number }
  | { t: 'join'; name: string; code: string; token: string; restore: boolean; create?: boolean }
  | { t: 'ready'; round: number }
  | { t: 'act'; round: number; step: number; action: Action }
  | { t: 'leave' | 'cancel' | 'sync' };
export type ServerMessage =
  GiftEvent | { t: 'room'; room: RoomView } | { t: 'closed' | 'error'; message: string };
