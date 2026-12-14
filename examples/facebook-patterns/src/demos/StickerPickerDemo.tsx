import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  createPager,
  createRecentStore,
  getLastSelectedTab,
  pickInitialTab,
  setLastSelectedTab,
  tabKey,
  type PickerTab,
  type TabPriority,
} from '../lib/stickerPicker';
import { Log, Stat, sleep, useLog } from './shared';
import './StickerPickerDemo.css';

interface StickerItem {
  id: string;
  glyph: string;
  label: string;
  broken?: boolean;
}

const ANIMALS = '🐱🐶🐼🦊🐸🐵🐧🐨🐯🦁🐮🐷🐰🐻🐹🐔'.match(/\p{Extended_Pictographic}/gu)!.map((g, i) => ({ id: `a${i}`, glyph: g, label: `Thú ${i}` }));
const FOOD = '🍕🍔🍟🌭🍿🥐🍩🍪🍰🍫🍦🍉🍓🍒🍍🥑'.match(/\p{Extended_Pictographic}/gu)!.map((g, i) => ({ id: `f${i}`, glyph: g, label: `Đồ ăn ${i}` }));
const CUSTOM = '🎉🎂🎁🎈'.match(/\p{Extended_Pictographic}/gu)!.map((g, i) => ({ id: `c${i}`, glyph: g, label: `Riêng ${i}` }));
const ALL = [...ANIMALS, ...FOOD, ...CUSTOM];
const MAX_RECENT = 8;

class CellBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { error: boolean }> {
  state = { error: false };
  static getDerivedStateFromError() {
    return { error: true };
  }
  render() {
    return this.state.error ? this.props.fallback : this.props.children;
  }
}

function StickerCell({ item, onPick }: { item: StickerItem; onPick: (s: StickerItem) => void }) {
  if (item.broken) throw new Error(`Dữ liệu sticker ${item.id} hỏng`);
  return (
    <button className='sp-cell' title={item.label} onClick={() => onPick(item)}>
      <span>{item.glyph}</span>
    </button>
  );
}

function Grid({ items, onPick, boundary }: { items: StickerItem[]; onPick: (s: StickerItem) => void; boundary: 'cell' | 'grid' }) {
  const cells = items.map((it) =>
    boundary === 'cell' ? (
      <CellBoundary key={it.id} fallback={<div className='sp-cell sp-broken' title='Sticker lỗi'>⚠</div>}>
        <StickerCell item={it} onPick={onPick} />
      </CellBoundary>
    ) : (
      <StickerCell key={it.id} item={it} onPick={onPick} />
    ),
  );
  const grid = <div className='sp-grid'>{cells}</div>;
  return boundary === 'grid' ? <CellBoundary fallback={<div className='sp-null'>Lỗi khi tải nhãn dán</div>}>{grid}</CellBoundary> : grid;
}

