// 音乐和报牌短句随页面一起加载，进入人机后断网也能播放。
import openingUrl from '../audio/opening.mp3?inline';
import winUrl from '../audio/win.mp3?inline';
import pass from '../audio/voice/pass.mp3?inline';
import cannot from '../audio/voice/cannot.mp3?inline';
import beat from '../audio/voice/beat.mp3?inline';
import bomb from '../audio/voice/bomb.mp3?inline';
import type { Call, Cue, Effect } from './cues';
import type { Gift } from '../protocol';

const clips: Record<Call, string> = { pass, cannot, beat, bomb };
// 各段录音响度差异较大，保留原文件并在播放时平衡音量。
const levels: Record<Call, number> = { pass: 1.55, cannot: 1.15, beat: 0.65, bomb: 1.95 };
const voices = new Map<Call, Promise<AudioBuffer | undefined>>();
let speaking: AudioBufferSourceNode | undefined;
let winPreview: AudioBufferSourceNode | undefined;
let speechId = 0;

export type AudioPrefs = { music: number; effects: number; voice: boolean };
const legacyMute = localStorage.getItem('qw.sound') === '0';
function readLevel(name: string, initial: number) {
  const stored = localStorage.getItem('qw.audio.' + name);
  return stored !== null && Number.isFinite(+stored)
    ? Math.max(0, Math.min(100, +stored))
    : legacyMute
      ? 0
      : initial;
}
export let preferences: AudioPrefs = {
  music: readLevel('music', 32),
  effects: readLevel('effects', 76),
  voice: localStorage.getItem('qw.audio.voice') !== 'false',
};
type Scene = 'table' | 'blind' | 'end';
let scene: Scene = 'table';
let ctx: AudioContext | undefined, music: GainNode, fx: GainNode;
let loop: AudioBufferSourceNode | undefined;
let opening: AudioBuffer | undefined, victory: AudioBuffer | undefined;
let suspended = false;
function decode(ac: AudioContext, url: string) {
  const bytes = Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0));
  return ac.decodeAudioData(bytes.buffer);
}
function applyMix() {
  if (!ctx) return;
  const t = ctx.currentTime;
  const target = scene === 'end' ? 0 : preferences.music * 0.0052;
  music.gain.cancelScheduledValues(t);
  music.gain.setTargetAtTime(target, t, 0.042);
  fx.gain.setTargetAtTime(preferences.effects / 100, t, 0.009);
  if (loop) loop.playbackRate.setTargetAtTime(scene === 'blind' ? 1.075 : 1, t, 0.15);
}
function unlock() {
  if (document.hidden || (!preferences.music && !preferences.effects)) return;
  if (!ctx) {
    try {
      ctx = new AudioContext();
    } catch {
      return;
    }
    const ac = ctx;
    music = ac.createGain();
    music.gain.value = 0;
    music.connect(ac.destination);
    fx = ac.createGain();
    fx.connect(ac.destination);
    applyMix();
    decode(ac, openingUrl)
      .then((buffer) => {
        opening = buffer;
        loop = ac.createBufferSource();
        loop.buffer = buffer;
        loop.loop = true;
        loop.connect(music);
        loop.start();
        applyMix();
      })
      .catch(() => console.warn('开场曲解码失败'));
    decode(ac, winUrl)
      .then((buffer) => {
        victory = buffer;
      })
      .catch(() => console.warn('结算曲解码失败'));
  }
  if (ctx.state !== 'running') void ctx.resume().catch(() => {});
}
for (const event of ['pointerdown', 'touchend', 'keydown', 'click'])
  window.addEventListener(event, unlock, { capture: true, passive: true });
