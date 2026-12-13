import { useEffect, useMemo, useRef, useState } from 'react';
import { createScenarioController, withScenarios, type ScenarioRecord, type ScenarioStatus } from '../lib/perfScenario';
import { Stat } from './shared';
import './PerfScenarioDemo.css';

type Act =
  | { type: 'TAB_CLICK'; tab: string }
  | { type: 'TABLE_RENDERED' }
  | { type: 'LOAD_ERROR' }
  | { type: 'EXPORT_CLICK' }
  | { type: 'EXPORT_READY' };

const TABS = ['Chiến dịch', 'Nhóm quảng cáo', 'Quảng cáo'];

const STATUS_LABEL: Record<ScenarioStatus, string> = {
  success: 'thành công',
  fail: 'lỗi',
  abandoned: 'bỏ dở',
  timeout: 'hết giờ',
};

export default function PerfScenarioDemo() {
  const [guard, setGuard] = useState(true);
  const [sampleRate, setSampleRate] = useState(1);
  const [latency, setLatency] = useState(900);
  const [failNext, setFailNext] = useState(false);
  const [tab, setTab] = useState(TABS[0]);
  const [loading, setLoading] = useState(false);
  const [records, setRecords] = useState<ScenarioRecord[]>([]);
  const [logged, setLogged] = useState(0);
  const [active, setActive] = useState<string[]>([]);
  const pendingLoad = useRef<number | null>(null);

  const ctl = useMemo(
    () =>
      createScenarioController({
        sameTickGuard: guard,
        configs: [
          { name: 'mở tab', timeoutMs: 2500, sampleRate, successTrigger: 'TABLE_RENDERED', abandonTrigger: 'TAB_CLICK', failTrigger: 'LOAD_ERROR' },
          { name: 'xuất báo cáo', timeoutMs: 4000, sampleRate, successTrigger: 'EXPORT_READY', abandonTrigger: 'TAB_CLICK' },
        ],
        onEnd: (r) => setRecords((rs) => [r, ...rs].slice(0, 12)),
        log: () => setLogged((n) => n + 1),
      }),
    [guard, sampleRate],
  );

  useEffect(() => {
    const id = setInterval(() => setActive(ctl.activeNames()), 200);
    return () => clearInterval(id);
  }, [ctl]);

  const dispatchRef = useRef<(a: Act) => void>(() => {});
  dispatchRef.current = withScenarios<Act>(ctl, (a) => {
    // "store" của ứng dụng: xử lý action, có thể mở kịch bản
    if (a.type === 'TAB_CLICK') {
      setTab(a.tab);
      setLoading(true);
      ctl.start('mở tab', a);
      if (pendingLoad.current) clearTimeout(pendingLoad.current);
      const fails = failNext;
      setFailNext(false);
      pendingLoad.current = window.setTimeout(() => {
        setLoading(false);
        dispatchRef.current(fails ? { type: 'LOAD_ERROR' } : { type: 'TABLE_RENDERED' });
      }, latency);
    }
    if (a.type === 'EXPORT_CLICK') {
      ctl.start('xuất báo cáo', a);
      window.setTimeout(() => dispatchRef.current({ type: 'EXPORT_READY' }), latency * 2.5);
    }
  });
  const dispatch = (a: Act) => dispatchRef.current(a);

  const counts = records.reduce<Record<string, number>>((m, r) => ((m[r.status] = (m[r.status] ?? 0) + 1), m), {});

  return (
    <div className='page psd-demo'>
      <p className='hint'>
        Bấm tab để mở bảng. Kịch bản "mở tab" kết thúc thành công khi bảng vẽ xong, bị tính bỏ dở khi bạn bấm tab khác trước đó,
        lỗi khi tải hỏng, hết giờ sau 2,5 giây. Không chỗ nào trong code tính năng gọi "kết thúc".
      </p>
      <div className='toolbar'>
        <label className='switch'>
          <input type='checkbox' checked={guard} onChange={(e) => setGuard(e.target.checked)} />
          Chặn "action mở cũng là action bỏ dở"
        </label>
        <label>
          Tải mất{' '}
          <select value={latency} onChange={(e) => setLatency(+e.target.value)}>
            <option value={400}>400 ms</option>
            <option value={900}>900 ms</option>
            <option value={3000}>3000 ms (sẽ hết giờ)</option>
          </select>
        </label>
        <label>
          Lấy mẫu{' '}
          <select value={sampleRate} onChange={(e) => setSampleRate(+e.target.value)}>
            <option value={1}>100%</option>
            <option value={0.5}>50%</option>
            <option value={0.1}>10%</option>
          </select>
        </label>
        <label className='switch'>
          <input type='checkbox' checked={failNext} onChange={(e) => setFailNext(e.target.checked)} />
          Lần tải tới bị lỗi
        </label>
      </div>
      <div className='psd-app'>
        <div className='psd-tabs' role='tablist'>
          {TABS.map((t) => (
            <button key={t} role='tab' aria-selected={t === tab} className={`btn ${t === tab ? 'primary' : ''}`} onClick={() => dispatch({ type: 'TAB_CLICK', tab: t })}>
              {t}
            </button>
          ))}
          <button className='btn' onClick={() => dispatch({ type: 'EXPORT_CLICK' })}>
            Xuất báo cáo
          </button>
        </div>
        <div className='psd-table'>{loading ? <span className='psd-skel' /> : <span>Bảng {tab}</span>}</div>
      </div>
      <div className='stats'>
        <Stat label='đang chạy' value={active.length ? active.join(', ') : 'không'} />
        <Stat label='được ghi log (lấy mẫu)' value={`${logged} / ${records.length}`} />
        <Stat label='thành công / bỏ dở / lỗi / hết giờ' value={`${counts.success ?? 0} / ${counts.abandoned ?? 0} / ${counts.fail ?? 0} / ${counts.timeout ?? 0}`} />
      </div>
      <table className='psd-records'>
        <thead>
          <tr>
            <th>Kịch bản</th>
            <th>Lần</th>
            <th>Kết quả</th>
            <th>Mở bởi → đóng bởi</th>
            <th>Thời gian</th>
            <th>Ghi log</th>
          </tr>
        </thead>
        <tbody>
          {records.map((r) => (
            <tr key={r.id} className={r.status}>
              <td>{r.name}</td>
              <td>{r.occurrence}</td>
              <td>{STATUS_LABEL[r.status]}</td>
              <td>
                <code>
                  {r.startAction} → {r.endAction}
                </code>
              </td>
              <td>{r.durationMs.toFixed(0)} ms</td>
              <td>{r.sampled ? 'có' : 'không'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
