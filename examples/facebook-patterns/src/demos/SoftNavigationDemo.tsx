import { useEffect, useMemo, useRef, useState } from 'react';
import { createPageTimers, createReloadOverhead, createSoftNavigator, type PageTimers } from '../lib/softNavigation';
import { Log, Stat, useLog } from './shared';
import './SoftNavigationDemo.css';

const LINKS: Array<{ href: string; label: string }> = [
  { href: '/', label: 'Trang chủ' },
  { href: '/feed', label: 'Bảng tin' },
  { href: '/watch', label: 'Video' },
  { href: '/settings/security', label: 'Bảo mật (luôn tải cứng)' },
  { href: '/feed?ajaxpipe=1', label: 'Link mang tham số cấm' },
  { href: '/l.php?u=' + encodeURIComponent('https://example.org/'), label: 'Link ra ngoài' },
];

const HOST = 'app.local';

function memStore() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}

export default function SoftNavigationDemo() {
  const { lines, add } = useLog(40);
  const [cleanup, setCleanup] = useState(true);
  const [limit, setLimit] = useState(5);
  const [deployed, setDeployed] = useState(false);
  const [path, setPath] = useState('/');
  const [reloads, setReloads] = useState(0);
  const [pending, setPending] = useState({ timeout: 0, interval: 0, frame: 0 });
  const [rate, setRate] = useState(0);
  const [softCount, setSoftCount] = useState(0);
  const [banner, setBanner] = useState('');
  const [overhead, setOverhead] = useState<number | null>(null);
  const calls = useRef(0);
  const clientVersion = useRef(1);
  const serverVersion = useRef(1);
  const session = useRef(memStore()).current;

  // "tải cứng" được mô phỏng bằng cách tạo lại toàn bộ bộ máy (timers, navigator)
  const runtime = useMemo(() => {
    const timers: PageTimers = createPageTimers({
      setTimeout: (fn, ms) => window.setTimeout(fn, ms),
      clearTimeout: (id) => window.clearTimeout(id),
      setInterval: (fn, ms) => window.setInterval(fn, ms),
      clearInterval: (id) => window.clearInterval(id),
      requestAnimationFrame: (fn) => window.requestAnimationFrame(fn),
      cancelAnimationFrame: (id) => window.cancelAnimationFrame(id),
    });
    const nav = createSoftNavigator({
      rules: { currentHost: HOST, redirectPath: '/l.php', blockedParams: ['ajaxpipe'], hardOnly: /^\/settings\/security/ },
      maxSoftNavs: limit,
      timers,
    });
    const overheadMeter = createReloadOverhead({
      storage: session,
      monotonicNow: () => performance.timeOrigin + performance.now(),
    });
    return { timers, nav, overheadMeter };
    // reloads nằm trong deps để mỗi lần tải cứng có bộ máy mới
  }, [limit, reloads, session]);

  // timer sống qua mọi lần chuyển trang: đo số callback mỗi giây và số timer trong sổ
  useEffect(() => {
    const id = runtime.timers.acrossTransitions.setInterval(() => {
      setRate(calls.current);
      calls.current = 0;
      setPending(runtime.timers.pending());
    }, 1000);
    return () => window.clearInterval(id);
  }, [runtime]);

  // mỗi "trang" bật vài timer của riêng nó
  const mountPage = (p: string) => {
    const t = runtime.timers;
    t.setInterval(() => calls.current++, 200);
    t.setTimeout(() => {
      calls.current++;
      setBanner(`Gợi ý của trang ${p} hiện sau 3 giây`);
    }, 3000);
    if (p === '/watch') {
      const loop = () => {
        calls.current++;
        t.requestAnimationFrame(loop);
      };
      t.requestAnimationFrame(loop);
    }
    setPending(t.pending());
  };

  // trang đầu tiên của mỗi lần tải
  useEffect(() => {
    mountPage(path);
    const o = runtime.overheadMeter.read();
    setOverhead(o);
    return () => {
      runtime.timers.clearAll();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runtime]);

  const hardLoad = (to: string, why: string) => {
    add(`Tải cứng ${to}: ${why}`, 'warn');
    clientVersion.current = serverVersion.current;
    setBanner('');
    setPath(to.startsWith('/l.php') ? '/' : to.split('?')[0]);
    setSoftCount(0);
    setReloads((r) => r + 1);
  };

  const WHY: Record<string, string> = {
    'hash-only': 'chỉ là #',
    'other-host': 'khác domain',
    'redirect-out': 'trang chuyển hướng dẫn ra domain khác',
    'blocked-param': 'URL có tham số cấm',
    'hard-only': 'trang trong danh sách luôn tải cứng',
    limit: `đã chuyển mềm đủ ${limit - 1} lần, dọn bộ nhớ một lượt`,
  };

  const go = async (href: string) => {
    setBanner('');
    if (!cleanup) {
      // kiểu SPA quên dọn: không qua navigator, timer cũ cứ chạy
      setPath(href.split('?')[0]);
      setSoftCount((n) => n + 1);
      add(`Chuyển mềm ${href} (không dọn timer)`, 'muted');
      mountPage(href);
      return;
    }
    const v = runtime.nav.navigate(href);
    if (v.kind === 'hard') return hardLoad(href, WHY[v.reason]);
    runtime.overheadMeter.onSoftStart();
    const c = v.cleared!;
    add(`Chuyển mềm ${href}: huỷ ${c.timeout} timeout, ${c.interval} interval, ${c.frame} frame của trang cũ`, 'ok');
    setSoftCount(runtime.nav.softLoads());
    // giả lập gọi máy chủ lấy nội dung trang
    await new Promise((r) => setTimeout(r, 250 + Math.random() * 400));
    if (serverVersion.current !== clientVersion.current) {
      runtime.overheadMeter.onReloadStart();
      hardLoad(href, `máy chủ đang ở phiên bản ${serverVersion.current}, trang đang chạy ${clientVersion.current}`);
      return;
    }
    runtime.overheadMeter.onVersionMatch();
    setPath(href.split('?')[0]);
    mountPage(href);
  };

  const deploy = () => {
    serverVersion.current++;
    setDeployed(true);
    add(`Máy chủ lên phiên bản ${serverVersion.current}. Lần chuyển mềm tới sẽ biết và tải cứng`, 'muted');
  };

  useEffect(() => {
    if (deployed && serverVersion.current === clientVersion.current) setDeployed(false);
  }, [reloads, deployed]);

  return (
    <div className='page snd-demo'>
      <p className='hint'>
        Bấm các link trong "trình duyệt" để chuyển trang. Mỗi trang bật một interval, một timeout, trang Video thêm vòng lặp
        requestAnimationFrame. Tắt "dọn timer" rồi đi qua vài trang để thấy số callback mỗi giây tăng dần.
      </p>
      <div className='toolbar'>
        <label className='switch'>
          <input type='checkbox' checked={cleanup} onChange={(e) => setCleanup(e.target.checked)} />
          Dọn timer khi chuyển mềm
        </label>
        <label>
          Tải cứng sau{' '}
          <select value={limit} onChange={(e) => setLimit(+e.target.value)}>
            {[3, 5, 10].map((n) => (
              <option key={n} value={n}>
                {n} lần
              </option>
            ))}
          </select>
        </label>
        <button className='btn' onClick={deploy} disabled={deployed}>
          Máy chủ deploy bản mới
        </button>
      </div>
      <div className='snd-browser'>
        <div className='snd-address'>
          https://{HOST}
          {path}
        </div>
        <nav className='snd-links'>
          {LINKS.map((l) => (
            <button key={l.href} className='btn' onClick={() => go(l.href)}>
              {l.label}
            </button>
          ))}
        </nav>
        <div className='snd-content'>
          <b>{path === '/' ? 'Trang chủ' : path}</b>
          {banner && <div className='snd-banner'>{banner}</div>}
          {overhead != null && <p className='hint'>Lần tải này đến từ một lần chuyển mềm bị đổi thành tải cứng; đã mất {overhead.toFixed(0)} ms trước khi biết.</p>}
        </div>
      </div>
      <div className='stats'>
        <Stat label='callback mỗi giây' value={rate} />
        <Stat label='timeout / interval / frame trong sổ' value={`${pending.timeout} / ${pending.interval} / ${pending.frame}`} />
        <Stat label='lần chuyển mềm từ lần tải cứng gần nhất' value={softCount} />
        <Stat label='lần tải cứng' value={reloads} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
