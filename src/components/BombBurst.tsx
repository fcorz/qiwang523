import type { CSSProperties } from 'react';
import type { BombEffect } from '../lib/cues';
import '../styles/bomb.css';

const names = { bomb: '炸弹', four: '四炸', rocket: '王炸', ultimate: '炸中炸' };

// 一次点火、一次冲击。粒子按角度和距离分布，重渲染不改变轨迹。
export function BombBurst({ type }: { type: BombEffect }) {
  const name = names[type];
  const big = type === 'rocket' || type === 'ultimate';
  const count = big ? 28 : 18;
  return (
    <div className={'burst burst--' + type} aria-hidden="true">
      <svg className="burst-bomb" viewBox="0 0 140 150">
        <defs>
          <radialGradient id="shell" cx="32%" cy="25%" r="78%">
            <stop stopColor="#8b99bc" />
            <stop offset=".31" stopColor="#36405f" />
            <stop offset=".73" stopColor="#171729" />
            <stop offset=".93" stopColor="#080a17" />
            <stop offset="1" stopColor="#995124" />
          </radialGradient>
          <linearGradient id="brass">
            <stop stopColor="#bb5920" />
            <stop offset=".34" stopColor="#fff4a1" />
            <stop offset=".65" stopColor="#ffc352" />
            <stop offset="1" stopColor="#9b3819" />
          </linearGradient>
        </defs>
        <path d="M81 49 Q79 9 101 25 T122 16" fill="none" stroke="#482010" strokeWidth="9" />
        <path
          d="M81 49 Q79 9 101 25 T122 16"
          fill="none"
          stroke="#ffd183"
          strokeDasharray="5 2"
          strokeWidth="6"
        />
        <path
          className="fuse"
          d="M122 0l3 11 12-6-8 10 11 5-13 1 3 12-9-10-11 8 5-12-13-4 14-2z"
          fill="#fffbc3"
          stroke="#ffa320"
          strokeWidth="2"
        />
        <g transform="rotate(19 66 89)">
          <rect
            x="48"
            y="29"
            rx="5"
            width="36"
            height="22"
            fill="url(#brass)"
            stroke="#641d12"
            strokeWidth="3"
          />
          <circle cx="66" cy="90" r="53" fill="url(#shell)" stroke="#ffc35c" strokeWidth="2.6" />
          <path d="M26 79 Q30 53 55 50 Q40 58 35 76 Z" fill="#fffbfd" opacity=".77" />
          <path
            d="M72 56 L43 94 H63 L53 124 L91 80 H70 L82 56Z"
            fill="url(#brass)"
            stroke="#fff09f"
            strokeWidth="2"
          />
        </g>
      </svg>
      <div className="burst-wave" />
      {Array.from({ length: count }, (_, i) => (
        <i
          key={i}
          style={
            {
              '--a': (360 * i) / count + (i % 3) * 4 + 'deg',
              '--d': 3.1 + (i % 5) * 0.45 + 'em',
            } as CSSProperties
          }
        />
      ))}
      <svg className="burst-fire" viewBox="0 0 320 230">
        <path
          fill="#a62412"
          stroke="#ffab25"
          strokeWidth="4"
          strokeLinejoin="round"
          d="M21 124l41-9L16 53l72 32L73 18l53 48 21-57 20 49 70-50-16 61 79-42-46 68 61-9-58 41 40 40-67-7 14 53-64-42-21 49-25-46-75 32 30-49-77 16 40-36z"
        />
        <path
          fill="#ff7916"
          d="M34 74l76 34-17-57 43 32 12-43 18 43 52-54-16 68 73-47-49 71 53 26-79-5 26 45-50-34-19 45-21-40-49 31 22-52-71 19 52-29z"
        />
        <path
          fill="#fff277"
          d="M66 96l61 22-12-40 27 20 10-35 15 37 34-39-16 54 50-15-35 27 31 12-58-3-14 37-17-35-38 19 10-23-44-1 35-12z"
        />
      </svg>
      <b data-text={name}>{name}</b>
    </div>
  );
}
