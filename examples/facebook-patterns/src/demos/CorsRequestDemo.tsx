import { useState } from 'react';
import { FakeXhr, buildRequest, legacyAttach, legacyBuild, legacyHasTraversal, settleOnce, traversalReason } from '../lib/corsRequest';
import { Log, Stat, useLog } from './shared';

const URLS = [
  '/v2/me/feed',
  '/v2/me/../admin',
  '/v2/me/..',
  '/v2/%2e%2e/admin',
  '/v2/%252e%252e/admin',
  '/v2/feed?next=/a/../b',
];

type Scenario = { label: string; run: (x: FakeXhr) => void };
const SCENARIOS: Scenario[] = [
  { label: 'Server trả 200', run: (x) => x.respond(200, '{"id":"42"}') },
  { label: 'Server trả 201', run: (x) => x.respond(201, '{"id":"43"}') },
  { label: 'Server trả 404 có body', run: (x) => x.respond(404, '{"error":{"code":803}}') },
  { label: 'Mạng hỏng', run: (x) => x.failNetwork() },
  { label: 'Hết giờ', run: (x) => x.timeOut() },
];

export default function CorsRequestDemo() {
  const { lines, add, clear } = useLog();
  const [url, setUrl] = useState(URLS[1]);
  const [legacyCalls, setLegacyCalls] = useState(0);
  const [freshCalls, setFreshCalls] = useState(0);
  const [leaked, setLeaked] = useState(0);

  function check(u: string) {
    setUrl(u);
    const oldBlocks = legacyHasTraversal(u);
    const reason = traversalReason(u);
    add(`URL ${u}`, 'muted');
    add(`Bản gốc: ${oldBlocks ? 'chặn' : 'cho qua'}`, oldBlocks === Boolean(reason) ? 'ok' : 'err');
    add(`Bản mới: ${reason ? `chặn (${reason})` : 'cho qua'}`, 'ok');
    if (!oldBlocks && reason) setLeaked((n) => n + 1);
  }

  function respond(s: Scenario) {
    const a = new FakeXhr();
    const b = new FakeXhr();
    let oldCount = 0;
    let newCount = 0;
    legacyAttach(a, (r) => {
      oldCount++;
      add(`Bản gốc, callback lần ${oldCount}: ${JSON.stringify(r)}`, oldCount > 1 ? 'err' : 'warn');
    });
    settleOnce(b, (o) => {
      newCount++;
      add(`Bản mới, callback lần ${newCount}: ${JSON.stringify(o)}`, 'ok');
    });
    add(s.label, 'muted');
    s.run(a);
    s.run(b);
    setLegacyCalls((n) => n + oldCount);
    setFreshCalls((n) => n + newCount);
  }

  function methods() {
    const params = { message: 'xin chào' };
    const old = legacyBuild('/v2/me/feed', 'POST', params);
    add(`Bản gốc với "POST" viết hoa: ${old.method} ${old.url}, body "${old.body}"`, 'err');
    add(`Object params của người gọi sau đó: ${JSON.stringify(params)}`, 'warn');
    const fresh = buildRequest('/v2/me/feed', 'POST', { message: 'xin chào' });
    add(`Bản mới: ${fresh.method} ${fresh.url}, body "${fresh.body}"`, 'ok');
  }

  function reset() {
    setLegacyCalls(0);
    setFreshCalls(0);
    setLeaked(0);
    clear();
  }

  return (
    <div className='page'>
      <p className='hint'>
        Hai phần: kiểm tra đường dẫn trước khi gửi, và gắn handler cho XHR. Chọn một URL để so hai cách chặn "..", rồi bấm từng kiểu trả lời
        để đếm callback được gọi bao nhiêu lần. XHR ở đây là bản giả, bắn sự kiện theo đúng thứ tự trình duyệt.
      </p>
      <div className='toolbar'>
        {URLS.map((u) => (
          <button key={u} className={`btn${u === url ? ' active' : ''}`} onClick={() => check(u)}>
            {u}
          </button>
        ))}
      </div>
      <div className='toolbar'>
        {SCENARIOS.map((s) => (
          <button key={s.label} className='btn' onClick={() => respond(s)}>
            {s.label}
          </button>
        ))}
      </div>
      <div className='toolbar'>
        <button className='btn' onClick={methods}>
          Gửi với method "POST"
        </button>
        <button className='btn' onClick={reset}>
          Xoá log
        </button>
      </div>
      <div className='stats'>
        <Stat label='Callback bản gốc' value={legacyCalls} />
        <Stat label='Callback bản mới' value={freshCalls} />
        <Stat label='URL lọt qua bản gốc' value={leaked} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
