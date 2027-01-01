import { useEffect, useRef, useState } from 'react';
import { estimateFrame, estimateFrameNaive, type Epoch, type Playback } from '../lib/tgFreeRunClock';
import { Log, Stat, useLog } from './shared';
import './TgFreeRunDemo.css';

const PLAYBACK: Playback = { minFrame: 0, maxFrame: 100, step: 3, direction: 1, loop: true, intervalMs: 50 };

export default function TgFreeRunDemo() {
  const holderRef = useRef<HTMLDivElement>(null);
  const workerRef = useRef<Worker | undefined>(undefined);
  const epochRef = useRef<Epoch>({ frame: 0, time: 0 });
  const countRef = useRef(0);
  const [notify, setNotify] = useState(false);
  const [view, setView] = useState({ estimate: 0, naive: 0, messages: 0 });
  const { lines, add } = useLog(8);

  useEffect(() => {
    const holder = holderRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 180;
    holder?.replaceChildren(canvas);
    if (!canvas.transferControlToOffscreen) {
      add('Trình duyệt này chưa có OffscreenCanvas', 'warn');
      return;
    }
    const worker = new Worker(new URL('../lib/tgFreeRun.worker.ts', import.meta.url), { type: 'module' });
    workerRef.current = worker;
    const offscreen = canvas.transferControlToOffscreen();
    worker.postMessage({ kind: 'canvas', canvas: offscreen }, [offscreen]);
    worker.onmessage = ({ data }) => {
      countRef.current++;
      if (data.kind !== 'answer') return;
      // so tại đúng lúc worker trả lời, không phải lúc tin về tới đây
      const guess = estimateFrame(epochRef.current, data.askedAt, PLAYBACK);
      // setTimeout có thể gọi muộn vài mili giây, nên lệch đúng một nhịp vẫn là khớp
      const previous = estimateFrame(epochRef.current, data.askedAt - PLAYBACK.intervalMs, PLAYBACK);
      const same = data.frame === guess || data.frame === previous;
      add(`worker đang ở khung ${data.frame}, luồng chính tính ra ${guess}${same ? '' : ' (lệch: lấy lại mốc)'}`, same ? 'ok' : 'warn');
      // câu trả lời thật luôn thắng: đặt lại mốc từ nhịp gần nhất của worker
      if (!same) epochRef.current = { frame: data.frame, time: data.tickAt };
    };
    return () => worker.terminate();
  }, [add]);

  useEffect(() => {
    epochRef.current = { frame: 0, time: Date.now() };
    countRef.current = 0;
    workerRef.current?.postMessage({ kind: 'play', ...epochRef.current, playback: PLAYBACK, notifyEachFrame: notify });
    const timer = setInterval(() => {
      const now = Date.now();
      setView({
        estimate: estimateFrame(epochRef.current, now, PLAYBACK),
        naive: estimateFrameNaive(epochRef.current, now, PLAYBACK),
        messages: countRef.current,
      });
    }, 100);
    return () => clearInterval(timer);
  }, [notify]);

  return (
    <div className='page tgfr'>
      <h1>Worker giữ nhịp, luồng chính chỉ suy ra</h1>
      <p className='hint'>
        Vòng tròn do worker tự vẽ, mỗi nhịp nhảy {PLAYBACK.step} khung trên đoạn 0 tới {PLAYBACK.maxFrame}. Luồng chính không nhận
        tin nào mà vẫn biết đang ở khung nào.
      </p>
      <div className='toolbar'>
        <button className='primary' onClick={() => workerRef.current?.postMessage({ kind: 'ask' })}>
          Hỏi worker để kiểm tra
        </button>
        <button onClick={() => workerRef.current?.postMessage({ kind: 'block' })}>Làm worker khựng 300ms</button>
        <label className='switch'>
          <input type='checkbox' checked={notify} onChange={(e) => setNotify(e.target.checked)} /> Báo từng khung (cách cũ)
        </label>
      </div>
      <div className='split'>
        <div ref={holderRef} className='tgfr-canvas' />
        <div>
          <div className='stats'>
            <Stat label='luồng chính tính' value={view.estimate} />
            <Stat label='chia lấy dư (sai dần)' value={view.naive} />
            <Stat label='tin nhắn đã nhận' value={view.messages} />
          </div>
          <Log lines={lines} />
        </div>
      </div>
    </div>
  );
}