export default function StickerPickerDemo() {
  const [open, setOpen] = useState(true);
  const [hasCustom, setHasCustom] = useState(true);
  const [policy, setPolicy] = useState<'skip' | 'defer'>('skip');
  const [boundary, setBoundary] = useState<'cell' | 'grid'>('cell');
  const [brokenOn, setBrokenOn] = useState(false);
  const [rememberTab, setRememberTab] = useState(true);
  const { lines, add } = useLog(14);
  const [, force] = useState(0);
  const recent = useMemo(() => createRecentStore<StickerItem>(MAX_RECENT, policy), [policy]);
  const [sent, setSent] = useState<StickerItem[]>([]);

  useEffect(() => {
    recent.reset([ANIMALS[0], FOOD[0], ANIMALS[1]]);
    force((n) => n + 1);
  }, [recent]);

  const available: PickerTab[] = useMemo(
    () => [{ type: 'SEARCH' }, { type: 'RECENTLY_USED' }, ...(hasCustom ? [{ type: 'CUSTOM_PACK', id: 'birthday' } as PickerTab] : []), { type: 'STICKER_PACK', packID: 'animals' }, { type: 'STICKER_PACK', packID: 'food' }],
    [hasCustom],
  );
  const priorities: TabPriority[] = ['LAST_SELECTED_TAB', 'CUSTOM_PACK', 'SEARCH'];

  const pick = (s: StickerItem, from: PickerTab['type']) => {
    recent.select(s, from);
    setSent((x) => [...x.slice(-11), s]);
    add(`Gửi ${s.glyph} từ tab ${from}${from === 'RECENTLY_USED' ? (policy === 'skip' ? ' (bản gốc: không ghi nhận)' : ' (hoãn tới lần mở sau)') : ''}`);
    force((n) => n + 1);
  };

  const simulate = () => {
    const cat = ANIMALS[0];
    recent.reset([cat, ...FOOD.slice(0, 3)]);
    // Người dùng hay gửi 🐱 từ tab "gần đây", xen giữa là sticker mới từ các bộ khác.
    for (let round = 0; round < 3; round++) {
      recent.select(cat, 'RECENTLY_USED');
      for (const s of ALL.slice(4 + round * 3, 7 + round * 3)) recent.select(s, 'STICKER_PACK');
      recent.flush();
    }
    const stillThere = recent.list.some((x) => x.id === cat.id);
    add(`Mô phỏng (${policy}): sau 3 vòng, 🐱 ${stillThere ? `vẫn ở vị trí ${recent.list.findIndex((x) => x.id === cat.id) + 1}` : 'đã bị đẩy khỏi danh sách'}`, stillThere ? 'ok' : 'err');
    force((n) => n + 1);
  };

  return (
    <div className='page sp-demo'>
      <h1>Bảng chọn sticker</h1>
      <div className='toolbar'>
        <button className='primary' onClick={() => { if (open) recent.flush(); setOpen((o) => !o); force((n) => n + 1); }}>
          {open ? 'Đóng bảng' : 'Mở bảng'}
        </button>
        <label>
          <input type='checkbox' checked={rememberTab} onChange={(e) => setRememberTab(e.target.checked)} /> Nhớ tab lần trước
        </label>
        <label>
          <input type='checkbox' checked={hasCustom} onChange={(e) => setHasCustom(e.target.checked)} /> Có bộ sticker riêng
        </label>
        <label>
          <input type='checkbox' checked={brokenOn} onChange={(e) => setBrokenOn(e.target.checked)} /> Một sticker hỏng
        </label>
        <label>
          Lỗi được bắt ở{' '}
          <select value={boundary} onChange={(e) => setBoundary(e.target.value as 'cell' | 'grid')}>
            <option value='cell'>từng ô (như bản gốc)</option>
            <option value='grid'>cả lưới</option>
          </select>
        </label>
      </div>
      <div className='toolbar'>
        <label>
          Chọn trong tab "gần đây"{' '}
          <select value={policy} onChange={(e) => setPolicy(e.target.value as 'skip' | 'defer')}>
            <option value='skip'>Bản gốc: không ghi nhận</option>
            <option value='defer'>Bản sửa: ghi nhận, xếp lại khi mở lần sau</option>
          </select>
        </label>
        <button onClick={simulate}>Mô phỏng 3 vòng dùng 🐱 từ tab gần đây</button>
      </div>

      <div className='sp-layout'>
        <div className='sp-sent'>
          {sent.map((s, i) => (
            <span key={i}>{s.glyph}</span>
          ))}
          {sent.length === 0 && <span className='muted'>Bấm một sticker để gửi</span>}
        </div>
        {open && (
          <Picker
            available={available}
            priorities={rememberTab ? priorities : (priorities.slice(1) as TabPriority[])}
            recent={recent.list}
            brokenOn={brokenOn}
            boundary={boundary}
            onPick={pick}
            onTab={(t) => add(`Chuyển sang tab ${tabKey(t)}`, 'muted')}
            onLoad={(text) => add(text, 'muted')}
          />
        )}
      </div>
      <div className='stats'>
        <Stat label='Gần đây (đã áp dụng)' value={recent.list.map((x) => x.glyph).join(' ') || '–'} />
        <Stat label='Tab sẽ mở lần sau' value={tabKey(pickInitialTab(available, rememberTab ? getLastSelectedTab() : null, rememberTab ? priorities : (priorities.slice(1) as TabPriority[])))} />
      </div>
      <Log lines={lines} />
    </div>
  );
}

