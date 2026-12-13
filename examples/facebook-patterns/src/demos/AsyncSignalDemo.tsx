import { useMemo, useRef, useState } from 'react';
import { loadWith, nonBlockingImageLoader, sendSignal, type ImageLoader } from '../lib/asyncSignal';
import { Log, Stat, useLog } from './shared';

// ảnh 1x1 trong suốt: demo không gửi gì ra mạng, chỉ in ra địa chỉ lẽ ra sẽ tải
const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
const HOSTS = ['.hunghg.me', 'localhost', '127.0.0.1', '.stackblitz.io', '.webcontainer.io'];

export default function AsyncSignalDemo() {
  const [loaded, setLoaded] = useState(false);
  const [mode, setMode] = useState<'image' | 'iframe'>('image');
  const [slow, setSlow] = useState(false);
  const [counts, setCounts] = useState({ sent: 0, waiting: 0, ok: 0, fail: 0 });
  const [frames, setFrames] = useState(0);
  const { lines, add } = useLog(40);
  const gate = useRef<{ promise: Promise<void>; open: () => void } | null>(null);
  if (!gate.current) {
    let open!: () => void;
    const promise = new Promise<void>((r) => (open = r));
    gate.current = { promise, open };
  }
  const iframeLoader = useMemo(() => nonBlockingImageLoader(), []);

  const loadImage: ImageLoader = (src) => {
    add(`Tải ảnh: ${src}`, 'muted');
    const real = mode === 'iframe' ? iframeLoader.load : loadWith(() => new Image());
    return new Promise((resolve, reject) =>
      setTimeout(
        () =>
          real(PIXEL).then(() => {
            if (mode === 'iframe') setFrames(document.querySelectorAll('iframe.nonBlockingIframe').length);
            resolve();
          }, reject),
        slow ? 1500 : 200,
      ),
    );
  };

  const send = (event: string) => {
    try {
      sendSignal(
        // như bản cũ: nhánh iframe ẩn không chờ trang load (xem bài)
        { allowedHosts: HOSTS, base: location.href, loadImage, waitForLoad: () => (mode === 'iframe' ? Promise.resolve() : gate.current!.promise) },
        '/ajax/bz',
        { event, t: Date.now() % 100000 },
        {
          timeoutMs: 800,
          onDone: (ok) => {
            setCounts((c) => ({ ...c, waiting: c.waiting - 1, ok: c.ok + (ok ? 1 : 0), fail: c.fail + (ok ? 0 : 1) }));
            add(`"${event}" ${ok ? 'đã tới' : 'hết giờ hoặc lỗi (onDone(false))'}`, ok ? 'ok' : 'warn');
          },
        },
      );
      setCounts((c) => ({ ...c, sent: c.sent + 1, waiting: c.waiting + 1 }));
      add(loaded || mode === 'iframe' ? `Gửi "${event}"` : `Gửi "${event}": trang chưa load xong, ảnh chưa được tạo`);
    } catch (e) {
      add(String((e as Error).message), 'err');
    }
  };

  return (
    <div className='page'>
      <p className='hint'>
        Mô phỏng một trang chưa load xong. Ở chế độ ảnh thường, tín hiệu gửi lúc này chỉ được xếp hàng; ảnh chỉ được tạo khi bấm "Trang load xong". Chế độ "iframe ẩn" tạo ảnh ngay, bằng <code>Image</code>
        của một iframe trống dùng chung.
      </p>
      <div className='toolbar'>
        <button className='btn' onClick={() => send('click_like')}>
          Gửi tín hiệu click_like
        </button>
        <button className='btn' onClick={() => send('scroll_depth')}>
          Gửi tín hiệu scroll_depth
        </button>
        <button
          className='btn primary'
          disabled={loaded}
          onClick={() => {
            setLoaded(true);
            gate.current!.open();
            add('Sự kiện load của trang: các ảnh đang chờ bắt đầu tải', 'ok');
          }}
        >
          Trang load xong
        </button>
        <button
          className='btn'
          onClick={() => {
            try {
              sendSignal({ allowedHosts: HOSTS, base: location.href, loadImage, waitForLoad: () => gate.current!.promise }, 'https://tracker.example.net/p', {});
            } catch (e) {
              add('Địa chỉ ngoài: ' + String((e as Error).message), 'err');
            }
          }}
        >
          Thử gửi ra địa chỉ ngoài
        </button>
      </div>
      <div className='toolbar'>
        <label className='switch'>
          <input type='radio' checked={mode === 'image'} onChange={() => setMode('image')} /> new Image() của trang
        </label>
        <label className='switch'>
          <input type='radio' checked={mode === 'iframe'} onChange={() => setMode('iframe')} /> Image của iframe ẩn
        </label>
        <label className='switch'>
          <input type='checkbox' checked={slow} onChange={(e) => setSlow(e.target.checked)} /> Mạng chậm (1,5 giây, hết giờ sau 0,8 giây)
        </label>
      </div>
      <div className='stats'>
        <Stat label='Đã gửi' value={counts.sent} />
        <Stat label='Đang chờ' value={counts.waiting} />
        <Stat label='Tới nơi' value={counts.ok} />
        <Stat label='Hết giờ / lỗi' value={counts.fail} />
        <Stat label='Iframe ẩn đã tạo' value={frames} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
