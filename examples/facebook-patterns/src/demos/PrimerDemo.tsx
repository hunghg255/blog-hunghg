import { useEffect, useRef, useState } from 'react';
import { byAttribute, byTag, createHoverGate, createInlineRunner, createReplayQueue, routeLinkClick, type PNode } from '../lib/primer';
import { Log, Stat, sleep, useLog } from './shared';
import './PrimerDemo.css';

type Mod = Record<string, unknown>;

export default function PrimerDemo() {
  const { lines, add } = useLog(40);
  const area = useRef<HTMLDivElement>(null);
  const srMount = useRef<HTMLDivElement>(null);
  const [delay, setDelay] = useState(600);
  const [loaded, setLoaded] = useState<string[]>([]);
  const [dialog, setDialog] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [queued, setQueued] = useState(0);
  const [handled, setHandled] = useState(0);
  const delayRef = useRef(delay);
  delayRef.current = delay;
  const hydratedRef = useRef(false);

  // "Bootloader" giả: lần đầu chờ delay, sau đó lấy từ cache.
  const cache = useRef(new Map<string, Promise<Mod>>()).current;
  const modules: Record<string, Mod> = {
    AsyncDialog: { open: (url: string) => setDialog(url) },
    AsyncRequest: { send: (url: string) => add(`AsyncRequest gửi ${url}, trang không chuyển`, 'ok') },
    Toggler: { bootstrap: () => add('Toggler đã tải, menu đã mở sẵn từ trước khi tải xong', 'muted') },
    Like: {
      toggle: (el: HTMLElement, count: number) => {
        el.classList.toggle('liked');
        add(`Like.toggle(phần tử, ${count}) chạy`, 'ok');
      },
    },
    Tooltip: { process: (el: HTMLElement) => el.setAttribute('data-tip-open', el.getAttribute('data-tip') ?? '') },
  };
  const load = (name: string): Promise<Mod> => {
    let p = cache.get(name);
    if (!p) {
      add(`Tải module ${name} lần đầu…`, 'muted');
      p = sleep(delayRef.current).then(() => {
        setLoaded((l) => [...l, name]);
        return modules[name];
      });
      cache.set(name, p);
    }
    return p;
  };

  const runnerRef = useRef<ReturnType<typeof createInlineRunner> | null>(null);
  runnerRef.current ??= createInlineRunner({
    load,
    onBusy: (el, n) => (el as unknown as HTMLElement).classList.toggle('bootloading', n > 0),
    onError: (e) => add(String(e), 'err'),
  });
  const gate = useRef(createHoverGate()).current;
  const replayRef = useRef<ReturnType<typeof createReplayQueue> | null>(null);
  replayRef.current ??= createReplayQueue(() => add('Có tương tác trong vùng chưa hydrate: xin React hydrate vùng này trước', 'warn'));

  useEffect(() => {
    const root = area.current!;
    const onClick = (ev: MouseEvent) => {
      const target = ev.target as unknown as PNode;
      const runner = runnerRef.current!;
      const sr = byAttribute(target, 'data-sr-onclick');
      if (sr && !hydratedRef.current) {
        ev.preventDefault();
        const n = Number((sr as unknown as HTMLElement).dataset.n);
        replayRef.current!.queue(sr, () => {
          setHandled((h) => h + 1);
          add(`Phát lại click vào nút ${n}`, 'ok');
        });
        setQueued((q) => q + 1);
        return;
      }
      if (sr) {
        setHandled((h) => h + 1);
        add(`Click vào nút ${(sr as unknown as HTMLElement).dataset.n} xử lý ngay`, 'ok');
        return;
      }
      const link = byTag(target, 'A') as unknown as HTMLAnchorElement | null;
      if (!link) {
        runner.run(target, ev, 'click');
        return;
      }
      const route = routeLinkClick(link as unknown as PNode, ev);
      if (route.kind === 'ignore') {
        add(`Bỏ qua (${route.reason}): để trình duyệt tự mở href`, 'muted');
        ev.preventDefault(); // demo không mở tab thật
        return;
      }
      runner.run(target, ev, 'click');
      ev.preventDefault();
      add(`Link rel → ${route.kind}${'post' in route && route.post ? ' (POST)' : ''}, url ${route.url}`);
      if (route.kind === 'dialog') load('AsyncDialog').then((m) => (m.open as (u: string | null) => void)(route.url));
      else if (route.kind === 'async') load('AsyncRequest').then((m) => (m.send as (u: string | null) => void)(route.url));
      else if (route.kind === 'toggle') {
        link.parentElement?.classList.toggle('openToggler');
        load('Toggler').then((m) => (m.bootstrap as () => void)());
      } else add('Không có rel đặc biệt: giao cho router của trang', 'muted');
    };
    const onOver = (ev: MouseEvent) => {
      const t = ev.target as unknown as PNode;
      gate.over(t);
      const tip = byAttribute(t, 'data-hover') as unknown as HTMLElement | null;
      if (!tip || tip.hasAttribute('data-tip-open')) return;
      gate.whenStill(() => load('Tooltip'), (m) => (m.process as (e: HTMLElement) => void)(tip)).then((ok) => {
        if (!ok) add('Tooltip tải xong nhưng chuột đã rời đi: không hiện', 'warn');
      });
    };
    const onOut = (ev: MouseEvent) => {
      gate.out(ev.relatedTarget as unknown as PNode | null);
      const tip = byAttribute(ev.target as unknown as PNode, 'data-hover') as unknown as HTMLElement | null;
      if (tip && !tip.contains(ev.relatedTarget as Node)) tip.removeAttribute('data-tip-open');
    };
    root.addEventListener('click', onClick);
    root.addEventListener('mouseover', onOver);
    root.addEventListener('mouseout', onOut);
    return () => {
      root.removeEventListener('click', onClick);
      root.removeEventListener('mouseover', onOver);
      root.removeEventListener('mouseout', onOut);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const hydrate = () => {
    hydratedRef.current = true;
    setHydrated(true);
    const n = replayRef.current!.hydrated(srMount.current as unknown as PNode);
    add(`Hydrate xong, phát lại ${n} sự kiện đã xếp hàng`, n ? 'ok' : 'muted');
    setQueued(0);
  };

  const reset = () => {
    cache.clear();
    setLoaded([]);
    setDialog(null);
    hydratedRef.current = false;
    setHydrated(false);
    setQueued(0);
    setHandled(0);
  };

  return (
    <div className='page'>
      <p className='hint'>
        Cả vùng dưới đây chỉ có một bộ lắng nghe click, một bộ mouseover. Hành vi đọc từ thuộc tính: <code>rel</code>, <code>data-onclick</code>,{' '}
        <code>data-hover</code>. Module chỉ tải khi có người dùng tới lần đầu.
      </p>
      <div className='toolbar'>
        <label>
          Thời gian tải module{' '}
          <select value={delay} onChange={(e) => setDelay(+e.target.value)}>
            {[200, 600, 1500].map((n) => (
              <option key={n} value={n}>
                {n} ms
              </option>
            ))}
          </select>
        </label>
        <button className='btn' onClick={reset}>
          Làm lại
        </button>
      </div>
      <div className='pr-area' ref={area}>
        <div className='pr-row'>
          <a href='/photo/1' rel='dialog'>
            Mở hộp thoại (rel=dialog)
          </a>
          <a href='/share' {...({ ajaxify: '/ajax/share' } as object)} rel='async-post'>
            Chia sẻ (rel=async-post, thử giữ Ctrl khi bấm)
          </a>
          <a href='/about'>Link thường</a>
        </div>
        <div className='pr-toggle'>
          <a href='#' rel='toggle'>
            Menu (rel=toggle)
          </a>
          <div className='pr-menu'>Mục 1 · Mục 2 · Mục 3</div>
        </div>
        <div className='pr-row'>
          <span className='pr-chip' data-onclick='[["Like","toggle",{"__elem":1},1]]'>
            Thích (data-onclick)
          </span>
          <span className='pr-chip pr-tip' data-hover='tooltip' data-tip='Tooltip tải theo nhu cầu'>
            Rê chuột vào đây rồi rời nhanh
          </span>
        </div>
        {dialog && (
          <div className='pr-dialog'>
            Hộp thoại cho <code>{dialog}</code>{' '}
            <button className='btn' onClick={() => setDialog(null)}>
              Đóng
            </button>
          </div>
        )}
        <div ref={srMount} data-sr-before='1' />
        <div className={`pr-sr ${hydrated ? 'hydrated' : ''}`}>
          <div className='pr-row'>
            <span>Vùng do server render {hydrated ? '(đã hydrate)' : '(chưa hydrate)'}:</span>
            {[1, 2, 3].map((n) => (
              <button key={n} className='btn' data-sr-onclick='1' data-n={n}>
                Nút {n}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className='toolbar'>
        <button className='btn primary' onClick={hydrate} disabled={hydrated}>
          Hydrate vùng server
        </button>
      </div>
      <div className='stats'>
        <Stat label='module đã tải' value={loaded.length ? loaded.join(', ') : 'chưa có'} />
        <Stat label='click đang xếp hàng' value={queued} />
        <Stat label='click vùng server đã xử lý' value={handled} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
