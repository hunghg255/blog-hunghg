import { useMemo, useRef, useState } from 'react';
import { formatError, GraphClient, GraphRequestError, isRecoverable, type GraphError, type Method, type PagedResponse } from '../lib/graphRetryPolicy';
import { Log, Stat, useLog } from './shared';

const ERRORS: Record<string, GraphError> = {
  'Tạm thời (is_transient)': { code: 2, is_transient: true, message: 'Service temporarily unavailable' },
  'Không có mã (lỗi mạng)': { message: 'Network failure' },
  'Mã 960': { code: 960, message: 'Request was cancelled' },
  'Mã phụ 1357045': { code: 1, error_subcode: 1357045, message: 'Unknown error' },
  'Không có quyền (mã 200)': { code: 200, message: 'Permissions error' },
};

export default function GraphRetryDemo() {
  const [kind, setKind] = useState(Object.keys(ERRORS)[0]);
  const [failTimes, setFailTimes] = useState(2);
  const [maxAttempts, setMaxAttempts] = useState(3);
  const [loopCursor, setLoopCursor] = useState(true);
  const [sent, setSent] = useState(0);
  const [busy, setBusy] = useState(false);
  const failsLeft = useRef(0);
  const pageRef = useRef<PagedResponse | null>(null);
  const [page, setPage] = useState(0);
  const { lines, add, clear } = useLog(40);
  const settings = useRef({ kind, loopCursor });
  settings.current = { kind, loopCursor };

  const client = useMemo(
    () =>
      new GraphClient({
        sleep: (ms) => new Promise((r) => setTimeout(r, ms / 4)),
        onRetry: ({ attempt, delayMs, error }) => add(`  lần ${attempt} lỗi (${error.code ?? 'không mã'}), chờ ${delayMs}ms rồi thử lại`, 'warn'),
        onLoop: ({ cursor }) => add(`  trang kế có cùng con trỏ after="${cursor}", bỏ next để khỏi lặp vô tận`, 'warn'),
        transport: async ({ method, path, params }) => {
          await new Promise((r) => setTimeout(r, 120));
          setSent((n) => n + 1);
          add(`  → ${method.toUpperCase()} ${path} xref=${String(params.xref).slice(-4)}`, 'muted');
          if (path.startsWith('/feed')) {
            const after = Number(params.after ?? 0);
            const nextAfter = settings.current.loopCursor && after >= 2 ? after : after + 1;
            return {
              ok: true,
              body: {
                data: [`bài ${after * 3 + 1}`, `bài ${after * 3 + 2}`, `bài ${after * 3 + 3}`],
                paging: { cursors: { after: String(nextAfter) }, next: `/feed?after=${nextAfter}` },
              },
            };
          }
          if (failsLeft.current > 0) {
            failsLeft.current--;
            return { ok: false, error: ERRORS[settings.current.kind] };
          }
          return { ok: true, body: { id: '42' } };
        },
      }),
    [add],
  );

  async function send(method: Method, canRetry = false) {
    setBusy(true);
    client.setMaxAttempts(maxAttempts);
    failsLeft.current = failTimes;
    const e = ERRORS[kind];
    add(`${method.toUpperCase()}${canRetry ? ' (canRetry)' : ''}: server sẽ lỗi ${failTimes} lần, lỗi ${isRecoverable(e) ? 'hồi phục được' : 'không hồi phục được'}`);
    try {
      await client.request({ method, name: 'DemoRequest', path: '/me/likes', params: {}, canRetry });
      add('  thành công', 'ok');
    } catch (err) {
      const ge = err as GraphRequestError;
      add(`  bỏ cuộc sau ${ge.attempts} lần: ${formatError({ method, name: 'DemoRequest', path: '/me/likes', source: 'demo' }, e)}`, 'err');
    } finally {
      setBusy(false);
    }
  }

  async function firstPage() {
    clear();
    setPage(0);
    pageRef.current = (await client.get('Feed', '/feed', { after: '0' })) as PagedResponse;
    setPage(1);
  }

  async function nextPage() {
    const p = pageRef.current;
    if (!p?.next) return;
    pageRef.current = await p.next();
    setPage((n) => n + 1);
  }

  return (
    <div className='page'>
      <p className='hint'>GET thử lại theo cấu hình chung, POST chỉ thử lại khi nói rõ canRetry, DELETE không bao giờ thử lại. Khoảng chờ 500ms, 1000ms, 2000ms... (demo chạy nhanh gấp 4).</p>
      <div className='toolbar'>
        <label>
          Loại lỗi{' '}
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            {Object.keys(ERRORS).map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
        <label>
          Server lỗi{' '}
          <select value={failTimes} onChange={(e) => setFailTimes(+e.target.value)}>
            {[0, 1, 2, 3, 5].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>{' '}
          lần
        </label>
        <label>
          maxAttempts{' '}
          <select value={maxAttempts} onChange={(e) => setMaxAttempts(+e.target.value)}>
            {[1, 2, 3, 4].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
      </div>
      <div className='toolbar'>
        <button className='btn primary' disabled={busy} onClick={() => send('get')}>
          GET
        </button>
        <button className='btn' disabled={busy} onClick={() => send('post')}>
          POST
        </button>
        <button className='btn' disabled={busy} onClick={() => send('post', true)}>
          POST canRetry
        </button>
        <button className='btn' disabled={busy} onClick={() => send('delete')}>
          DELETE
        </button>
      </div>
      <div className='toolbar'>
        <label className='switch'>
          <input type='checkbox' checked={loopCursor} onChange={(e) => setLoopCursor(e.target.checked)} /> Từ trang 3 server trả lại con trỏ cũ
        </label>
        <button className='btn' onClick={firstPage}>
          Tải trang đầu
        </button>
        <button className='btn' disabled={!pageRef.current?.next} onClick={nextPage}>
          Trang kế
        </button>
      </div>
      <div className='stats'>
        <Stat label='Request đã gửi' value={sent} />
        <Stat label='Trang đã đọc' value={page} />
        <Stat label='Còn next()' value={pageRef.current?.next ? 'có' : 'không'} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
