import { useRef, useState } from 'react';
import { Beacon, fakeTransport, realClock, type BeaconReport, type TransitionRecord } from '../lib/realtimeBeacon';
import { Stat } from './shared';

// Thu nhỏ thời gian 10 lần so với mặc định để chờ được trong demo.
const CONFIG = { subscribeTimeoutMs: 1000, payloadTimeoutMs: 2000, publishWaitsMs: [1000, 500] };

export default function RealtimeBeaconDemo() {
  const [ack, setAck] = useState(120);
  const [delivery, setDelivery] = useState(300);
  const [drop, setDrop] = useState(0);
  const [prepareFails, setPrepareFails] = useState(false);
  const [publishFails, setPublishFails] = useState(false);
  const [rows, setRows] = useState<TransitionRecord[]>([]);
  const [report, setReport] = useState<BeaconReport | null>(null);
  const [, bump] = useState(0);
  const beacon = useRef<Beacon | null>(null);
  const t0 = useRef(0);

  const run = () => {
    const transport = fakeTransport(realClock, { ackDelayMs: ack, deliveryDelayMs: delivery, dropRate: drop / 100, prepareFails, publishFails });
    t0.current = Date.now();
    setRows([]);
    const b = new Beacon(transport, {
      config: CONFIG,
      onChange: (r, rep) => {
        setRows((prev) => [...prev, r]);
        setReport({ ...rep });
      },
    });
    beacon.current = b;
    b.start();
  };

  const late = () => {
    const b = beacon.current;
    if (!b) return;
    b.fire('payloadReceived');
    setReport({ ...b.report });
    bump((n) => n + 1);
  };

  const outcome = report?.outcome;
  return (
    <div className='page'>
      <p className='hint'>
        Một vòng kiểm tra: tạo chủ đề, đăng ký, chờ, tự gửi tin hai lần và đo xem tin có quay về không. Thời gian chờ đã thu nhỏ 10 lần (đăng ký 1 giây, nhận tin 2 giây).
      </p>
      <div className='toolbar'>
        <label>
          Xác nhận đăng ký sau {ack < 0 ? 'không bao giờ' : `${ack} ms`}
          <input type='range' min={-100} max={1500} step={50} value={ack} onChange={(e) => setAck(Number(e.target.value))} />
        </label>
        <label>
          Tin về sau {delivery} ms
          <input type='range' min={50} max={3000} step={50} value={delivery} onChange={(e) => setDelivery(Number(e.target.value))} />
        </label>
        <label>
          Rơi {drop}%
          <input type='range' min={0} max={100} step={10} value={drop} onChange={(e) => setDrop(Number(e.target.value))} />
        </label>
      </div>
      <div className='toolbar'>
        <label className='switch'>
          <input type='checkbox' checked={prepareFails} onChange={(e) => setPrepareFails(e.target.checked)} /> Tạo chủ đề lỗi
        </label>
        <label className='switch'>
          <input type='checkbox' checked={publishFails} onChange={(e) => setPublishFails(e.target.checked)} /> Gửi tin lỗi
        </label>
        <button className='btn primary' onClick={run}>
          Chạy kiểm tra
        </button>
        <button className='btn' onClick={late} disabled={!beacon.current}>
          Bắn một tin trễ
        </button>
      </div>
      <div className='stats'>
        <Stat label='Trạng thái' value={beacon.current?.state ?? 'initial'} />
        <Stat
          label='Kết quả'
          value={<span className={!outcome ? 'muted' : outcome.kind === 'success' ? 'ok' : 'err'}>{!outcome ? '—' : outcome.kind === 'success' ? 'thành công' : `${outcome.kind}: ${outcome.reason}`}</span>}
        />
        <Stat label='Độ trễ đăng ký' value={report?.subscribeLatencyMs != null ? `${report.subscribeLatencyMs} ms` : '—'} />
        <Stat label='Vòng gửi nhận' value={report?.roundTripsMs.length ? report.roundTripsMs.map((x) => `${x} ms`).join(', ') : '—'} />
        <Stat label='Sự kiện trễ bị bỏ' value={report?.late.length ?? 0} />
      </div>
      <div className='log'>
        {rows.length === 0 && <div className='muted'>Bấm "Chạy kiểm tra".</div>}
        {rows.map((r, i) => (
          <div key={i}>
            +{r.at - t0.current} ms · <code>{r.event}</code>: {r.from} → <b>{r.to}</b>
          </div>
        ))}
        {report?.late.map((l, i) => (
          <div key={'l' + i} className='warn'>
            Sự kiện {l.event} tới khi đang ở {l.state}: bảng chuyển trạng thái không có cạnh này, bỏ qua và ghi lại.
          </div>
        ))}
      </div>
    </div>
  );
}
