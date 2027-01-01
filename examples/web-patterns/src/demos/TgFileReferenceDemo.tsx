import { useMemo, useRef, useState } from 'react';
import { ExpiredError, FileReferences, type Source } from '../lib/tgFileReference';
import { Log, Stat, sleep, useLog } from './shared';
import './TgFileReferenceDemo.css';

const PLACES = ['tin nhắn trong nhóm', 'bộ sticker đã lưu', 'ảnh hồ sơ của Lan'];

export default function TgFileReferenceDemo() {
  const valid = useRef('ref-1');
  const serial = useRef(1);
  const [alive, setAlive] = useState<boolean[]>([true, true, true]);
  const aliveRef = useRef(alive);
  aliveRef.current = alive;
  const [stats, setStats] = useState({ downloads: 0, refetches: 0 });
  const [thumbs, setThumbs] = useState<('idle' | 'loading' | 'ok' | 'bad')[]>(Array(6).fill('idle'));
  const { lines, add } = useLog(12);

  const files = useMemo(() => {
    const manager = new FileReferences(undefined, 3000); // demo nghỉ 3 giây, TDLib nghỉ 60 giây
    PLACES.forEach((name, i) => {
      const source: Source = {
        name,
        async refetch() {
          setStats((s) => ({ ...s, refetches: s.refetches + 1 }));
          await sleep(300);
          if (!aliveRef.current[i]) {
            add(`hỏi ${name}: đã xoá, hỏi nơi khác`, 'warn');
            return undefined;
          }
          add(`hỏi ${name}: có, link mới là ${valid.current}`, 'ok');
          return valid.current;
        },
      };
      manager.seen('sticker', 'ref-1', source);
    });
    return manager;
  }, [add]);

  const download = async (url: string) => {
    setStats((s) => ({ ...s, downloads: s.downloads + 1 }));
    await sleep(150 + Math.random() * 150);
    if (url !== valid.current) throw new ExpiredError(`${url} hết hạn`);
    return true;
  };

  const loadAll = async () => {
    setThumbs(Array(6).fill('loading'));
    await Promise.all(
      Array.from({ length: 6 }, async (_, i) => {
        const ok = await files.use('sticker', download).catch((error: Error) => {
          if (i === 0) add(error.message, 'err');
          return false;
        });
        setThumbs((prev) => prev.map((old, n) => (n === i ? (ok ? 'ok' : 'bad') : old)));
      }),
    );
  };

  return (
    <div className='page'>
      <h1>Link hết hạn thì hỏi lại nơi đã thấy file</h1>
      <p className='hint'>Sáu ô cùng cần một sticker. Cho link hết hạn rồi tải, xem bao nhiêu lần phải hỏi server.</p>
      <div className='toolbar'>
        <button className='primary' onClick={() => void loadAll()}>
          Tải sáu ô
        </button>
        <button
          onClick={() => {
            valid.current = `ref-${++serial.current}`;
            add('server đổi khoá: mọi link cũ hết hạn', 'warn');
          }}
        >
          Cho link hết hạn
        </button>
      </div>
      <div className='tgfr2-thumbs'>
        {thumbs.map((state, i) => (
          <div key={i} className={state}>
            {state === 'ok' ? '🦊' : state === 'bad' ? '✕' : state === 'loading' ? <span className='spinner' /> : ''}
          </div>
        ))}
      </div>
      <p className='hint'>File này từng xuất hiện ở:</p>
      <div className='toolbar'>
        {PLACES.map((name, i) => (
          <label key={name} className='switch'>
            <input type='checkbox' checked={alive[i]} onChange={() => setAlive((prev) => prev.map((v, n) => (n === i ? !v : v)))} /> {name}
          </label>
        ))}
      </div>
      <div className='stats'>
        <Stat label='lượt tải' value={stats.downloads} />
        <Stat label='lượt hỏi lại link' value={stats.refetches} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
