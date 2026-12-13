import { useRef, useState } from 'react';
import { MultiResponseTransport, consumeStream, liveTransportIds, streamFromChunks, type TransportHost, type TransportKind } from '../lib/multiResponse';
import { Log, Stat, useLog } from './shared';

const DELIM = '/*<!-- fetch-stream -->*/'; // FetchStreamConfig.delim
const STEP_MS = 450;

export default function MultiResponseDemo() {
  const { lines, add } = useLog();
  const [frameFails, setFrameFails] = useState(false);
  const [htmlFirst, setHtmlFirst] = useState(false);
  const [live, setLive] = useState<number[]>([]);
  const [streamed, setStreamed] = useState(0);
  const abortRef = useRef<{ aborted: boolean } | null>(null);
  const current = useRef<MultiResponseTransport | null>(null);

  const refresh = () => setLive(liveTransportIds());

  const host: TransportHost = {
    injectScript(src) {
      const id = Number(new URL(src, 'https://x.test').searchParams.get('__adt'));
      add(`chèn <script src="${src}">`, 'muted');
      // "máy chủ" trả ba lần: hai lần giữ mở, lần ba đóng
      [1, 2, 3].forEach((n) =>
        setTimeout(() => {
          const ok = MultiResponseTransport.respond(id, { part: n }, n < 3);
          if (!ok) add(`script #${n} gọi respond cho request ${id} nhưng request đã xong hoặc đã huỷ, bỏ qua`, 'warn');
          refresh();
        }, n * STEP_MS),
      );
    },
    createFrame(name, src, onload) {
      const id = Number(new URL(src, 'https://x.test').searchParams.get('__adt'));
      add(`tạo iframe ẩn ${name}, src=${src}`, 'muted');
      if (frameFails) {
        setTimeout(() => {
          add('iframe tải xong (trang lỗi), chưa có phản hồi nào', 'warn');
          onload();
          refresh();
        }, STEP_MS);
      } else {
        setTimeout(() => {
          MultiResponseTransport.respond(id, { part: 1, from: 'iframe' }, true);
          refresh();
        }, STEP_MS);
        setTimeout(() => {
          MultiResponseTransport.respond(id, { part: 2, from: 'iframe' }, false);
          onload();
          refresh();
        }, 2 * STEP_MS);
      }
      return { remove: () => add(`gỡ iframe ${name}`, 'muted') };
    },
  };

  const send = (kind: TransportKind) => {
    const t = new MultiResponseTransport(kind, '/ajax/feed', host);
    current.current = t;
    let n = 0;
    t.on((e) => {
      if (e.type === 'response') {
        n++;
        add(`phản hồi lần ${n}: ${JSON.stringify(e.payload)}${t.finished ? ' (xong)' : ' (còn chờ tiếp)'}`, t.finished ? 'ok' : undefined);
      } else add('request bị huỷ', 'err');
    });
    t.send();
    refresh();
  };

  const stream = async () => {
    const chunks = htmlFirst
      ? ['<html><body>Lỗi 500</body></html>' + DELIM]
      : [
          JSON.stringify({ content: { story: 1 } }) + DELIM + JSON.stringify({ content: { story: 2 } }).slice(0, 10),
          JSON.stringify({ content: { story: 2 } }).slice(10) + DELIM,
          JSON.stringify({ content: { story: 3 }, finished: true }) + DELIM,
          JSON.stringify({ content: { story: 4, note: 'không bao giờ được đọc' } }) + DELIM,
        ];
    const signal = { aborted: false };
    abortRef.current = signal;
    setStreamed(0);
    add(`fetch stream: ${chunks.length} mảnh byte, mảnh đầu có cả khối 1 và nửa khối 2`, 'muted');
    const n = await consumeStream(streamFromChunks(chunks, STEP_MS), DELIM, (e) => {
      if (e.type === 'response') {
        setStreamed((k) => k + 1);
        add(`khối: ${JSON.stringify(e.payload)}${e.finished ? ' (finished)' : ''}`, e.finished ? 'ok' : undefined);
      } else if (e.type === 'html') add('khối đầu bắt đầu bằng "<": máy chủ trả trang HTML, dừng đọc', 'err');
      else add(`lỗi: ${e.reason}`, 'err');
    }, signal);
    add(`đọc xong ${n} khối${signal.aborted ? ' (đã huỷ giữa chừng)' : ''}`, 'muted');
  };

  return (
    <div className='page'>
      <p className='hint'>
        Một request, nhiều phản hồi. JSONP: "máy chủ" trả ba script, hai cái đầu giữ request mở. iframe: trang trong iframe trả hai lần; bật "iframe lỗi" để thấy iframe tải xong mà
        chưa trả gì thì request bị huỷ. Fetch stream: luồng byte cắt ngang một khối, bộ đọc phải ghép lại tới dấu phân cách và dừng ở khối có <code>finished</code>.
      </p>
      <div className='toolbar'>
        <button className='btn primary' onClick={() => send('jsonp')}>
          Gửi qua JSONP
        </button>
        <button className='btn' onClick={() => send('iframe')}>
          Gửi qua iframe
        </button>
        <button className='btn' onClick={() => current.current?.abort()}>
          Huỷ request vừa gửi
        </button>
        <label className='switch'>
          <input type='checkbox' checked={frameFails} onChange={(e) => setFrameFails(e.target.checked)} /> iframe lỗi
        </label>
      </div>
      <div className='toolbar'>
        <button className='btn primary' onClick={() => void stream()}>
          Đọc fetch stream
        </button>
        <button className='btn' onClick={() => abortRef.current && (abortRef.current.aborted = true)}>
          Huỷ luồng
        </button>
        <label className='switch'>
          <input type='checkbox' checked={htmlFirst} onChange={(e) => setHtmlFirst(e.target.checked)} /> Máy chủ trả HTML
        </label>
      </div>
      <div className='stats'>
        <Stat label='Request còn sống' value={live.length ? live.join(', ') : 'không'} />
        <Stat label='Khối stream đã đọc' value={streamed} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
