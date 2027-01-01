import { useEffect, useRef, useState } from 'react';
import { waitForPeerGone } from '../lib/tgPeerLock';
import { Log, useLog } from './shared';
import './TgPeerLockDemo.css';

const PING_EVERY = 1000;
const PING_TIMEOUT = 3000;
type State = 'none' | 'alive' | 'gone';
const LABEL: Record<State, string> = { none: 'chưa có', alive: 'còn sống', gone: 'đã mất' };

export default function TgPeerLockDemo() {
  const workerRef = useRef<Worker | undefined>(undefined);
  const stopRef = useRef(() => {});
  const diedAtRef = useRef(0);
  const [byLock, setByLock] = useState<State>('none');
  const [byPing, setByPing] = useState<State>('none');
  const [running, setRunning] = useState(false);
  const { lines, add } = useLog(12);
  useEffect(() => () => stopRef.current(), []);

  const start = () => {
    stopRef.current();
    const worker = new Worker(new URL('../lib/tgPeer.worker.ts', import.meta.url), { type: 'module' });
    workerRef.current = worker;
    diedAtRef.current = 0;
    setRunning(true);
    let lastPong = performance.now();
    let pingGone = false;
    const controller = new AbortController();
    const since = () => (diedAtRef.current ? `${Math.round(performance.now() - diedAtRef.current)}ms sau khi mất` : 'trong khi nó VẪN SỐNG');

    worker.onmessage = ({ data }) => {
      if (data.kind === 'pong') {
        lastPong = performance.now();
        if (pingGone) {
          pingGone = false;
          setByPing('alive');
          add('Ping: à, nó vẫn còn', 'warn');
        }
      }
      if (data.kind === 'hello') {
        setByLock('alive');
        setByPing('alive');
        add('Worker đã chạy và nói tên khoá của nó', 'muted');
        if (!navigator.locks) {
          add('Trình duyệt này chưa có Web Locks', 'warn');
          return;
        }
        waitForPeerGone(data.lock, { signal: controller.signal }).then(
          () => {
            setByLock('gone');
            add(`Khoá: biết ngay, ${since()}`, 'ok');
          },
          () => {},
        );
      }
    };
    const timer = setInterval(() => {
      worker.postMessage({ kind: 'ping' });
      if (!pingGone && performance.now() - lastPong > PING_TIMEOUT) {
        pingGone = true;
        setByPing('gone');
        add(`Ping: kết luận đã mất, ${since()}`, diedAtRef.current ? 'warn' : 'err');
      }
    }, PING_EVERY);
    stopRef.current = () => {
      clearInterval(timer);
      controller.abort();
      worker.terminate();
    };
  };

  const kill = () => {
    diedAtRef.current = performance.now();
    workerRef.current?.terminate();
    setRunning(false);
    add('Đã giết worker', 'muted');
  };

  return (
    <div className='page tgpl'>
      <h1>Biết bên kia đã chết mà không cần ping</h1>
      <p className='hint'>
        Chạy worker rồi giết nó, xem cách nào biết trước. Sau đó chạy lại và bắt nó tính toán 5 giây: nó còn sống, nhưng ping sẽ
        kết luận sai.
      </p>
      <div className='toolbar'>
        <button className='primary' onClick={start}>
          Chạy worker
        </button>
        <button onClick={kill} disabled={!running}>
          Giết worker
        </button>
        <button
          disabled={!running}
          onClick={() => {
            workerRef.current?.postMessage({ kind: 'block', ms: 5000 });
            add('Worker bận tính toán 5 giây', 'muted');
          }}
        >
          Bắt nó bận 5 giây
        </button>
      </div>
      <div className='tgpl-row'>
        <section className='card' data-state={byLock}>
          <b>Web Lock</b>
          <span>{LABEL[byLock]}</span>
        </section>
        <section className='card' data-state={byPing}>
          <b>
            Ping mỗi {PING_EVERY / 1000}s, quá {PING_TIMEOUT / 1000}s thì bỏ
          </b>
          <span>{LABEL[byPing]}</span>
        </section>
      </div>
      <Log lines={lines} />
    </div>
  );
}
