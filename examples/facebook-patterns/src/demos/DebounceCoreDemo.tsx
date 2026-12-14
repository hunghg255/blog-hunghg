import { useEffect, useRef, useState } from 'react';
import { debounceCore, type Debounced } from '../lib/debounceCore';
import { Log, Stat, useLog } from './shared';

type Mode = 'trailing' | 'leading' | 'both';
const WAIT = 400;
const LABEL: Record<Mode, string> = { trailing: 'Chạy cuối', leading: 'Chạy đầu', both: 'Chạy đầu + cuối' };

export default function DebounceCoreDemo() {
  const { lines, add, clear } = useLog(30);
  const [mode, setMode] = useState<Mode>('trailing');
  const [calls, setCalls] = useState(0);
  const [runs, setRuns] = useState(0);
  const [pending, setPending] = useState(false);
  const start = useRef(performance.now());
  const deb = useRef<Debounced<[string]> | null>(null);
  const t = () => `${Math.round(performance.now() - start.current)} ms`;

  useEffect(() => {
    const d = debounceCore(
      (q: string) => {
        setRuns((n) => n + 1);
        add(`${t()}: chạy với "${q}"`, 'ok');
      },
      WAIT,
      { leading: mode !== 'trailing', trailing: mode === 'both' },
    );
    deb.current = d;
    const id = setInterval(() => setPending(d.isPending()), 50);
    return () => {
      clearInterval(id);
      d.reset();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const text = useRef('');
  const press = () => {
    text.current += 'abcdefghij'[text.current.length % 10];
    setCalls((n) => n + 1);
    add(`${t()}: gõ, ô tìm kiếm là "${text.current}"`, 'muted');
    deb.current?.(text.current);
  };
  const burst = () => {
    let i = 0;
    const id = setInterval(() => {
      press();
      if (++i === 10) clearInterval(id);
    }, 100);
  };
  const switchMode = (m: Mode) => {
    setMode(m);
    setCalls(0);
    setRuns(0);
    text.current = '';
    start.current = performance.now();
    clear();
  };
  return (
    <div className='page'>
      <p className='hint'>
        Ô tìm kiếm gọi hàm tìm qua debounce {WAIT} ms. "Gõ liên tục" bấm 10 phím, mỗi phím cách 100 ms, tức là luôn nhanh hơn khoảng chờ.
      </p>
      <div className='toolbar'>
        {(Object.keys(LABEL) as Mode[]).map((m) => (
          <button key={m} className={'btn' + (mode === m ? ' active' : '')} onClick={() => switchMode(m)}>
            {LABEL[m]}
          </button>
        ))}
      </div>
      <div className='toolbar'>
        <button className='btn' onClick={press}>
          Gõ một phím
        </button>
        <button className='btn' onClick={burst}>
          Gõ liên tục 10 phím
        </button>
        <button
          className='btn'
          onClick={() => {
            deb.current?.reset();
            add(`${t()}: huỷ, bỏ lần chạy đang chờ`, 'warn');
          }}
        >
          Huỷ
        </button>
      </div>
      <div className='stats'>
        <Stat label='Lần gọi' value={calls} />
        <Stat label='Lần chạy' value={runs} />
        <Stat label='isPending' value={pending ? 'true' : 'false'} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
