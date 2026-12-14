import { useRef, useState } from 'react';
import {
  ContextWindow,
  emptySearch,
  highlightRanges,
  receiveResults,
  shouldSearch,
  stepResult,
  type ContextFetch,
  type ContextResponse,
  type SearchResult,
  type SearchState,
} from '../lib/threadSearch';
import { Log, Stat, useLog } from './shared';

const WORDS = ['hẹn', 'cafe', 'mai', 'nhé', 'đi', 'Đà Lạt', 'vé', 'xe', 'tối', 'nay', 'ăn', 'phở', 'gửi', 'ảnh', 'chưa'];
const MESSAGES = Array.from({ length: 40 }, (_, i) => {
  const r = (k: number) => WORDS[(i * 7 + k * 3) % WORDS.length];
  return { id: 'm' + i, body: `${r(0)} ${r(1)} ${r(2)} ${r(3)}${i % 6 === 0 ? ' cafe' : ''}` };
});
const byId = Object.fromEntries(MESSAGES.map((m) => [m.id, m]));
const PAGE = 3;

/** "Server": tìm từ mới nhất về cũ nhất, mỗi lần trả thêm một trang kết quả. */
function serverSearch(q: string, upTo: number) {
  const all = MESSAGES.filter((m) => m.body.includes(q)).reverse();
  const results: SearchResult[] = all.slice(0, upTo).map((m) => {
    const start = Math.max(0, m.body.indexOf(q) - 4);
    const snippet = m.body.slice(start);
    return { message_id: m.id, snippet, matched_keywords: { [snippet.indexOf(q)]: q } };
  });
  return { results, total: all.length };
}

function serverContext(req: ContextFetch): ContextResponse {
  const i = MESSAGES.findIndex((m) => m.id === req.messageId);
  const up = MESSAGES.slice(Math.max(0, i - req.limit), i).map((m) => m.id);
  const down = MESSAGES.slice(i + 1, i + 1 + req.limit).map((m) => m.id);
  if (req.direction === 'up') return { up_message_ids: up };
  if (req.direction === 'down') return { down_message_ids: down };
  return { up_message_ids: up, down_message_ids: down };
}

export default function ThreadSearchDemo() {
  const { lines, add, clear } = useLog(40);
  const [query, setQuery] = useState('cafe');
  const [s, setS] = useState<SearchState>(emptySearch);
  const win = useRef<ContextWindow | null>(null);
  const [, force] = useState(0);
  const requests = useRef(0);

  function openContext(state: SearchState) {
    const r = state.results[state.selectedIndex];
    if (!r) return;
    const w = new ContextWindow({ messageId: r.message_id, size: 2, step: 3 });
    const req = w.firstRequest();
    requests.current++;
    w.receive(serverContext(req), req);
    win.current = w;
    add(`lấy ngữ cảnh quanh ${r.message_id}: xin ${req.limit} tin mỗi phía`, 'muted');
  }

  function search() {
    if (!shouldSearch(query)) {
      setS({ ...emptySearch(), query });
      win.current = null;
      return add('truy vấn một ký tự: không gửi đi', 'warn');
    }
    requests.current++;
    const { results, total } = serverSearch(query, PAGE);
    const next = receiveResults(s, query, results, total, 0);
    setS(next);
    add(`tìm "${query}": ${total} kết quả, đã tải ${results.length}`);
    openContext(next);
  }

  function step(delta: number) {
    const { state, need } = stepResult(s, delta);
    if (need === 'none') return add('đã ở đầu hoặc cuối danh sách kết quả', 'muted');
    let next = state;
    if (need === 'more') {
      requests.current++;
      const { results, total } = serverSearch(s.query!, s.results.length + PAGE);
      next = receiveResults(state, s.query!, results, total);
      add(`kết quả ${state.selectedIndex + 1} chưa tải: xin thêm, giờ có ${results.length}`, 'warn');
    }
    setS(next);
    openContext(next);
  }

  function more(dir: 'up' | 'down') {
    const w = win.current;
    if (!w || !w.canLoadMore(dir)) return;
    const req = w.moreRequest(dir);
    requests.current++;
    w.receive(serverContext(req), req);
    add(`xem thêm phía ${dir === 'up' ? 'trên' : 'dưới'}: xin ${req.limit} tin`, 'muted');
    force((n) => n + 1);
  }

  const view = win.current?.view();
  const selected = s.results[s.selectedIndex];
  const render = (id: string) => {
    const m = byId[id];
    if (id !== view?.messageId || !selected) return <span>{m.body}</span>;
    const ranges = highlightRanges(m.body, selected);
    let pos = 0;
    const parts = [];
    for (const r of ranges) {
      parts.push(m.body.slice(pos, r.offset));
      parts.push(<mark key={r.offset}>{m.body.slice(r.offset, r.offset + r.length)}</mark>);
      pos = r.offset + r.length;
    }
    parts.push(m.body.slice(pos));
    return <b>{parts}</b>;
  };

  return (
    <div className='page'>
      <p className='hint'>Tìm trong một cuộc trò chuyện 40 tin. Kết quả tải theo trang 3; bước quá phần đã tải thì xin thêm. Ngữ cảnh xin dư một tin mỗi phía để biết còn tin nữa hay không.</p>
      <div className='toolbar'>
        <input value={query} onChange={(e) => setQuery(e.target.value)} size={12} />
        <button className='btn primary' onClick={search}>Tìm</button>
        <button className='btn' onClick={() => step(-1)}>Kết quả trước</button>
        <button className='btn' onClick={() => step(1)}>Kết quả sau</button>
      </div>
      <div className='stats'>
        <Stat label='Kết quả' value={s.totalCount ? `${s.selectedIndex + 1}/${s.totalCount}` : '0'} />
        <Stat label='Đã tải' value={s.results.length} />
        <Stat label='Request' value={requests.current} />
      </div>
      {view && (
        <div className='card'>
          <button className='btn' disabled={view.upExhausted} onClick={() => more('up')}>
            {view.upExhausted ? 'Đầu cuộc trò chuyện' : 'Xem tin cũ hơn'}
          </button>
          {[...view.up, view.messageId, ...view.down].map((id) => (
            <div key={id} style={{ padding: '2px 0' }}>
              <span className='muted' style={{ fontSize: 12 }}>{id} </span>
              {render(id)}
            </div>
          ))}
          <button className='btn' disabled={view.downExhausted} onClick={() => more('down')}>
            {view.downExhausted ? 'Tin mới nhất' : 'Xem tin mới hơn'}
          </button>
        </div>
      )}
      <button className='btn' onClick={clear}>Xoá nhật ký</button>
      <Log lines={lines} />
    </div>
  );
}