function Picker(props: {
  available: PickerTab[];
  priorities: TabPriority[];
  recent: StickerItem[];
  brokenOn: boolean;
  boundary: 'cell' | 'grid';
  onPick: (s: StickerItem, from: PickerTab['type']) => void;
  onTab: (t: PickerTab) => void;
  onLoad: (text: string) => void;
}) {
  const { available, priorities, recent, brokenOn, boundary, onPick, onTab, onLoad } = props;
  // Tab ban đầu tính một lần lúc mở bảng.
  const [tab, setTab] = useState<PickerTab>(() => pickInitialTab(available, getLastSelectedTab(), priorities));
  const [query, setQuery] = useState('');
  const select = (t: PickerTab) => {
    setTab(t);
    setLastSelectedTab(t); // biến cấp module: sống qua lần đóng/mở bảng
    onTab(t);
  };
  const label = (t: PickerTab) => (t.type === 'SEARCH' ? '🔍' : t.type === 'RECENTLY_USED' ? '🕘' : t.type === 'CUSTOM_PACK' ? '🎉' : t.packID === 'animals' ? '🐱' : '🍕');
  const withBroken = (items: StickerItem[]) => (brokenOn ? items.map((x, i) => (i === 2 ? { ...x, broken: true } : x)) : items);

  let body: ReactNode;
  if (tab.type === 'SEARCH') {
    const q = query.trim().toLowerCase();
    const res = q ? ALL.filter((x) => x.label.toLowerCase().includes(q)) : [];
    body = (
      <>
        <input className='sp-search' placeholder='Tìm "thú", "đồ ăn", "riêng"…' value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
        {q ? <Grid items={withBroken(res)} boundary={boundary} onPick={(s) => onPick(s, 'SEARCH')} /> : <div className='sp-null'>Gõ để tìm sticker</div>}
      </>
    );
  } else if (tab.type === 'RECENTLY_USED') {
    body = recent.length ? <Grid items={withBroken(recent)} boundary={boundary} onPick={(s) => onPick(s, 'RECENTLY_USED')} /> : <div className='sp-null'>Chưa dùng sticker nào</div>;
  } else if (tab.type === 'CUSTOM_PACK') {
    body = <Grid items={withBroken(CUSTOM)} boundary={boundary} onPick={(s) => onPick(s, 'CUSTOM_PACK')} />;
  } else {
    body = <PagedPack key={tab.packID} source={tab.packID === 'animals' ? ANIMALS : FOOD} boundary={boundary} brokenOn={brokenOn} onPick={(s) => onPick(s, 'STICKER_PACK')} onLoad={onLoad} />;
  }

  return (
    <div className='sp-picker'>
      <div className='sp-tabs' role='tablist'>
        {available.map((t) => (
          <button key={tabKey(t)} role='tab' aria-selected={tabKey(t) === tabKey(tab)} onClick={() => select(t)} title={tabKey(t)}>
            {label(t)}
          </button>
        ))}
      </div>
      <div className='sp-body'>{body}</div>
    </div>
  );
}

function PagedPack({ source, boundary, brokenOn, onPick, onLoad }: { source: StickerItem[]; boundary: 'cell' | 'grid'; brokenOn: boolean; onPick: (s: StickerItem) => void; onLoad: (t: string) => void }) {
  const [items, setItems] = useState<StickerItem[]>([]);
  const requests = useRef(0);
  const pager = useMemo(
    () =>
      createPager<StickerItem>(async (cursor, count) => {
        requests.current++;
        onLoad(`Tải trang từ vị trí ${cursor}, ${count} sticker (request thứ ${requests.current})`);
        await sleep(400);
        const page = source.slice(cursor, cursor + count);
        return { items: page, next: cursor + count < source.length ? cursor + count : null };
      }, 10),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [source],
  );
  const load = async () => {
    const page = await pager.loadNext();
    if (page) setItems((x) => [...x, ...page]);
  };
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pager]);
  const shown = brokenOn ? items.map((x, i) => (i === 2 ? { ...x, broken: true } : x)) : items;
  return (
    <div
      className='sp-scroll'
      onScroll={(e) => {
        const el = e.currentTarget;
        if (el.scrollTop + el.clientHeight >= el.scrollHeight - 4) void load(); // đang tải thì loadNext tự bỏ qua
      }}
    >
      <Grid items={shown} boundary={boundary} onPick={onPick} />
      {!pager.done && <div className='sp-null'>{pager.loading ? 'Đang tải…' : 'Cuộn để tải thêm'}</div>}
    </div>
  );
}
