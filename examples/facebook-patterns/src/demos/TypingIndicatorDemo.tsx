import { useEffect, useMemo, useRef, useState } from 'react';
import { createTypingDetector, createTypingNotifier, createTypingRoster, typingLabel, type TypingState } from '../lib/typingIndicator';
import { Log, Stat, useLog } from './shared';
import './TypingIndicatorDemo.css';

const LABEL: Record<TypingState, string> = { inactive: 'không gõ', typing: 'đang gõ', quitting: 'đóng tab' };

export default function TypingIndicatorDemo() {
  const [idleSec, setIdleSec] = useState(7);
  const [delaySec, setDelaySec] = useState(1);
  const [text, setText] = useState('');
  const [local, setLocal] = useState<TypingState>('inactive');
  const [remote, setRemote] = useState<TypingState>('inactive');
  const [others, setOthers] = useState<string[]>([]);
  const [tick, setTick] = useState(0);
  const { lines, add, clear } = useLog(40);
  const addRef = useRef(add);
  addRef.current = add;

  // Phía nhận: "Bạn" là người dùng trong demo, cộng thêm vài người giả lập
  const roster = useMemo(() => createTypingRoster({ ttlMs: 15_000 }), []);

  const pair = useMemo(() => {
    const notifier = createTypingNotifier({
      delayMs: delaySec * 1000,
      send: (s, info) => {
        addRef.current(`→ server: typ=${s}${info.sync ? ' (gửi ngay, không chờ)' : ''}`, s === 'typing' ? 'ok' : 'warn');
        setRemote(s);
        roster.receive('Bạn', s);
      },
    });
    const lazy = createTypingDetector({
      idleMs: idleSec * 1000,
      onChange: (s) => {
        addRef.current(`detector: ${LABEL[s]}`, 'muted');
        setLocal(s);
        notifier.onChange(s);
      },
    });
    const reset = createTypingDetector({ idleMs: idleSec * 1000, strategy: 'reset' });
    return { notifier, lazy, reset };
  }, [idleSec, delaySec, roster]);

  useEffect(() => {
    setLocal('inactive');
    return () => {
      pair.lazy.destroy();
      pair.reset.destroy();
      pair.notifier.destroy();
    };
  }, [pair]);

  // làm mới số liệu và danh sách người đang nhập
  useEffect(() => {
    const id = setInterval(() => {
      setTick((t) => t + 1);
      setOthers(roster.active());
    }, 300);
    return () => clearInterval(id);
  }, [roster]);

  function onInput(v: string) {
    setText(v);
    pair.lazy.input(v);
    pair.reset.input(v);
  }
  function send() {
    if (!text.trim()) return;
    add(`gửi tin: "${text.slice(0, 30)}"`);
    setText('');
    pair.lazy.sent();
    pair.reset.sent();
  }
  function closeTab() {
    pair.lazy.unload();
    pair.reset.unload();
  }
  function fakeOther(name: string) {
    roster.receive(name, 'typing');
    setOthers(roster.active());
  }

  const a = pair.lazy.stats();
  const b = pair.reset.stats();
  void tick;

  return (
    <div className='page ti-demo'>
      <h1>“Đang nhập...” trong chat</h1>
      <p className='hint'>
        Gõ vào ô bên dưới. Detector đổi trạng thái, rồi notifier chờ {delaySec} giây mới báo server, và chỉ báo khi khác lần trước. Gõ một chữ rồi xoá ngay thì server không nghe gì.
      </p>
      <div className='toolbar'>
        <label>
          Im lặng bao lâu thì thôi{' '}
          <select value={idleSec} onChange={(e) => setIdleSec(+e.target.value)}>
            <option value={3}>3 giây</option>
            <option value={7}>7 giây (bản gốc)</option>
          </select>
        </label>
        <label>
          Chờ trước khi báo{' '}
          <select value={delaySec} onChange={(e) => setDelaySec(+e.target.value)}>
            <option value={0}>0 giây</option>
            <option value={1}>1 giây (bản gốc)</option>
          </select>
        </label>
        <button className='btn' onClick={closeTab}>
          Giả lập đóng tab
        </button>
        <button className='btn' onClick={() => fakeOther('Chi')}>
          Chi bắt đầu nhập
        </button>
        <button className='btn' onClick={() => fakeOther('An')}>
          An bắt đầu nhập
        </button>
        <button className='btn' onClick={clear}>
          Xoá log
        </button>
      </div>
      <div className='split'>
        <div>
          <div className='ti-chat'>
            <div className='ti-bubble ti-me'>Tối nay đi ăn không?</div>
            {others.length > 0 && (
              <div className='ti-typing' aria-live='polite'>
                <span className='ti-dots'>
                  <i />
                  <i />
                  <i />
                </span>
                {typingLabel(others)}
              </div>
            )}
          </div>
          <div className='ti-compose'>
            <textarea
              rows={2}
              value={text}
              placeholder='Gõ tin nhắn...'
              onChange={(e) => onInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  send();
                }
              }}
            />
            <button className='btn primary' onClick={send}>
              Gửi
            </button>
          </div>
          <div className='stats'>
            <Stat label='trạng thái trên máy' value={LABEL[local]} />
            <Stat label='server đang biết' value={LABEL[remote]} />
            <Stat label='lần gửi lên server' value={pair.notifier.sentCount()} />
          </div>
          <div className='stats'>
            <Stat label='phím (cả hai detector)' value={a.keystrokes} />
            <Stat label='bộ hẹn giờ: kiểu lười' value={a.timersArmed} />
            <Stat label='bộ hẹn giờ: đặt lại mỗi phím' value={b.timersArmed} />
          </div>
          <p className='hint'>Danh sách người đang nhập (phía nhận) tự xoá ai im lặng quá 15 giây, và luôn sắp theo tên để bong bóng không nhảy chỗ.</p>
        </div>
        <div className='sticky'>
          <Log lines={lines} />
        </div>
      </div>
    </div>
  );
}
