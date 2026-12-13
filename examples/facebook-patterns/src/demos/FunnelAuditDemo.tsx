import { useRef, useState } from 'react';
import { countGaps, createFunnelAudit, type LossReport } from '../lib/funnelAudit';
import { Log, Stat, useLog } from './shared';
import './FunnelAuditDemo.css';

function memStore() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
}

type TabName = 'A' | 'B';

export default function FunnelAuditDemo() {
  const { lines, add } = useLog(40);
  const store = useRef(memStore()).current;
  const clock = useRef(Date.UTC(2026, 11, 13, 8, 0, 0));
  const [, setGen] = useState(0);
  const [open, setOpen] = useState<Record<TabName, number>>({ A: 0, B: 0 });
  const [tabB, setTabB] = useState(false);
  const [netLoss, setNetLoss] = useState(10);
  const [report, setReport] = useState<{ by: TabName; r: LossReport; truth: number } | null>(null);
  const [received, setReceived] = useState<Array<[number, number]>>([]);
  const [sent, setSent] = useState(0);
  const lostInWindow = useRef(0);

  const make = () => createFunnelAudit({ storage: store, watched: ['đăng bài'], windowSec: 1800, nowMs: () => clock.current });
  const auditRef = useRef<Record<TabName, ReturnType<typeof createFunnelAudit>> | null>(null);
  auditRef.current ??= { A: make(), B: make() };
  const audits = auditRef.current;

  const sendEvent = (tab: TabName) => {
    const seq = audits[tab].nextSequence();
    setSent((n) => n + 1);
    if (!seq) return;
    if (Math.random() * 100 >= netLoss) setReceived((r) => [...r, seq]);
  };

  const startMany = (tab: TabName, n: number) => {
    for (let i = 0; i < n; i++) {
      audits[tab].start('đăng bài');
      sendEvent(tab);
    }
    setOpen((o) => ({ ...o, [tab]: o[tab] + n }));
    add(`Tab ${tab}: bắt đầu ${n} lượt đăng bài`, 'muted');
  };

  const finishSome = (tab: TabName) => {
    const n = open[tab];
    let ended = 0,
      canceled = 0;
    for (let i = 0; i < n; i++) {
      if (Math.random() < 0.85) {
        audits[tab].end('đăng bài');
        ended++;
      } else {
        audits[tab].cancel('đăng bài');
        canceled++;
      }
      sendEvent(tab);
    }
    setOpen((o) => ({ ...o, [tab]: 0 }));
    add(`Tab ${tab}: ${ended} lượt hoàn tất, ${canceled} lượt huỷ`, 'ok');
  };

  const reloadTab = (tab: TabName) => {
    lostInWindow.current += open[tab];
    add(`Tab ${tab} tải lại khi còn ${open[tab]} lượt dở: các lượt đó không bao giờ có sự kiện kết thúc`, 'warn');
    setOpen((o) => ({ ...o, [tab]: 0 }));
    // bộ nhớ của tab mất (số đang dở về 0), storage còn nguyên
    audits[tab] = make();
    setGen((g) => g + 1);
  };

  const flush = (tab: TabName) => {
    clock.current += 30 * 60 * 1000;
    const r = audits[tab].maybeFlush();
    if (!r) return add('Chưa hết cửa sổ', 'muted');
    setReport({ by: tab, r, truth: lostInWindow.current });
    lostInWindow.current = 0;
    const o = r.overall;
    add(
      `Tab ${tab} gửi báo cáo: còn dở trước ${o.prev} + bắt đầu ${o.start} − hoàn tất ${o.end} − huỷ ${o.cancel} − đang dở ${o.ongoing} = mất ${o.loss}`,
      o.loss === 0 ? 'ok' : 'warn',
    );
  };

  const gaps = countGaps(received);
  const gapRows = Object.entries(gaps);

  const TabBox = ({ tab }: { tab: TabName }) => (
    <div className='fad-tab'>
      <div className='fad-tabbar'>
        Tab {tab} <span className='muted'>đang dở trong bộ nhớ: {audits[tab].ongoing()}</span>
      </div>
      <div className='toolbar'>
        <button className='btn' onClick={() => startMany(tab, 10)}>
          Bắt đầu 10 lượt
        </button>
        <button className='btn' onClick={() => finishSome(tab)} disabled={open[tab] === 0}>
          Kết thúc các lượt dở ({open[tab]})
        </button>
        <button className='btn' onClick={() => reloadTab(tab)}>
          Tải lại tab
        </button>
        <button className='btn primary' onClick={() => flush(tab)}>
          Qua 30 phút, gửi báo cáo
        </button>
      </div>
    </div>
  );

  const o = report?.r.overall;
  return (
    <div className='page fad-demo'>
      <p className='hint'>
        Mỗi "lượt đăng bài" có sự kiện bắt đầu và kết thúc (hoặc huỷ). Bộ đếm nằm trong localStorage chung, số lượt đang dở nằm
        trong bộ nhớ từng tab. Tải lại tab khi còn lượt dở rồi gửi báo cáo để thấy phần mất.
      </p>
      <div className='toolbar'>
        <label className='switch'>
          <input type='checkbox' checked={tabB} onChange={(e) => setTabB(e.target.checked)} />
          Mở thêm tab B (cùng localStorage)
        </label>
        <label>
          Mạng làm rơi{' '}
          <select value={netLoss} onChange={(e) => setNetLoss(+e.target.value)}>
            {[0, 10, 30].map((n) => (
              <option key={n} value={n}>
                {n}% sự kiện
              </option>
            ))}
          </select>
        </label>
      </div>
      <TabBox tab='A' />
      {tabB && <TabBox tab='B' />}
      {o && report && (
        <table className='fad-report'>
          <caption>Báo cáo gần nhất (tab {report.by} gửi)</caption>
          <tbody>
            <tr>
              <th>Còn dở từ cửa sổ trước</th>
              <td>{o.prev}</td>
            </tr>
            <tr>
              <th>Bắt đầu / hoàn tất / huỷ</th>
              <td>
                {o.start} / {o.end} / {o.cancel}
              </td>
            </tr>
            <tr>
              <th>Đang dở (tab gửi báo cáo thấy)</th>
              <td>{o.ongoing}</td>
            </tr>
            <tr>
              <th>Mất theo công thức</th>
              <td className={o.loss === report.truth ? 'ok' : 'warn'}>{o.loss}</td>
            </tr>
            <tr>
              <th>Mất thật (lượt dở khi tab tải lại)</th>
              <td>{report.truth}</td>
            </tr>
          </tbody>
        </table>
      )}
      <div className='stats'>
        <Stat label='sự kiện gửi đi' value={sent} />
        <Stat label='máy chủ nhận' value={received.length} />
        <Stat
          label='máy chủ thấy thiếu (theo số thứ tự)'
          value={gapRows.reduce((s, [, g]) => s + g.missing, 0)}
        />
      </div>
      <p className='hint'>
        Số thứ tự [phiên, bộ đếm] cũng nằm trong localStorage chung, nên hai tab dùng chung một phiên.
        {gapRows.length > 0 && ` Phiên ${gapRows.map(([s]) => s).join(', ')}.`}
      </p>
      <Log lines={lines} />
    </div>
  );
}
