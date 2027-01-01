import { useEffect, useRef, useState } from 'react';
import { connectWorkers } from '../lib/tgWorkerPipe';
import { Stat } from './shared';
import './TgWorkerPipeDemo.css';

type Route = 'direct' | 'relay';
const ROUTES: Record<Route, string> = { direct: 'Worker nói thẳng với worker', relay: 'Đi vòng qua luồng chính' };

function Pipe({ route }: { route: Route }) {
  const holderRef = useRef<HTMLDivElement>(null);
  const [stats, setStats] = useState({ drawn: 0, worstGap: 0 });
  const [supported, setSupported] = useState(true);

  useEffect(() => {
    const holder = holderRef.current;
    if (!holder) return;
    // mỗi canvas chỉ trao quyền vẽ được một lần, nên tạo mới mỗi lần effect chạy
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 96;
    holder.replaceChildren(canvas);
    if (!canvas.transferControlToOffscreen) {
      setSupported(false);
      return;
    }
    const decoder = new Worker(new URL('../lib/tgPipeDecoder.worker.ts', import.meta.url), { type: 'module' });
    const renderer = new Worker(new URL('../lib/tgPipeRenderer.worker.ts', import.meta.url), { type: 'module' });
    const offscreen = canvas.transferControlToOffscreen();
    renderer.postMessage({ kind: 'canvas', canvas: offscreen }, [offscreen]);

    if (route === 'direct') {
      connectWorkers(decoder, renderer);
    } else {
      // luồng chính đứng giữa, chuyển từng khung và từng lời xác nhận
      const { port1, port2 } = new MessageChannel();
      renderer.postMessage({ kind: 'connect', port: port2 }, [port2]);
      decoder.onmessage = ({ data }) => port1.postMessage(data, [data.pixels]);
      port1.onmessage = ({ data }) => decoder.postMessage(data);
      decoder.postMessage({ kind: 'relay' });
    }
    renderer.addEventListener('message', ({ data }) => data.kind === 'stats' && setStats(data));
    return () => {
      decoder.terminate();
      renderer.terminate();
    };
  }, [route]);

  return (
    <section className='card tgwp-pipe'>
      <h2>{ROUTES[route]}</h2>
      <div ref={holderRef} className='tgwp-canvas' />
      {supported ? (
        <div className='stats'>
          <Stat label='khung trong giây vừa rồi' value={stats.drawn} />
          <Stat label='khoảng hở dài nhất' value={`${stats.worstGap}ms`} />
        </div>
      ) : (
        <p className='warn'>Trình duyệt này chưa có OffscreenCanvas.</p>
      )}
    </section>
  );
}

export default function TgWorkerPipeDemo() {
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!busy) return;
    const timer = setInterval(() => {
      const until = performance.now() + 250;
      while (performance.now() < until);
    }, 400);
    return () => clearInterval(timer);
  }, [busy]);

  return (
    <div className='page tgwp'>
      <h1>Worker nói thẳng với worker</h1>
      <p className='hint'>
        Mỗi bên có một worker tạo khung ảnh và một worker vẽ. Khác nhau ở đường đi của khung. Bật "làm nghẽn luồng chính" rồi so
        khoảng hở.
      </p>
      <div className='toolbar'>
        <label className='switch'>
          <input type='checkbox' checked={busy} onChange={(e) => setBusy(e.target.checked)} /> Làm nghẽn luồng chính (250ms mỗi
          400ms)
        </label>
        <span className='spinner' />
        <span className='muted'>vòng xoay này là CSS, luồng chính nghẽn nó vẫn chạy</span>
      </div>
      <div className='tgwp-row'>
        <Pipe route='direct' />
        <Pipe route='relay' />
      </div>
    </div>
  );
}
