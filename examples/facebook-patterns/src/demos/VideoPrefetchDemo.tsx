import { useEffect, useMemo, useRef, useState } from 'react';
import {
  cacheKey,
  consolidate,
  createPrefetchCache,
  pickRepresentation,
  sliceFromMerged,
  wastedBytes,
  type ByteRange,
  type Representation,
} from '../lib/videoPrefetch';
import { Log, Stat, useLog } from './shared';
import './VideoPrefetchDemo.css';

interface Rep extends Representation {
  label: string;
}

const REPS: Rep[] = [
  { id: '240', label: '240p', bandwidth: 250_000 },
  { id: '360d', label: '360p (mặc định)', bandwidth: 500_000 },
  { id: '720', label: '720p', bandwidth: 1_800_000 },
  { id: '1080', label: '1080p', bandwidth: 4_000_000 },
];

const VIDEOS = Array.from({ length: 6 }, (_, i) => ({ id: `v${i + 1}`, title: `Video ${i + 1}` }));

/** URL ký giả: mỗi lần "server" cấp URL thì tham số ký đổi. */
function signedUrl(videoId: string, rep: string, n: number) {
  return `https://video.cdn.example/v/${videoId}_${rep}.mp4?efg=abc&_nc_ht=edge${n % 3}&_nc_cat=10${n}&oh=SIG${n * 7919}&oe=6760A0B0`;
}

/** Init segment và đoạn media đầu tiên, tính theo bitrate. */
function firstRanges(url: string, bandwidth: number): ByteRange[] {
  const init = 900;
  const seg = Math.round((bandwidth / 8) * 2); // 2 giây
  return [
    { url, start: 0, end: init - 1 },
    { url, start: init, end: init + seg - 1 },
  ];
}

