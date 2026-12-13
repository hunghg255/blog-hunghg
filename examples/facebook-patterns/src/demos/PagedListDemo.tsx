import { useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPagedListCache, type Page } from '../lib/pagedListCache';
import { Log, Stat, sleep, useLog } from './shared';
import './PagedListDemo.css';

interface Ad {
  id: string;
  name: string;
  spend: number;
}

const ROW = 34;
const VISIBLE = 8;
const PAGE = 12;

export default function PagedListDemo() {
  const { lines, add, clear } = useLog(30);
  const settings = useRef({ latency: 600, failPages: false, shiftOnNext: false });
  const [latency, setLatency] = useState(600);
  const [failPages, setFailPages] = useState(false);
  const [shift, setShift] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [pagesAsked, setPagesAsked] = useState(0);
  const [cacheKey, setCacheKey] = useState(0);
  const [query, setQuery] = useState('all');

  // "Máy chủ": 57 quảng cáo, có thể chèn dòng mới lên đầu để trang sau bị dịch.
  const server = useMemo(() => {
    const rows: Ad[] = Array.from({ length: 57 }, (_, i) => ({ id: `ad${i + 1}`, name: `Quảng cáo ${i + 1}`, spend: ((i * 37) % 90) + 10 }));
    let dup = 0;
    return { rows, nextDup: () => `copy${++dup}` };
  }, [cacheKey]);

  const cache = useMemo(
    () =>
      createPagedListCache<Ad>({
        async getPage(q, cursor): Promise<Page<Ad>> {
          setPagesAsked((n) => n + 1);
          add(`Xin trang ${cursor ?? 'đầu'} của "${q}"`, 'muted');
          await sleep(settings.current.latency);
          if (settings.current.failPages) throw new Error('Máy chủ trả 500');
          if (settings.current.shiftOnNext && cursor) {
            server.rows.unshift({ id: `new${Date.now() % 10000}`, name: 'Dòng mới chen lên đầu', spend: 1 });
            add('Có dòng mới chen lên đầu: trang sau bị dịch một dòng', 'warn');
          }
          const list = q === 'big' ? server.rows.filter((r) => r.spend >= 50) : server.rows;
          const start = cursor ? Number(cursor) : 0;
          const items = list.slice(start, start + PAGE);
          return { items, next: start + PAGE < list.length ? String(start + PAGE) : null };
        },
        async getItem(id) {
          await sleep(settings.current.latency);
          return { id, name: `Bản sao (${id})`, spend: 0 };
        },
        async deleteItem(id) {
          await sleep(settings.current.latency);
          if (id.endsWith('7')) throw new Error('Quảng cáo đang chạy, không xoá được');
          const i = server.rows.findIndex((r) => r.id === id);
          if (i >= 0) server.rows.splice(i, 1);
        },
        async duplicateItem() {
          await sleep(settings.current.latency);
          return [server.nextDup()];
        },
      }),
    [server, add],
  );

  useSyncExternalStore(cache.subscribe, cache.getVersion, cache.getVersion);

  const start = Math.floor(scrollTop / ROW);
  const view = cache.view(query, start, VISIBLE);

  const changeQuery = (q: string) => {
    setQuery(q);
    setScrollTop(0);
    add(`Chuyển sang query "${q}": danh sách id riêng, dữ liệu theo id dùng chung`);
  };

  const remove = () => {
    if (!selected) return;
    add(`Xoá ${selected}: dòng chuyển sang "đang xoá" ngay`);
    cache.remove([selected]);
  };

  const duplicate = () => {
    if (!selected) return;
    add(`Nhân bản ${selected}: bản sao chen lên đầu, chi tiết tải sau`);
    cache.duplicate(selected, query);
    setScrollTop(0);
  };

  const reset = () => {
    setCacheKey((k) => k + 1);
    setScrollTop(0);
    setPagesAsked(0);
    setSelected(null);
    clear();
  };

  return (
    <div className='page pld-demo'>
      <p className='hint'>
        Cuộn bảng bên dưới. Cache chỉ xin trang tiếp khi cửa sổ đang thấy chạm cuối những gì đã biết (nhìn trước 1 dòng). Mỗi dòng có trạng thái riêng.
      </p>
      <div className='toolbar'>
        <label>
          Độ trễ{' '}
          <select
            value={latency}
            onChange={(e) => {
              setLatency(+e.target.value);
              settings.current.latency = +e.target.value;
            }}
          >
            <option value={150}>150 ms</option>
            <option value={600}>600 ms</option>
            <option value={1500}>1500 ms</option>
          </select>
        </label>
        <label className='switch'>
          <input
            type='checkbox'
            checked={failPages}
            onChange={(e) => {
              setFailPages(e.target.checked);
              settings.current.failPages = e.target.checked;
            }}
          />
          Trang lỗi
        </label>
        <label className='switch'>
          <input
            type='checkbox'
            checked={shift}
            onChange={(e) => {
              setShift(e.target.checked);
              settings.current.shiftOnNext = e.target.checked;
            }}
          />
          Dòng mới chen lên khi xin trang sau
        </label>
      </div>
      <div className='toolbar'>
        <button className={`btn ${query === 'all' ? 'primary' : ''}`} onClick={() => changeQuery('all')}>
          Tất cả
        </button>
        <button className={`btn ${query === 'big' ? 'primary' : ''}`} onClick={() => changeQuery('big')}>
          Chi tiêu từ 50
        </button>
        <button className='btn' disabled={!selected} onClick={remove}>
          Xoá dòng đã chọn
        </button>
        <button className='btn' disabled={!selected} onClick={duplicate}>
          Nhân bản
        </button>
        <button
          className='btn'
          onClick={() => {
            cache.retry(query);
            add('Bỏ lỗi, tải lại query từ trang đầu');
          }}
        >
          Thử lại query
        </button>
        <button className='btn' onClick={reset}>
          Làm lại từ đầu
        </button>
      </div>
      <div className='stats'>
        <Stat label='id đã biết' value={view.known} />
        <Stat label='còn trang' value={view.hasMore ? 'còn' : 'hết'} />
        <Stat label='số lần xin trang' value={pagesAsked} />
        <Stat label='đang xin thêm' value={view.loadingMore ? 'có' : 'không'} />
      </div>
      {view.error ? (
        <div className='pld-error'>Query lỗi: {view.error}. Cache coi như hết trang, bấm "Thử lại query".</div>
      ) : (
        <div className='pld-viewport' style={{ height: ROW * VISIBLE }} onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}>
          <div style={{ height: Math.max(view.known + (view.hasMore ? 1 : 0), VISIBLE) * ROW, position: 'relative' }}>
            {view.rows.map((row, i) => (
              <button
                key={row.id}
                className={`pld-row ${row.status} ${selected === row.id ? 'sel' : ''}`}
                style={{ top: (start + i) * ROW, height: ROW }}
                onClick={() => setSelected(row.id)}
              >
                <span className='pld-id'>{row.id}</span>
                <span className='pld-name'>{row.status === 'loading' && !row.value ? 'Đang tải chi tiết…' : row.value?.name}</span>
                <span className='pld-badge'>{row.status === 'error' ? row.error : row.status === 'ready' ? `${row.value?.spend ?? 0}$` : row.status}</span>
              </button>
            ))}
            {view.hasMore && (
              <div className='pld-more' style={{ top: view.known * ROW, height: ROW }}>
                {view.loadingMore ? 'Đang tải trang tiếp…' : 'Cuộn tới để tải thêm'}
              </div>
            )}
          </div>
        </div>
      )}
      <p className='hint'>Id kết thúc bằng 7 xoá sẽ lỗi: dòng giữ nguyên và mang lỗi riêng, các dòng khác không bị ảnh hưởng.</p>
      <Log lines={lines} />
    </div>
  );
}
