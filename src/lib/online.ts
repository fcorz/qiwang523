import { useEffect, useRef, useState } from 'react';
import type { ClientMessage, RoomView, ServerMessage, GiftEvent } from '../protocol';

export type RoomRequest = { code: string; create?: boolean };

export function roomUrl(code: string) {
  const url = new URL(location.pathname, location.origin);
  if (code) url.searchParams.set('room', code);
  return url.href;
}

export function useRoom(
  { code, create = false }: RoomRequest,
  name: string,
  exit: (s: string) => void,
) {
  const [room, setRoom] = useState<RoomView>();
  const [gift, setGift] = useState<GiftEvent>();
  const [connected, setConnected] = useState(false);
  const [notice, setNotice] = useState('');
  const socket = useRef<WebSocket | null>(null);
  const onExit = useRef(exit);
  onExit.current = exit;
  function send(msg: ClientMessage) {
    if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify(msg));
  }
  useEffect(() => {
    const key = 'qw.room';
    const token =
      localStorage.getItem('qw.token') ||
      Array.from(crypto.getRandomValues(new Uint8Array(24)), (n) =>
        n.toString(16).padStart(2, '0'),
      ).join('');
    localStorage.setItem('qw.token', token);
    let stopped = false,
      retry: number,
      current = code,
      restore = !create && !!code && localStorage.getItem(key) === code;
    function connect() {
      const ws = new WebSocket(
        (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws',
      );
      socket.current = ws;
      ws.onopen = () => {
        if (socket.current === ws)
          send({ t: 'join', code: current, name, token, restore, create: create && !restore });
      };
      ws.onmessage = (e) => {
        if (stopped || socket.current !== ws) return;
        const msg = JSON.parse(e.data) as ServerMessage;
        if (msg.t === 'gift') {
          setGift(msg);
        } else if (msg.t === 'closed') {
          stopped = true;
          if (msg.message !== '已在其他页面回座' && localStorage.getItem(key) === current)
            localStorage.removeItem(key);
          onExit.current(msg.message);
        } else if (msg.t === 'room') {
          current = msg.room.code;
          const url = roomUrl(current);
          if (location.href !== url) history.replaceState(null, '', url);
          restore = true;
          localStorage.setItem(key, current);
          setRoom(msg.room);
          setConnected(true);
        } else setNotice(msg.message);
      };
      ws.onclose = () => {
        if (stopped || socket.current !== ws) return;
        setConnected(false);
        retry = window.setTimeout(connect, 1600);
      };
    }
    function resume() {
      if (document.hidden || stopped) return;
      if (socket.current?.readyState === WebSocket.OPEN) send({ t: 'sync' });
      else if (socket.current?.readyState === WebSocket.CLOSED) {
        clearTimeout(retry);
        connect();
      }
    }
    connect();
    window.addEventListener('online', resume);
    document.addEventListener('visibilitychange', resume);
    return () => {
      stopped = true;
      clearTimeout(retry);
      socket.current?.close();
      window.removeEventListener('online', resume);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [code, create, name]);
  return { room, connected, send, notice, gift };
}
