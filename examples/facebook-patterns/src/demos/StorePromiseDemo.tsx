import { useRef, useState } from 'react';
import { createLoadableStore, whenLoaded } from '../lib/storePromise';
import { Log, Stat, useLog } from './shared';

type Profile = { name: string; verified: boolean };

export default function StorePromiseDemo() {
  const { lines, add, clear } = useLog(40);
  const [legacy, setLegacy] = useState(false);
  const [checkFirst, setCheckFirst] = useState(false);
  const [, force] = useState(0);
  const store = useRef(createLoadableStore<Profile>());
  const waiting = useRef(0);
  const cached = useRef(false);
  const keySeq = useRef(0);

  const rerender = () => force((n) => n + 1);

  const wait = (label: string, read: () => ReturnType<typeof store.current.get>, until?: (p: Profile) => boolean) => {
    waiting.current++;
    rerender();
    add(`Bắt đầu chờ: ${label}`, 'muted');
    whenLoaded(store.current, read, { legacy, checkFirst, until, timeoutMs: legacy ? undefined : 3000 }).then(
      (p) => add(`${label}: xong, ${p.name}${p.verified ? ' (đã xác minh)' : ''}`, 'ok'),
      (e: Error) => add(`${label}: ${e.name === 'EmptyError' ? 'xong mà rỗng' : e.message}`, 'err'),
    ).finally(() => {
      waiting.current--;
      rerender();
    });
  };

  const newKey = () => `user:${++keySeq.current}`;

  return (
    <div className='page'>
      <p className='hint'>
        Một store hồ sơ người dùng, mỗi khoá ở trạng thái đang tải, xong hoặc lỗi. Code cần dùng hồ sơ trong một hàm async nên đổi "đọc store" thành Promise.
      </p>
      <div className='toolbar'>
        <button
          className='btn'
          onClick={() => {
            const key = newKey();
            wait(`hồ sơ ${key}`, () => store.current.get(key));
            setTimeout(() => store.current.set(key, { status: 'done', value: { name: 'Lan', verified: false } }), 600);
          }}
        >
          Chờ hồ sơ (tải 600 ms)
        </button>
        <button
          className='btn'
          onClick={() => {
            const key = newKey();
            cached.current = false;
            // Hàm đọc trả trạng thái hiện tại rồi mới nhờ tải; dữ liệu có sẵn trong cache nên store báo ngay, đồng bộ.
            wait(`hồ sơ ${key} từ cache`, () => {
              const st = store.current.get(key);
              if (!cached.current) {
                cached.current = true;
                store.current.set(key, { status: 'done', value: { name: 'Minh', verified: true } });
              }
              return st;
            });
          }}
        >
          Chờ hồ sơ có sẵn trong cache
        </button>
        <button
          className='btn'
          onClick={() => {
            const key = newKey();
            wait(`hồ sơ ${key} tới khi xác minh`, () => store.current.get(key), (p) => p.verified);
            setTimeout(() => store.current.set(key, { status: 'done', value: { name: 'Tú', verified: false } }), 400);
            setTimeout(() => store.current.set(key, { status: 'done', value: { name: 'Tú', verified: true } }), 1200);
          }}
        >
          Chờ tới khi đã xác minh
        </button>
        <button
          className='btn'
          onClick={() => {
            const key = newKey();
            wait(`hồ sơ ${key} bị xoá`, () => store.current.get(key));
            setTimeout(() => store.current.set(key, { status: 'done' }), 500);
          }}
        >
          Chờ hồ sơ đã bị xoá (xong, rỗng)
        </button>
        <button
          className='btn'
          onClick={() => {
            const key = newKey();
            wait(`hồ sơ ${key} lỗi`, () => store.current.get(key));
            setTimeout(() => store.current.set(key, { status: 'error', error: new Error('mạng lỗi') }), 500);
          }}
        >
          Chờ hồ sơ tải lỗi
        </button>
      </div>
      <div className='toolbar'>
        <button className={'btn' + (checkFirst ? ' active' : '')} onClick={() => setCheckFirst(!checkFirst)}>
          {checkFirst ? 'Đang kiểm tra trước, đăng ký sau' : 'Kiểm tra trước, đăng ký sau'}
        </button>
        <button className={'btn' + (legacy ? ' active' : '')} onClick={() => setLegacy(!legacy)}>
          {legacy ? 'Đang dùng lỗi gốc' : 'Bật lỗi gốc'}
        </button>
        <button className='btn' onClick={clear}>
          Xoá log
        </button>
      </div>
      <div className='stats'>
        <Stat label='Promise đang chờ' value={waiting.current} />
        <Stat label='Listener còn trên store' value={store.current.listenerCount()} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
