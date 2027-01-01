import { useEffect, useRef, useState } from 'react';
import {
  checkSnapshot,
  sanitizeSnapshot,
  serializeSnapshot,
  shouldDelete,
  SNAPSHOT_FORMAT,
  type SnapshotEnv,
  type SnapshotRecord,
} from '../lib/tgBootSnapshot';
import { Log, Stat, useLog } from './shared';
import './TgBootSnapshotDemo.css';

const STORAGE_KEY = 'tg-boot-snapshot-demo';
const APP_BOOT_MS = 1400;
const CHATS = ['Mẹ', 'Nhóm React VN', 'Lan', 'Minh', 'Hội ăn trưa', 'Kênh tin tức'];

const readRecord = (): SnapshotRecord | undefined => {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') ?? undefined;
  } catch {
    return undefined;
  }
};

const REASONS: Record<string, string> = {
  ok: 'dùng được',
  none: 'chưa có bản chụp',
  format: 'sai định dạng',
  locked: 'app đang khoá bằng mật mã',
  version: 'app đã lên phiên bản khác',
  account: 'khác tài khoản',
  layout: 'khác cỡ cửa sổ',
  theme: 'khác giao diện sáng tối',
};

export default function TgBootSnapshotDemo() {
  const [env, setEnv] = useState({ version: 'v1', userId: '7', theme: 'dark', locked: false });
  const [phase, setPhase] = useState<'ready' | 'blank' | 'snapshot'>('ready');
  const [visibleAfter, setVisibleAfter] = useState<number>();
  const listRef = useRef<HTMLDivElement>(null);
  const snapshotRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef(0);
  const { lines, add } = useLog(8);
  useEffect(() => () => clearTimeout(timerRef.current), []);

  const fullEnv = (): SnapshotEnv => ({ ...env, width: innerWidth, height: innerHeight, dpr: devicePixelRatio });

  const capture = () => {
    if (!listRef.current || env.locked) {
      add('Không chụp: app đang khoá', 'warn');
      return;
    }
    const { locked: _locked, ...fit } = fullEnv();
    const record: SnapshotRecord = { ...fit, format: SNAPSHOT_FORMAT, html: serializeSnapshot(listRef.current) };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(record));
    add(`Đã chụp ${record.html.length} ký tự HTML`, 'ok');
  };

  const reload = () => {
    clearTimeout(timerRef.current);
    const startedAt = performance.now();
    const record = readRecord();
    const reason = checkSnapshot(record, fullEnv());
    if (shouldDelete(reason)) localStorage.removeItem(STORAGE_KEY);
    add(`Mở lại app: bản chụp ${REASONS[reason]}`, reason === 'ok' ? 'ok' : 'warn');

    if (reason === 'ok' && record) {
      snapshotRef.current?.replaceChildren(sanitizeSnapshot(record.html));
      setPhase('snapshot');
      setVisibleAfter(Math.round(performance.now() - startedAt));
    } else {
      setPhase('blank');
      setVisibleAfter(undefined);
    }
    timerRef.current = window.setTimeout(() => {
      setPhase('ready');
      setVisibleAfter((current) => current ?? Math.round(performance.now() - startedAt));
    }, APP_BOOT_MS);
  };

  return (
    <div className='page tgbs'>
      <h1>Hiện giao diện cũ trước khi app kịp chạy</h1>
      <p className='hint'>
        App giả mất {APP_BOOT_MS}ms để khởi động. Bấm "Mở lại" khi chưa có bản chụp, rồi "Chụp" và mở lại lần nữa. Sau đó đổi một
        điều kiện bên dưới và xem bản chụp bị từ chối vì sao.
      </p>
      <div className='toolbar'>
        <button onClick={capture} disabled={phase !== 'ready'}>
          Chụp
        </button>
        <button className='primary' onClick={reload}>
          Mở lại app
        </button>
        <label className='switch'>
          <input
            type='checkbox'
            checked={env.version === 'v2'}
            onChange={(e) => setEnv({ ...env, version: e.target.checked ? 'v2' : 'v1' })}
          />{' '}
          App lên v2
        </label>
        <label className='switch'>
          <input
            type='checkbox'
            checked={env.userId === '8'}
            onChange={(e) => setEnv({ ...env, userId: e.target.checked ? '8' : '7' })}
          />{' '}
          Tài khoản khác
        </label>
        <label className='switch'>
          <input type='checkbox' checked={env.locked} onChange={(e) => setEnv({ ...env, locked: e.target.checked })} /> Có mật mã
        </label>
      </div>
      <div className='stats'>
        <Stat label='thấy nội dung sau' value={visibleAfter === undefined ? '…' : `${visibleAfter}ms`} />
        <Stat label='đang hiện' value={{ ready: 'app thật', blank: 'màn trắng', snapshot: 'bản chụp' }[phase]} />
      </div>
      <div className='tgbs-window' data-phase={phase}>
        <div ref={snapshotRef} className='tgbs-snapshot' aria-hidden='true' inert hidden={phase !== 'snapshot'} />
        <div ref={listRef} hidden={phase !== 'ready'}>
          {CHATS.map((name, i) => (
            <div key={name} className='tgbs-row'>
              <span className='tgbs-avatar' style={{ backgroundColor: ['#e17076', '#7bc862', '#65aadd', '#a695e7'][i % 4] }} />
              <div>
                <b>{name}</b>
                <small>Tin nhắn gần nhất</small>
              </div>
            </div>
          ))}
        </div>
      </div>
      <Log lines={lines} />
    </div>
  );
}
