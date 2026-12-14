import { useRef, useState } from 'react';
import { LRUKeyedCache } from '../lib/lruGeneration';
import { Log, Stat, useLog } from './shared';

type Query = { user: string; size: number };
const USERS = ['an', 'binh', 'chi', 'dung', 'em', 'giang'];
const make = () => new LRUKeyedCache<Query, string>((q) => `${q.user}:${q.size}`, 4);

export default function LruGenerationDemo() {
  const { lines, add, clear } = useLog(30);
  const cache = useRef(make());
  const [, force] = useState(0);
  const c = cache.current;
  const ask = (user: string) => {
    const q = { user, size: 64 };
    const hit = c.get(q);
    if (hit) add(`trúng ${user}:64`, 'ok');
    else {
      c.set(q, `ảnh ${user}`);
      add(`trượt ${user}:64, tải và lưu`, 'warn');
    }
    force((n) => n + 1);
  };
  return (
    <div className='page'>
      <p className='hint'>
        Cache ảnh đại diện giữ 4 mục, khoá là "người dùng:cỡ". Xoá mềm chỉ tăng số thế hệ: các mục cũ vẫn nằm trong danh sách (mờ đi) tới khi
        bị chạm vào hoặc trôi xuống cuối.
      </p>
      <div className='toolbar'>
        {USERS.map((u) => (
          <button key={u} className='btn' onClick={() => ask(u)}>
            {u}
          </button>
        ))}
      </div>
      <div className='toolbar'>
        <button className='btn' onClick={() => (c.clear(), add(`xoá mềm, thế hệ ${c.generation}`, 'muted'), force((n) => n + 1))}>Xoá mềm</button>
        <button className='btn' onClick={() => (c.clear({ hard: true }), add('xoá hẳn: thả cả Map', 'muted'), force((n) => n + 1))}>
          Xoá hẳn
        </button>
        <button className='btn' onClick={() => ((cache.current = make()), clear(), force((n) => n + 1))}>Làm lại</button>
      </div>
      <div className='stats'>
        <Stat label='Thế hệ' value={c.generation} />
        <Stat label='Trong Map' value={c.size} />
        <Stat label='Còn sống' value={c.liveSize} />
        <Stat label='Đã đẩy ra' value={c.evicted} />
      </div>
      <div className='card'>
        head →{' '}
        {c.entries().map((e) => (
          <span key={String(e.key)} style={{ opacity: e.stale ? 0.4 : 1, textDecoration: e.stale ? 'line-through' : 'none' }}>
            {String(e.key)} →{' '}
          </span>
        ))}
        tail
      </div>
      <Log lines={lines} />
    </div>
  );
}
