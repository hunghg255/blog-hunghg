import { useEffect, useRef, useState } from 'react';
import { ServerClock } from '../lib/tgServerClock';
import { Log, Stat, useLog } from './shared';

const SKEW = 137_000; // máy này chạy chậm hơn server 137 giây

export default function TgServerClockDemo() {
  const clockRef = useRef(new ServerClock(() => performance.now(), 0));
  const sums = useRef({ last: 0, total: 0, count: 0 });
  const [view, setView] = useState({ best: 0, last: 0, average: 0, packets: 0 });
  const [running, setRunning] = useState(true);
  const { lines, add } = useLog(8);

  const receive = (delay: number) => {
    const now = performance.now();
    const serverSentAt = now - delay + SKEW;
    const s = sums.current;
    s.last = serverSentAt - now;
    s.total += s.last;
    s.count++;
    const better = clockRef.current.onPacket(serverSentAt, now);
    setView({
      best: SKEW - (clockRef.current.serverNow() - performance.now()),
      last: SKEW - s.last,
      average: SKEW - s.total / s.count,
      packets: s.count,
    });
    add(`gói trễ ${Math.round(delay)}ms${better ? ': ít trễ nhất từ đầu, lấy làm chuẩn' : ': bỏ qua'}`, better ? 'ok' : 'muted');
  };
  const receiveRef = useRef(receive);
  receiveRef.current = receive;

  useEffect(() => {
    if (!running) return;
    // phần lớn gói trễ vừa phải, thỉnh thoảng có gói nhanh, thỉnh thoảng có gói kẹt
    const timer = setInterval(() => {
      const roll = Math.random();
      receiveRef.current(roll < 0.08 ? 800 + Math.random() * 2000 : 35 + 260 * Math.random() ** 2);
    }, 450);
    return () => clearInterval(timer);
  }, [running]);

  return (
    <div className='page'>
      <h1>Đồng hồ server, suy từ gói tin tới</h1>
      <p className='hint'>Giả lập máy chạy lệch server 137 giây. Ba cách tính đồng hồ từ cùng một dòng gói tin, số càng gần 0 càng đúng.</p>
      <div className='toolbar'>
        <button className='primary' onClick={() => setRunning((v) => !v)}>
          {running ? 'Tạm dừng mạng' : 'Chạy tiếp'}
        </button>
        <button onClick={() => receive(4000)}>Gửi một gói kẹt 4 giây</button>
        <button onClick={() => receive(20)}>Gửi một gói nhanh 20ms</button>
      </div>
      <div className='stats'>
        <Stat label='sai số: giữ hiệu số lớn nhất' value={<span className='ok'>{Math.round(view.best)}ms</span>} />
        <Stat label='sai số: lấy gói mới nhất' value={`${Math.round(view.last)}ms`} />
        <Stat label='sai số: lấy trung bình' value={`${Math.round(view.average)}ms`} />
        <Stat label='gói đã nhận' value={view.packets} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
