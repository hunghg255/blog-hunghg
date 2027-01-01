import { useMemo, useState } from 'react';
import { AdaptiveBalancer, createFixedLimit, simulateDownload, type NetworkModel } from '../lib/tgAdaptiveDownload';
import { Stat } from './shared';
import './TgAdaptiveDownloadDemo.css';

const FAST: NetworkModel = { bandwidth: 4000, latencyMs: 200, perSession: 800 };
const SLOW: NetworkModel = { bandwidth: 60, latencyMs: 300, perSession: 800 };
const NETWORKS = {
  fast: { name: 'Nhanh (4 MB/s)', at: () => FAST },
  slow: { name: 'Chậm (60 KB/s)', at: () => SLOW },
  drop: { name: 'Đang nhanh thì yếu đi', at: (time: number) => (time < 15_000 ? FAST : SLOW) },
};
const STRATEGIES = {
  adaptive: { name: 'Tự dò', make: () => new AdaptiveBalancer() },
  small: { name: 'Cố định 4 phần', make: () => createFixedLimit(4) },
  large: { name: 'Cố định 32 phần', make: () => createFixedLimit(32) },
};
const DURATION = 60_000;
const COLORS = { adaptive: '#2aabee', small: '#f0b03a', large: '#ff6b81' };

export default function TgAdaptiveDownloadDemo() {
  const [network, setNetwork] = useState<keyof typeof NETWORKS>('fast');
  const runs = useMemo(
    () =>
      (Object.keys(STRATEGIES) as (keyof typeof STRATEGIES)[]).map((key) => ({
        key,
        ...simulateDownload(STRATEGIES[key].make(), NETWORKS[network].at, DURATION, { sampleMs: 1000 }),
      })),
    [network],
  );
  const adaptive = runs[0];

  return (
    <div className='page tgad'>
      <h1>Tự dò số kết nối khi tải nhiều phần</h1>
      <p className='hint'>
        Mô phỏng một phút tải trên cùng một mạng với ba cách. "Chờ mỗi phần" là thời gian từ lúc xin tới lúc có dữ liệu: file bạn
        vừa bấm phải chờ cỡ đó.
      </p>
      <div className='toolbar' role='radiogroup' aria-label='Mạng'>
        {(Object.keys(NETWORKS) as (keyof typeof NETWORKS)[]).map((key) => (
          <button key={key} className={key === network ? 'primary' : ''} aria-pressed={key === network} onClick={() => setNetwork(key)}>
            {NETWORKS[key].name}
          </button>
        ))}
      </div>
      <div className='tgad-runs'>
        {runs.map((run) => (
          <section key={run.key} className='card'>
            <h2 style={{ color: COLORS[run.key] }}>{STRATEGIES[run.key].name}</h2>
            <div className='stats'>
              <Stat label='tải được' value={`${(run.received / 1024 / 1024).toFixed(1)} MB`} />
              <Stat label='chờ mỗi phần' value={`${(run.averageWaitMs / 1000).toFixed(1)}s`} />
            </div>
          </section>
        ))}
      </div>
      <h2 className='tgad-title'>Số kết nối của cách tự dò theo thời gian</h2>
      <div className='tgad-chart' role='img' aria-label='Số kết nối theo thời gian'>
        {adaptive.points.map((point) => (
          <span key={point.time} style={{ height: `${(point.sessions / 8) * 100}%` }} title={`${point.time / 1000}s: ${point.sessions}`} />
        ))}
      </div>
      <p className='muted'>Từ giây 0 tới giây 60, cao nhất là 8 kết nối.</p>
    </div>
  );
}
