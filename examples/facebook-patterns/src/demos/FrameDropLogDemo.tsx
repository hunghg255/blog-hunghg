import { useEffect, useRef, useState } from 'react';
import { FrameDropLog, droppedFrames, type FrameReport } from '../lib/frameDropLog';
import { Stat } from './shared';

const busy = (ms: number) => {
  const end = performance.now() + ms;
  while (performance.now() < end) {
    /* làm nặng khung hình */
  }
};

export default function FrameDropLogDemo() {
  const [load, setLoad] = useState(0);
  const [state, setState] = useState<'idle' | 'running' | 'paused'>('idle');
  const [report, setReport] = useState<FrameReport | null>(null);
  const loadRef = useRef(0);
  const log = useRef<FrameDropLog | null>(null);
  const ball = useRef<HTMLDivElement>(null);
  const raf = useRef(0);
  const last = useRef(0);
  const pos = useRef(0);
  loadRef.current = load;

  useEffect(() => {
    log.current = new FrameDropLog((r) => setReport(r));
    return () => cancelAnimationFrame(raf.current);
  }, []);

  const tick = (t: number) => {
    const l = log.current!;
    if (last.current) l.addFrameDrop(droppedFrames(t - last.current));
    last.current = t;
    busy(loadRef.current);
    pos.current = (pos.current + 3) % 260;
    if (ball.current) ball.current.style.transform = `translateX(${pos.current}px)`;
    l.addFrame();
    raf.current = requestAnimationFrame(tick);
  };
  const start = () => {
    if (!log.current || state === 'running') return;
    log.current.start();
    last.current = 0;
    raf.current = requestAnimationFrame(tick);
    setState('running');
  };
  const pause = () => {
    cancelAnimationFrame(raf.current);
    log.current?.pause();
    setState(log.current?.state ?? 'idle');
  };
  const finish = () => {
    cancelAnimationFrame(raf.current);
    log.current?.finish();
    setState('idle');
  };

  return (
    <div className='page'>
      <p className='hint'>Quả bóng chạy bằng requestAnimationFrame. Tăng độ nặng để mỗi khung tốn thêm thời gian, rồi kết thúc để xem bản tóm tắt. Thời gian tạm dừng không tính.</p>
      <div className='toolbar'>
        <button className='btn' onClick={start}>
          {state === 'paused' ? 'Chạy tiếp' : 'Bắt đầu'}
        </button>
        <button className='btn' onClick={pause}>
          Tạm dừng
        </button>
        <button className='btn' onClick={finish}>
          Kết thúc
        </button>
        {[0, 20, 40, 90].map((ms) => (
          <button key={ms} className={'btn' + (ms === load ? ' active' : '')} onClick={() => setLoad(ms)}>
            nặng {ms} ms
          </button>
        ))}
      </div>
      <div className='card' style={{ height: 40, position: 'relative' }}>
        <div ref={ball} style={{ width: 24, height: 24, borderRadius: 12, background: '#1877f2', position: 'absolute', top: 8, left: 8 }} />
      </div>
      <div className='stats'>
        <Stat label='Trạng thái' value={state === 'idle' ? 'chưa chạy' : state === 'running' ? 'đang chạy' : 'tạm dừng'} />
        <Stat label='Thời lượng' value={report ? `${report.durationMs} ms` : '–'} />
        <Stat label='Khung/giây' value={report ? report.frameRate.toFixed(1) : '–'} />
      </div>
      {report && (
        <div className='card'>
          {report.frames} khung. Rớt 1 khung: {report.drops.one} lần · 2–3: {report.drops.two} · 4–7: {report.drops.four} · 8+: {report.drops.eight}
        </div>
      )}
    </div>
  );
}