function clearEffects() {
  stopPreview();
  stopVoice();
  if (ctx) {
    fx.disconnect();
    fx = ctx.createGain();
    fx.gain.value = preferences.effects / 100;
    fx.connect(ctx.destination);
  }
}
function visibility() {
  if (document.hidden) {
    clearEffects();
    if (ctx) {
      suspended = true;
      void ctx.suspend().catch(() => {});
    }
  } else if (suspended && ctx) {
    suspended = false;
    void ctx.resume().catch(() => {});
  }
}
document.addEventListener('visibilitychange', visibility);
window.addEventListener('pageshow', visibility);
export function setScene(next: Scene) {
  scene = next;
  applyMix();
}
export function leaveTable() {
  clearEffects();
  setScene('table');
}
export function updateAudio(change: Partial<AudioPrefs>) {
  preferences = { ...preferences, ...change };
  for (const [k, val] of Object.entries(change)) localStorage.setItem('qw.audio.' + k, String(val));
  if (change.voice === false) stopVoice();
  if (change.effects === 0) clearEffects();
  unlock();
  applyMix();
}
function stopVoice() {
  speechId++;
  speaking?.stop();
  speaking = undefined;
}
export function stopPreview() {
  winPreview?.stop();
  winPreview = undefined;
}
export function preview(cue: Cue) {
  stopPreview();
  stopVoice();
  if (cue.effect === 'win') winPreview = playSound('win');
  else playCue(cue);
}
async function speak(call: Call) {
  if (!ctx || !preferences.voice || !preferences.effects || document.hidden) return;
  stopVoice();
  const id = speechId;
  if (!voices.has(call)) {
    voices.set(
      call,
      decode(ctx, clips[call]).catch(() => {
        console.warn('报牌音频解码失败', call);
        return undefined;
      }),
    );
  }
  const buffer = await voices.get(call);
  // 切后台、静音或抢先出下一手时，丢弃尚未解码完的旧报牌。
  if (id !== speechId) return;
  if (!buffer) {
    if (call === 'bomb') playSound('bomb');
    return;
  }
  speaking = ctx.createBufferSource();
  speaking.buffer = buffer;
  const gain = ctx.createGain();
  gain.gain.value = levels[call];
  speaking.connect(gain).connect(fx);
  speaking.start(ctx.currentTime + 0.025);
}
export function playCue({ effect, delay, call }: Cue) {
  // 用户提供的炸弹已包含爆炸声。静音报牌时保留原来的非语音音效。
  if (!preferences.voice || !call || call === 'beat') {
    playSound(effect, call === 'bomb' ? 0.4 : delay);
  }
  if (call) void speak(call);
}

// 从曲首取第一下独立木鱼敲击，按牌型改变力度、音高和触桌间隔。
function knock(ac: AudioContext, t: number, speed: number, level: number) {
  if (!opening) {
    tone(ac, 510 * speed, t, 0.12, level * 0.26, 340 * speed);
    return;
  }
  const src = ac.createBufferSource(),
    g = ac.createGain();
  src.buffer = opening;
  src.playbackRate.value = speed;
  g.gain.setValueAtTime(level, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.21 / speed);
  src.connect(g).connect(fx);
  src.start(t, 0.215, 0.22);
}
function tone(ac: AudioContext, f: number, t: number, d: number, gain: number, end = f) {
  const osc = ac.createOscillator(),
    g = ac.createGain();
  osc.frequency.setValueAtTime(f, t);
  osc.frequency.exponentialRampToValueAtTime(end, t + d);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  osc.connect(g).connect(fx);
  osc.start(t);
  osc.stop(t + d + 0.01);
}
function noise(ac: AudioContext, t: number, d: number, level: number, from: number, to: number) {
  const b = ac.createBuffer(1, Math.ceil(ac.sampleRate * d), ac.sampleRate);
  const a = b.getChannelData(0);
  for (let i = 0; i < a.length; i++)
    a[i] = (Math.random() * 2 - 1) * (1 - i / a.length) ** 2 * Math.min(1, i / 65);
  const src = ac.createBufferSource(),
    filter = ac.createBiquadFilter();
  src.buffer = b;
  filter.type = 'bandpass';
  filter.Q.value = 0.74;
  filter.frequency.setValueAtTime(from, t);
  filter.frequency.exponentialRampToValueAtTime(to, t + d);
  const gain = ac.createGain();
  gain.gain.value = level;
  src.connect(filter).connect(gain).connect(fx);
  src.start(t);
}
// 互动音效独立于真人报牌，沿用出牌音效的音量和静音设置。
export function playGift(gift: Gift) {
  if (!ctx || document.hidden || !preferences.effects) return;
  const ac = ctx,
    t = ac.currentTime + 0.005;
  switch (gift) {
    case 'coffee':
      for (const f of [1210, 1860, 2440]) tone(ac, f, t, 0.38, 0.065);
      tone(ac, 1710, t + 0.14, 0.28, 0.065);
      break;
    case 'rose':
      [784, 988, 1175, 1568].forEach((f, i) => tone(ac, f, t + i * 0.075, 0.38, 0.09));
      break;
    case 'apple':
    case 'melon':
      for (const d of [0, 0.29]) {
        noise(ac, t + d, 0.12, 0.42, 5800, 1350);
        noise(ac, t + d + 0.045, 0.11, 0.32, 3300, 710);
        if (gift === 'melon') tone(ac, 245, t + d + 0.09, 0.16, 0.15, 580);
      }
      break;
    case 'egg':
    case 'tomato':
      noise(ac, t, 0.21, 0.65, gift === 'egg' ? 4600 : 1800, 390);
      tone(ac, 290, t, 0.18, 0.26, 67);
      for (let i = 0; i < 4; i++) tone(ac, 340 + i * 87, t + 0.06 + i * 0.043, 0.08, 0.08, 155);
  }
}

