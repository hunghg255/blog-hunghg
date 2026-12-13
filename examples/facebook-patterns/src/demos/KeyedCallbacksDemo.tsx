import { useMemo, useReducer, useRef, useState } from 'react';
import { createBatchLoader } from '../lib/keyedCallbacks';
import { Log, Stat, useLog } from './shared';

interface Profile {
  name: string;
}

const DB: Record<string, Profile> = {
  '1': { name: 'Lan' },
  '2': { name: 'Minh' },
  '3': { name: 'Hà' },
  '4': { name: 'Tú' },
  '5': { name: 'Quân' },
  '6': { name: 'Vy' },
};

const THREADS: { title: string; ids: string[] }[] = [
  { title: 'Nhóm đi Đà Lạt', ids: ['1', '2', '3'] },
  { title: 'Chat với Minh', ids: ['2'] },
  { title: 'Nhóm lớp', ids: ['2', '4', '5'] },
  { title: 'Có người đã xoá tài khoản', ids: ['6', '99'] },
];

export default function KeyedCallbacksDemo() {
  const [fail, setFail] = useState(false);
  const failRef = useRef(fail);
  failRef.current = fail;
  const [opened, setOpened] = useState<{ title: string; text: string; tone: 'ok' | 'err' | 'warn' }[]>([]);
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const { lines, add } = useLog(40);
  const [seed, setSeed] = useState(0);

  const loader = useMemo(() => {
    void seed;
    return createBatchLoader<Profile | null>((keys) => {
      add(`Gửi 1 yêu cầu cho ${keys.length} id: ${keys.join(', ')}`, 'muted');
      bump();
      return new Promise((resolve, reject) =>
        setTimeout(() => {
          if (failRef.current) {
            add('Yêu cầu lỗi', 'err');
            reject(new Error('mạng lỗi'));
          } else {
            const out: Record<string, Profile> = {};
            for (const k of keys) if (DB[k]) out[k] = DB[k];
            add(`Nhận ${Object.keys(out).length}/${keys.length} hồ sơ`, 'ok');
            resolve(out);
          }
          bump();
        }, 700),
      );
    });
  }, [add, seed]);

  const open = (t: (typeof THREADS)[number]) => {
    const id = loader.get(
      t.ids,
      (vals) => {
        const names = t.ids.map((k) => vals[k]?.name ?? '(không có)');
        setOpened((o) => [{ title: t.title, text: names.join(', '), tone: names.includes('(không có)') ? ('warn' as const) : ('ok' as const) }, ...o].slice(0, 8));
        bump();
      },
      (err) => {
        setOpened((o) => [{ title: t.title, text: 'lỗi: ' + String((err as Error).message ?? err), tone: 'err' as const }, ...o].slice(0, 8));
        bump();
      },
    );
    add(id === 0 ? `"${t.title}": đủ dữ liệu trong kho, chạy ngay (id 0)` : `"${t.title}": chờ ${loader.store.missingFor(id).join(', ')} (id ${id})`, id === 0 ? 'ok' : undefined);
    bump();
  };

  return (
    <div className='page'>
      <p className='hint'>
        Bấm vài luồng chat thật nhanh. Mỗi luồng đăng ký "chạy khi có đủ hồ sơ của các id này". Id còn thiếu của mọi luồng trong cùng một lượt được gom vào một yêu cầu, id đã có trong kho thì
        chạy ngay.
      </p>
      <div className='toolbar'>
        {THREADS.map((t) => (
          <button key={t.title} className='btn' onClick={() => open(t)}>
            {t.title} ({t.ids.join(',')})
          </button>
        ))}
      </div>
      <div className='toolbar'>
        <button
          className='btn'
          onClick={() => {
            loader.set({ '5': { name: 'Quân (máy chủ đẩy xuống)' } });
            add('Máy chủ đẩy sẵn hồ sơ id 5', 'ok');
            bump();
          }}
        >
          Máy chủ đẩy sẵn id 5
        </button>
        <label className='switch'>
          <input type='checkbox' checked={fail} onChange={(e) => setFail(e.target.checked)} /> Yêu cầu tới bị lỗi
        </label>
        <button
          className='btn'
          onClick={() => {
            setSeed((s) => s + 1);
            setOpened([]);
            add('Xoá kho', 'muted');
          }}
        >
          Xoá kho
        </button>
      </div>
      <div className='stats'>
        <Stat label='Số yêu cầu đã gửi' value={loader.requests.length} />
        <Stat label='Hồ sơ trong kho' value={loader.store.keys().length} />
        <Stat label='Đăng ký đang chờ' value={loader.store.pendingCount()} />
      </div>
      <div className='grid'>
        {opened.map((o, i) => (
          <div key={i} className='card'>
            <b>{o.title}</b>
            <div className={o.tone}>{o.text}</div>
          </div>
        ))}
      </div>
      <Log lines={lines} />
    </div>
  );
}
