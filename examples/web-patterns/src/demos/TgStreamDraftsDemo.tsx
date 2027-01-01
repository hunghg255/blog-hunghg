import { useEffect, useRef, useState } from 'react';
import { StreamDrafts } from '../lib/tgStreamDrafts';
import { Log, Stat, useLog } from './shared';
import './TgStreamDraftsDemo.css';

interface Bubble {
  key: string;
  text: string;
  live: boolean;
}

const ANSWER =
  'Phở ngon nằm ở nước dùng. Xương ống chần qua nước sôi, rửa sạch, rồi hầm lửa nhỏ ít nhất sáu tiếng cùng gừng nướng, hành nướng, quế và hồi.';
const TICK = 90;

export default function TgStreamDraftsDemo() {
  const [adopt, setAdopt] = useState(true);
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const [streaming, setStreaming] = useState<string>();
  const [mounts, setMounts] = useState(0);
  const draftsRef = useRef(new StreamDrafts());
  const timerRef = useRef(0);
  const idRef = useRef(1);
  const seenRef = useRef(new Set<string>());
  const { lines, add } = useLog(8);
  useEffect(() => () => clearInterval(timerRef.current), []);

  // mỗi khoá mới là một lần component bong bóng bị gắn mới
  useEffect(() => {
    const fresh = bubbles.filter((bubble) => !seenRef.current.has(bubble.key));
    if (!fresh.length) return;
    fresh.forEach((bubble) => seenRef.current.add(bubble.key));
    setMounts((current) => current + fresh.length);
  }, [bubbles]);

  const put = (bubble: Bubble) =>
    setBubbles((current) =>
      current.some((item) => item.key === bubble.key)
        ? current.map((item) => (item.key === bubble.key ? bubble : item))
        : [...current, bubble].slice(-4),
    );

  const ask = () => {
    clearInterval(timerRef.current);
    const streamId = `s${idRef.current++}`;
    setStreaming(streamId);
    let length = 0;
    timerRef.current = window.setInterval(() => {
      length = Math.min(ANSWER.length, length + 4 + Math.floor(Math.random() * 8));
      const draft = draftsRef.current.update('bot', streamId, ANSWER.slice(0, length), Date.now());
      if (!draft) return; // đã dừng
      put({ key: draft.key, text: draft.text, live: true });
      if (length < ANSWER.length) return;
      clearInterval(timerRef.current);
      timerRef.current = window.setTimeout(() => finish(draft.key), 300);
    }, TICK);
  };

  /** Tin thật tới từ server, với id riêng và không nhắc gì tới luồng. */
  const finish = (draftKey: string) => {
    const message = { id: 1000 + idRef.current, chatId: 'bot', text: `${ANSWER} Chúc bạn nấu ngon!` };
    setStreaming(undefined);
    if (adopt) {
      const draft = draftsRef.current.adopt(message, Date.now());
      put({ key: draft?.key ?? `m${message.id}`, text: message.text, live: false });
      add(draft ? 'Tin thật nhận lại đúng bong bóng đang viết' : 'Không khớp bản nháp nào, thêm bong bóng mới', draft ? 'ok' : 'warn');
    } else {
      draftsRef.current.adopt(message, Date.now());
      setBubbles((current) => [
        ...current.filter((bubble) => bubble.key !== draftKey),
        { key: `m${message.id}`, text: message.text, live: false },
      ]);
      add('Xoá bong bóng nháp rồi thêm tin thật: animation hiện ra chạy lại từ đầu', 'warn');
    }
  };

  const stop = () => {
    if (!streaming) return;
    const draft = draftsRef.current.stop(streaming, Date.now());
    clearInterval(timerRef.current);
    setStreaming(undefined);
    if (draft) put({ key: draft.key, text: `${draft.text} (đã dừng)`, live: false });
    // một cập nhật đã rời server trước khi bấm Dừng
    setTimeout(() => {
      const late = draftsRef.current.update('bot', streaming, ANSWER, Date.now());
      add(late ? 'Cập nhật muộn làm bong bóng sống lại' : 'Cập nhật tới muộn bị bỏ qua', late ? 'err' : 'ok');
    }, 250);
  };

  return (
    <div className='page tgsv'>
      <h1>AI đang viết, rồi tin thật tới</h1>
      <p className='hint'>
        Hỏi bot và nhìn khoảnh khắc câu trả lời xong. Bỏ chọn "nhận lại" rồi hỏi lại: bong bóng biến mất và hiện ra lần nữa.
      </p>
      <div className='toolbar'>
        <button className='primary' onClick={ask} disabled={!!streaming}>
          Hỏi cách nấu phở
        </button>
        <button onClick={stop} disabled={!streaming}>
          Dừng
        </button>
        <label className='switch'>
          <input type='checkbox' checked={adopt} onChange={(e) => setAdopt(e.target.checked)} /> Nhận lại bong bóng nháp
        </label>
      </div>
      <div className='stats'>
        <Stat label='lần bong bóng bị gắn mới' value={mounts} />
      </div>
      <div className='tgsv-chat' aria-live='polite'>
        {bubbles.map((bubble) => (
          <div key={bubble.key} className={`tgsv-bubble${bubble.live ? ' live' : ''}`}>
            {bubble.text}
          </div>
        ))}
      </div>
      <Log lines={lines} />
    </div>
  );
}
