import { useEffect, useRef, useState } from 'react';
import { attachDragGesture, createDragGesture, type GestureState } from '../lib/dragThreshold';
import { Log, Stat, useLog } from './shared';

const THRESHOLDS = [0, 6, 20];

export default function DragClickDemo() {
  const boxRef = useRef<HTMLDivElement>(null);
  const [threshold, setThreshold] = useState(6);
  const [locked, setLocked] = useState(false);
  const [legacy, setLegacy] = useState(false);
  const [pos, setPos] = useState({ x: 40, y: 30 });
  const [state, setState] = useState<GestureState>('idle');
  const [startCalls, setStartCalls] = useState(0);
  const [clicks, setClicks] = useState(0);
  const { lines, add, clear } = useLog(14);
  const posRef = useRef(pos);
  posRef.current = pos;

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    let from = posRef.current;
    let updates = 0;
    const g = createDragGesture({
      minDistance: threshold,
      legacy,
      onPress: (p) => {
        from = posRef.current;
        updates = 0;
        add(`nhấn nút ${p.button ?? 0}`, 'muted');
      },
      onStart: () => {
        setStartCalls(g.startCalls);
        if (locked) {
          add(`bắt đầu kéo? không (lần hỏi thứ ${g.startCalls})`, 'warn');
          return false;
        }
        add('bắt đầu kéo', 'ok');
      },
      onUpdate: (_p, d) => {
        updates++;
        setPos({ x: from.x + d.dx, y: from.y + d.dy });
      },
      onEnd: (_p, info) => {
        if (info.cancelled) setPos(from);
        add(info.cancelled ? `huỷ kéo, trả về chỗ cũ (${updates} lần cập nhật)` : `thả, ${updates} lần cập nhật`, info.cancelled ? 'warn' : 'ok');
      },
      onClick: () => {
        setClicks((c) => c + 1);
        add('click: mở sticker', locked ? 'err' : 'ok');
      },
    });
    const detach = attachDragGesture(el, g);
    const tick = window.setInterval(() => setState(g.state), 100);
    const noMenu = (e: Event) => e.preventDefault();
    el.addEventListener('contextmenu', noMenu);
    return () => {
      detach();
      window.clearInterval(tick);
      el.removeEventListener('contextmenu', noMenu);
    };
  }, [threshold, locked, legacy, add]);

  return (
    <div className='page'>
      <p className='hint'>
        Sticker bên dưới vừa bấm được (mở sticker) vừa kéo được. Nhấn rồi nhích chuột vài pixel: dưới ngưỡng vẫn là click,
        quá ngưỡng mới thành kéo. Đang kéo thì bấm Escape để huỷ. Thử cả chuột phải.
      </p>
      <div className='toolbar'>
        {THRESHOLDS.map((t) => (
          <button key={t} className={'btn' + (threshold === t ? ' active' : '')} onClick={() => setThreshold(t)}>
            Ngưỡng {t} px
          </button>
        ))}
        <button className={'btn' + (locked ? ' active' : '')} onClick={() => setLocked(!locked)}>
          {locked ? 'Đang khoá kéo' : 'Khoá kéo (từ chối bắt đầu)'}
        </button>
        <button className={'btn' + (legacy ? ' active' : '')} onClick={() => setLegacy(!legacy)}>
          {legacy ? 'Đang dùng lỗi gốc' : 'Bật lỗi gốc'}
        </button>
        <button className='btn' onClick={clear}>
          Xoá log
        </button>
      </div>
      <div className='card' style={{ position: 'relative', height: 200, overflow: 'hidden' }}>
        <div
          ref={boxRef}
          style={{
            position: 'absolute',
            left: pos.x,
            top: pos.y,
            width: 88,
            height: 88,
            borderRadius: 16,
            display: 'grid',
            placeItems: 'center',
            fontSize: 40,
            background: 'rgba(120,160,255,.18)',
            border: '1px solid rgba(120,160,255,.5)',
            cursor: 'grab',
            touchAction: 'none',
            userSelect: 'none',
          }}
        >
          🐱
        </div>
      </div>
      <div className='stats'>
        <Stat label='Trạng thái' value={state} />
        <Stat label='Lần hỏi bắt đầu' value={startCalls} />
        <Stat label='Click' value={clicks} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
