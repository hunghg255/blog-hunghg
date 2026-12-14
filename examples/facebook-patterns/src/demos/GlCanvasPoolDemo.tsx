import { useRef, useState } from 'react';
import { GlCanvasPool } from '../lib/glCanvasPool';
import { Log, Stat, useLog } from './shared';

const IDS = ['1', '2', '3', '4', '5', '6'];

export default function GlCanvasPoolDemo() {
  const { lines, add, clear } = useLog(30);
  const [limit, setLimit] = useState(2);
  const [order, setOrder] = useState<'fifo' | 'lru'>('fifo');
  const [, force] = useState(0);
  const slots = useRef(new Map<string, HTMLDivElement>());
  const poolRef = useRef<GlCanvasPool<HTMLCanvasElement> | null>(null);
  const lost = useRef(new Set<string>());

  const pool = () => {
    if (!poolRef.current) {
      let n = 0;
      poolRef.current = new GlCanvasPool<HTMLCanvasElement>({
        create: (a) => {
          const c = document.createElement('canvas');
          c.width = a.width;
          c.height = a.height;
          c.dataset.n = String(++n);
          return c;
        },
        apply: (c, a) => {
          c.width = a.width;
          c.height = a.height;
        },
        detach: (c) => c.remove(),
        defaultLimit: limit,
        order,
      });
    }
    return poolRef.current;
  };

  const view = (id: string) => {
    const p = pool();
    const before = p.created;
    const c = p.get(id, {
      attrs: { width: 160, height: 90 },
      beforeLost: () => {
        lost.current.add(id);
        add(`Ảnh ${id} mất canvas, dừng vẽ`, 'warn');
      },
    });
    lost.current.delete(id);
    slots.current.get(id)?.appendChild(c);
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = `hsl(${Number(id) * 55} 60% 45%)`;
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.fillStyle = '#fff';
      ctx.font = '14px system-ui';
      ctx.fillText(`Ảnh ${id} · canvas #${c.dataset.n}`, 10, 50);
    }
    add(`Ảnh ${id}: ${p.created > before ? 'tạo canvas mới' : 'dùng canvas có sẵn'} #${c.dataset.n}`, 'ok');
    force((x) => x + 1);
  };

  const reset = (nextLimit = limit, nextOrder = order) => {
    for (const id of IDS) poolRef.current?.release(id);
    poolRef.current = null;
    lost.current.clear();
    setLimit(nextLimit);
    setOrder(nextOrder);
    clear();
    force((x) => x + 1);
  };

  const p = poolRef.current;
  const holders = p?.holders() ?? [];
  return (
    <div className='page'>
      <p className='hint'>Mỗi ảnh 360 cần một canvas WebGL. Pool chỉ cho giữ tối đa N canvas; khi đầy, ảnh giữ lâu nhất mất canvas và canvas đó được giao cho ảnh mới.</p>
      <div className='toolbar'>
        <button className='btn' onClick={() => reset(Math.max(1, limit - 1))}>
          −
        </button>
        <span>Giới hạn: {limit}</span>
        <button className='btn' onClick={() => reset(limit + 1)}>
          +
        </button>
        <button className='btn' onClick={() => reset(limit, order === 'fifo' ? 'lru' : 'fifo')}>
          Kiểu lấy lại: {order === 'fifo' ? 'FIFO' : 'LRU'}
        </button>
        <button className='btn' onClick={() => reset()}>
          Trả hết
        </button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 8 }}>
        {IDS.map((id) => (
          <div key={id} className={'card' + (holders.includes(id) ? ' active' : '')}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <b>Ảnh 360 #{id}</b>
              <button className='btn' onClick={() => view(id)}>
                Xem
              </button>
            </div>
            <div
              ref={(el) => {
                if (el) slots.current.set(id, el);
              }}
              style={{ height: 90, background: 'var(--border)', borderRadius: 6, overflow: 'hidden' }}
            />
            <small className='muted'>{holders.includes(id) ? 'đang giữ canvas' : lost.current.has(id) ? 'đã mất canvas' : 'chưa xem'}</small>
          </div>
        ))}
      </div>
      <div className='stats'>
        <Stat label='Canvas đã tạo' value={p?.created ?? 0} />
        <Stat label='Lần dùng lại' value={p?.reused ?? 0} />
        <Stat label='Đang giữ (cũ nhất trước)' value={holders.join(', ') || '–'} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
