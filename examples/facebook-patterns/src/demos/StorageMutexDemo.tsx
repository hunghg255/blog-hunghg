import { useEffect, useMemo, useState } from 'react';
import { raceScenario, StorageMutex, withWebLock } from '../lib/storageMutex';
import { Log, Stat, useLog } from './shared';
import './StorageMutexDemo.css';

interface TabCfg {
  id: string;
  writeDelay: number;
  startAt: number;
}

const PRESETS: { label: string; tabs: TabCfg[] }[] = [
  {
    label: 'Cách nhau 5 ms',
    tabs: [
      { id: 'A', writeDelay: 0, startAt: 0 },
      { id: 'B', writeDelay: 0, startAt: 5 },
    ],
  },
  {
    label: 'Cùng lúc, ghi tức thì',
    tabs: [
      { id: 'A', writeDelay: 0, startAt: 0 },
      { id: 'B', writeDelay: 0, startAt: 0 },
    ],
  },
  {
    label: 'Cùng lúc, ghi lan chậm 3 ms',
    tabs: [
      { id: 'A', writeDelay: 3, startAt: 0 },
      { id: 'B', writeDelay: 3, startAt: 0 },
    ],
  },
  {
    label: 'Ba tab',
    tabs: [
      { id: 'A', writeDelay: 0, startAt: 0 },
      { id: 'B', writeDelay: 5, startAt: 0 },
      { id: 'C', writeDelay: 0, startAt: 2 },
    ],
  },
];

export default function StorageMutexDemo() {
  const [tab, setTab] = useState<'sim' | 'real'>('sim');
  return (
    <div className='page sm-demo'>
      <h1>Khoá giữa các tab bằng localStorage</h1>
      <p className='hint'>
        Tab muốn khoá ghi “pageID:hạn” vào localStorage, đợi một nhịp (setTimeout 0), rồi đọc lại. Thấy tên mình thì coi như giữ khoá. Cách này rẻ và chạy ở mọi trình duyệt, nhưng không chặt: nếu giá trị của tab kia tới chậm hơn lần đọc lại, cả hai cùng tưởng mình giữ khoá.
      </p>
      <div className='toolbar'>
        <button className={tab === 'sim' ? 'primary' : ''} onClick={() => setTab('sim')}>
          Mô phỏng cuộc đua
        </button>
        <button className={tab === 'real' ? 'primary' : ''} onClick={() => setTab('real')}>
          Thử với tab thật
        </button>
      </div>
      {tab === 'sim' ? <SimTab /> : <RealTab />}
    </div>
  );
}

function SimTab() {
  const [tabs, setTabs] = useState<TabCfg[]>(PRESETS[2].tabs);
  const result = useMemo(() => raceScenario(tabs), [tabs]);
  const update = (i: number, patch: Partial<TabCfg>) => setTabs((t) => t.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  return (
    <>
      <div className='toolbar'>
        {PRESETS.map((p) => (
          <button key={p.label} onClick={() => setTabs(p.tabs)}>
            {p.label}
          </button>
        ))}
      </div>
      <table className='sm-table'>
        <thead>
          <tr>
            <th>Tab</th>
            <th>Bắt đầu xin khoá (ms)</th>
            <th>Giá trị ghi lan sang tab khác sau (ms)</th>
          </tr>
        </thead>
        <tbody>
          {tabs.map((t, i) => (
            <tr key={t.id}>
              <td>{t.id}</td>
              <td>
                <input type='range' min={0} max={10} value={t.startAt} onChange={(e) => update(i, { startAt: +e.target.value })} /> {t.startAt}
              </td>
              <td>
                <input type='range' min={0} max={10} value={t.writeDelay} onChange={(e) => update(i, { writeDelay: +e.target.value })} /> {t.writeDelay}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className={`sm-verdict ${result.winners.length > 1 ? 'bad' : 'ok'}`}>
        {result.winners.length > 1 ? `${result.winners.join(' và ')} cùng tưởng mình giữ khoá` : result.winners.length === 1 ? `Chỉ ${result.winners[0]} giữ khoá` : 'Không ai giữ khoá'}
      </div>
      <p className='hint'>Đồng hồ là đồng hồ ảo (ms). Lần đọc lại xảy ra 1 ms sau khi ghi. Tab tự thấy ngay giá trị mình ghi; tab khác thấy sau độ trễ ở cột phải.</p>
      <div className='log'>
        {result.log.map((e, i) => (
          <div key={i} className={e.tone}>
            t={e.t} ms · tab {e.tab}: {e.text}
          </div>
        ))}
      </div>
    </>
  );
}

const pageId = Math.random().toString(36).slice(2, 7);

function RealTab() {
  const log = useLog(30);
  const mutex = useMemo(() => new StorageMutex('demo', { storage: window.localStorage, pageId }), []);
  const [owner, setOwner] = useState<string | null>(mutex.owner());
  const [hold, setHold] = useState(false);
  const hasLocks = typeof navigator !== 'undefined' && 'locks' in navigator;

  useEffect(() => {
    const id = setInterval(() => setOwner(mutex.owner()), 250);
    return () => clearInterval(id);
  }, [mutex]);

  // Giữ khoá: gia hạn mỗi 500 ms với hạn 1500 ms.
  useEffect(() => {
    if (!hold) return;
    const renew = () =>
      mutex.lock(
        () => {},
        () => {
          log.add('Mất khoá vào tay tab khác', 'err');
          setHold(false);
        },
        1500,
      );
    const id = setInterval(renew, 500);
    return () => clearInterval(id);
  }, [hold, mutex, log.add]);

  function acquire() {
    mutex.lock(
      () => {
        log.add('Được khoá, sẽ gia hạn mỗi 500 ms', 'ok');
        setHold(true);
      },
      () => log.add(`Bận: tab ${mutex.owner()} đang giữ`, 'warn'),
      1500,
    );
  }

  async function webLock() {
    log.add('Xin navigator.locks "demo-weblock"…', 'muted');
    await withWebLock('demo-weblock', async () => {
      log.add('Web Lock: đang giữ trong 3 giây', 'ok');
      await new Promise((r) => setTimeout(r, 3000));
      log.add('Web Lock: trả khoá', 'muted');
    });
  }

  return (
    <>
      <p className='hint'>Mở trang này ở hai tab, bấm “Xin khoá” ở cả hai. Tab này có pageID {pageId}.</p>
      <div className='toolbar'>
        <a href={location.href} target='_blank' rel='noopener'>
          Mở thêm một tab ↗
        </a>
        <button className='primary' onClick={acquire} disabled={hold}>
          Xin khoá
        </button>
        <button
          onClick={() => {
            setHold(false);
            mutex.unlock();
            log.add('Trả khoá', 'muted');
          }}
          disabled={!hold}
        >
          Trả khoá
        </button>
        <button onClick={webLock} disabled={!hasLocks}>
          Thử Web Locks API
        </button>
      </div>
      <div className='stats'>
        <Stat label='người giữ khoá' value={owner ?? 'không ai'} />
        <Stat label='tab này' value={owner === pageId ? 'đang giữ' : 'không giữ'} />
      </div>
      <Log lines={log.lines} />
    </>
  );
}