export function playSound(name: Effect, delay = 0) {
  if (!ctx || document.hidden || !preferences.effects) return;
  const ac = ctx,
    t = ac.currentTime + delay + 0.005;
  function flick(time: number, g: number) {
    noise(ac, time, 0.11, g * 0.52, 5500, 1300);
    noise(ac, time + 0.041, 0.065, g, 2350, 780);
    tone(ac, 360, time + 0.043, 0.1, g * 0.43, 125);
  }
  switch (name) {
    case 'select':
      knock(ac, t, 2, 0.26);
      break;
    case 'deal':
    case 'draw':
      for (let i = 0; i < (name === 'deal' ? 5 : 2); i++) flick(t + i * 0.065, 0.26);
      break;
    case 'play':
    case 'pair':
      flick(t, 0.52);
      knock(ac, t + 0.035, 1.07, 0.47);
      if (name === 'pair') {
        flick(t + 0.071, 0.43);
        knock(ac, t + 0.106, 1.36, 0.48);
      }
      break;
    case 'pass':
      noise(ac, t, 0.15, 0.19, 2400, 480);
      tone(ac, 436, t, 0.21, 0.108, 220);
      break;
    case 'cover':
      flick(t, 0.28);
      knock(ac, t + 0.029, 0.69, 0.4);
      break;
    case 'count':
      knock(ac, t, 1.42, 0.56);
      tone(ac, 785, t, 0.18, 0.09);
      break;
    case 'flip':
      flick(t, 0.42);
      flick(t + 0.06, 0.45);
      noise(ac, t + 0.035, 0.24, 0.32, 900, 6200);
      break;
    case 'bomb':
    case 'four':
    case 'rocket':
    case 'ultimate': {
      const big = name === 'rocket' || name === 'ultimate';
      const impact = t + (big ? 0.13 : 0);
      if (big) tone(ac, 290, t, 0.2, 0.14, 1300);
      noise(ac, impact, 0.62, 0.85, 980, 110);
      tone(ac, 162, impact, 0.63, 0.42, 39);
      noise(ac, impact, 0.12, 0.4, 4200, 500);
      if (name !== 'bomb') {
        noise(ac, impact + 0.14, 0.52, 0.63, 740, 120);
        tone(ac, 123, impact + 0.14, 0.45, 0.33, 44);
      }
      if (big) [523, 659, 784, 1047].forEach((f, i) => tone(ac, f, impact + i * 0.052, 0.41, 0.13));
      if (name === 'ultimate')
        [1318, 1568, 2093].forEach((f, i) => tone(ac, f, impact + 0.26 + i * 0.064, 0.52, 0.11));
      break;
    }
    case 'blind':
      [1, 0.9, 1.45].forEach((s, i) => knock(ac, t + i * 0.121, s, 0.64));
      break;
    case 'chip':
      [1175, 1568, 1976].forEach((f, i) => tone(ac, f, t + i * 0.047, 0.23, 0.105));
      break;
    case 'win':
      if (victory) {
        const src = ac.createBufferSource(),
          g = ac.createGain();
        src.buffer = victory;
        g.gain.value = 0.59;
        src.connect(g).connect(fx);
        src.start(t);
        return src;
      } else [523, 659, 784, 1047].forEach((f, i) => tone(ac, f, t + i * 0.105, 0.6, 0.17));
      break;
    case 'drawGame':
    case 'lose':
      (name === 'lose' ? [440, 392, 330, 220] : [523, 659, 587, 523]).forEach((f, i) =>
        tone(ac, f, t + i * 0.15, 0.71, 0.148),
      );
      break;
  }
}