export default function VideoPrefetchDemo() {
  const { lines, add, clear } = useLog(50);
  const [bw, setBw] = useState(2_000_000);
  const [ttl, setTtl] = useState(5000);
  const [max, setMax] = useState(2);
  const [merge, setMerge] = useState(true);
  const [latency, setLatency] = useState(600);
  const [stats, setStats] = useState({ requests: 0, bytes: 0, hit: 0, miss: 0, expired: 0 });
  const [cached, setCached] = useState(0);
  const [queued, setQueued] = useState(0);
  const issue = useRef(0);
  const settings = useRef({ latency });
  settings.current = { latency };

  const rep = useMemo(() => pickRepresentation(REPS, bw, (r) => r.id.endsWith('d'))!, [bw]);

  const cache = useMemo(
    () =>
      createPrefetchCache({
        ttlMs: ttl,
        maxConcurrent: max,
        consolidate: merge,
        fetchRange: (r, signal) =>
          new Promise<ArrayBuffer>((resolve, reject) => {
            setStats((s) => ({ ...s, requests: s.requests + 1, bytes: s.bytes + (r.end - r.start + 1) }));
            const t = setTimeout(() => resolve(new ArrayBuffer(r.end - r.start + 1)), settings.current.latency);
            signal.addEventListener('abort', () => {
              clearTimeout(t);
              reject(new DOMException('aborted', 'AbortError'));
            });
          }),
        onEvent: (e) => {
          if (e.type === 'hit' || e.type === 'miss' || e.type === 'expired') {
            const k = e.type;
            setStats((s) => ({ ...s, [k]: s[k] + 1 }));
          }
          const tone = e.type === 'hit' ? 'ok' : e.type === 'miss' || e.type === 'expired' ? 'warn' : 'muted';
          add(`${e.type}${e.videoId ? ` ${e.videoId}` : ''}${e.key ? ` ${shortKey(e.key)}` : ''}`, tone);
        },
      }),
    [ttl, max, merge, add],
  );

  useEffect(() => {
    const id = setInterval(() => {
      setCached(cache.size());
      setQueued(cache.pending());
    }, 200);
    return () => {
      clearInterval(id);
      cache.abortAll();
    };
  }, [cache]);

  function scrollTo(i: number) {
    add(`cuộn tới ${VIDEOS[i].title}: tải trước hai video kế tiếp ở ${rep.label}`, 'muted');
    for (const v of VIDEOS.slice(i + 1, i + 3)) {
      cache.prefetch({ videoId: v.id, ranges: firstRanges(signedUrl(v.id, rep.id, ++issue.current), rep.bandwidth) });
    }
  }

  async function play(i: number) {
    const v = VIDEOS[i];
    // Trình phát nhận URL mới từ server: tham số ký khác URL lúc tải trước.
    const ranges = firstRanges(signedUrl(v.id, rep.id, ++issue.current), rep.bandwidth);
    const t0 = performance.now();
    const got = ranges.map((r) => cache.take(r));
    if (got.every(Boolean)) {
      try {
        await Promise.all(got);
        add(`${v.title}: phát sau ${Math.round(performance.now() - t0)} ms (dùng cache)`, 'ok');
        return;
      } catch {
        add(`${v.title}: request tải trước đã bị huỷ, tải lại lúc bấm`, 'warn');
      }
    }
    {
      await new Promise((r) => setTimeout(r, latency));
      add(`${v.title}: phát sau khoảng ${latency} ms (tải lúc bấm)`, 'warn');
    }
  }

  // Phần tĩnh: khoá cache và lỗi cắt byte khi gộp.
  const u1 = signedUrl('v1', '720', 1);
  const u2 = signedUrl('v1', '720', 2);
  const r = [
    { url: 'f', start: 1000, end: 1003 },
    { url: 'f', start: 1004, end: 1007 },
  ];
  const merged = consolidate(r)!;
  const whole = new Uint8Array(8).map((_, k) => (1000 + k) % 256).buffer;
  const fixed = [...new Uint8Array(sliceFromMerged(whole, merged, r[1]))];
  const orig = [...new Uint8Array(sliceFromMerged(whole, merged, r[1], true))];

  return (
    <div className='page vp-demo'>
      <h1>Tải trước video: cache dùng một lần, hết hạn sau vài giây</h1>
      <p className='hint'>
        Mạng được mô phỏng. Cuộn tới một video để tải trước init segment và 2 giây đầu của hai video kế tiếp; bấm Phát để xem có trúng cache không.
      </p>
      <div className='toolbar'>
        <label>
          băng thông ước lượng {(bw / 1e6).toFixed(1)} Mbps
          <input type='range' min={100_000} max={6_000_000} step={100_000} value={bw} onChange={(e) => setBw(Number(e.target.value))} />
        </label>
        <span className='vp-rep'>
          tải trước bản <b>{rep.label}</b>
        </span>
      </div>
      <div className='toolbar'>
        <label>
          hết hạn sau{' '}
          <select value={ttl} onChange={(e) => setTtl(Number(e.target.value))}>
            <option value={2000}>2 giây</option>
            <option value={5000}>5 giây (như bản gốc)</option>
            <option value={15000}>15 giây</option>
          </select>
        </label>
        <label>
          tối đa{' '}
          <select value={max} onChange={(e) => setMax(Number(e.target.value))}>
            <option value={1}>1</option>
            <option value={2}>2</option>
            <option value={0}>không giới hạn</option>
          </select>{' '}
          video cùng lúc
        </label>
        <label className='switch'>
          <input type='checkbox' checked={merge} onChange={(e) => setMerge(e.target.checked)} /> gộp các đoạn thành một request
        </label>
        <label>
          độ trễ {latency} ms
          <input type='range' min={100} max={2000} step={100} value={latency} onChange={(e) => setLatency(Number(e.target.value))} />
        </label>
      </div>

      <div className='vp-feed'>
        {VIDEOS.map((v, i) => (
          <div key={v.id} className='vp-card'>
            <b>{v.title}</b>
            <div className='toolbar'>
              <button className='btn' onClick={() => scrollTo(i)}>
                Cuộn tới
              </button>
              <button className='btn primary' onClick={() => play(i)}>
                Phát
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className='stats'>
        <Stat label='request' value={stats.requests} />
        <Stat label='KB đã tải' value={Math.round(stats.bytes / 1024)} />
        <Stat label='trúng' value={stats.hit} />
        <Stat label='trượt' value={stats.miss} />
        <Stat label='hết hạn bỏ đi' value={stats.expired} />
        <Stat label='đang trong cache' value={cached} />
        <Stat label='đang xếp hàng' value={queued} />
      </div>
      <div className='toolbar'>
        <button className='btn' onClick={() => cache.abortAll()}>
          Rời trang (huỷ hết)
        </button>
        <button className='btn' onClick={clear}>
          Xoá log
        </button>
      </div>
      <Log lines={lines} />

      <section className='card vp-static'>
        <h2>Khoá cache bỏ tham số ký</h2>
        <code>{u1}</code>
        <code>{u2}</code>
        <p>
          Cả hai thành <code>{cacheKey(u1)}</code> ({cacheKey(u1) === cacheKey(u2) ? 'trùng khoá' : 'khác khoá'}). Tham số <code>oe</code> vẫn còn vì bản gốc chỉ
          bỏ <code>oh</code>, <code>__gda__</code> và các tham số <code>_nc*</code>.
        </p>
        <h2>Cắt phản hồi đã gộp</h2>
        <p>
          Hai đoạn 1000–1003 và 1004–1007 gộp thành một request 1000–1007 (thừa {wastedBytes(r)} byte). Byte thứ k trong phản hồi là byte 1000+k của file. Lấy
          đoạn thứ hai: trừ điểm bắt đầu cho ra [{fixed.join(', ')}] (đúng là 1004–1007 mod 256); cắt theo vị trí tuyệt đối như bản gốc cho ra [
          {orig.join(', ') || 'rỗng'}] vì phản hồi chỉ dài 8 byte.
        </p>
      </section>
    </div>
  );
}

function shortKey(k: string) {
  const m = k.match(/\/v\/([^?]+)\?.*#(\d+-\d+)$/);
  return m ? `${m[1]} #${m[2]}` : k;
}
