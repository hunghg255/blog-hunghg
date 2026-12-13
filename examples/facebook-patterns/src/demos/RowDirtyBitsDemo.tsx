import { useRef, useState } from 'react';
import { RowDataSource, renderRows, type RenderedRow } from '../lib/rowDirtyBits';
import { Stat } from './shared';

interface Msg {
  id: string;
  text: string;
}

let seq = 1;
const NAMES = ['An', 'Bình', 'Chi', 'Dũng', 'Giang', 'Hà', 'Khoa', 'Lan', 'Minh', 'Nga'];

export default function RowDirtyBitsDemo() {
  const empty = useRef(new RowDataSource<Msg>({ rowHasChanged: (a, b) => a !== b })).current;
  const [items, setItems] = useState<Msg[]>(() => NAMES.slice(0, 3).map((n) => ({ id: `m${seq++}`, text: n })));
  const [state, setState] = useState(() => {
    const ds = empty.cloneWithRows(Object.fromEntries(items.map((m) => [m.id, m])), items.map((m) => m.id));
    const pos = renderRows(ds, new Map(), (m) => m.text, 'position');
    const id = renderRows(ds, new Map(), (m) => m.text, 'id');
    return { ds, pos, id };
  });

  function apply(next: Msg[], note: string) {
    const ds = state.ds.cloneWithRows(Object.fromEntries(next.map((m) => [m.id, m])), next.map((m) => m.id));
    setItems(next);
    setState({
      ds,
      pos: renderRows(ds, state.pos.next, (m) => m.text, 'position'),
      id: renderRows(ds, state.id.next, (m) => m.text, 'id'),
    });
    setLast(note);
  }
  const [last, setLast] = useState('Ba hàng đầu tiên, lần render đầu nên mọi hàng đều bẩn.');

  const name = () => NAMES[(seq - 1) % NAMES.length] + ' ' + seq;
  const prepend = () => apply([{ id: `m${seq++}`, text: name() }, ...items], 'Chèn một hàng lên đầu.');
  const append = () => apply([...items, { id: `m${seq++}`, text: name() }], 'Thêm một hàng xuống cuối.');
  const edit = () => {
    if (!items.length) return;
    const i = Math.floor(items.length / 2);
    apply(
      items.map((m, j) => (j === i ? { ...m, text: m.text + ' ✎' } : m)),
      `Sửa hàng thứ ${i + 1} (tạo object mới, nên rowHasChanged trả true).`,
    );
  };
  const removeFirst = () => apply(items.slice(1), 'Xoá hàng đầu.');

  const wrong = state.pos.rows.filter((r) => r.shown !== r.expected).length;
  const renderedPos = state.pos.rows.filter((r) => r.rendered).length;

  return (
    <div className='page'>
      <p className='hint'>Mỗi thao tác tạo một nguồn dữ liệu mới và so với bản cũ để tính dirty bit. Hàng sạch không render lại. Cột trái dùng key theo vị trí như bản web, cột phải dùng key theo id như React Native.</p>
      <div className='toolbar'>
        <button className='btn' onClick={prepend}>
          Chèn lên đầu
        </button>
        <button className='btn' onClick={append}>
          Thêm xuống cuối
        </button>
        <button className='btn' onClick={edit}>
          Sửa hàng giữa
        </button>
        <button className='btn' onClick={removeFirst}>
          Xoá hàng đầu
        </button>
      </div>
      <p className='muted'>{last}</p>
      <div className='stats'>
        <Stat label='Số hàng' value={state.ds.getRowCount()} />
        <Stat label='Hàng render lại (key vị trí)' value={renderedPos} />
        <Stat label='Hàng hiện sai (key vị trí)' value={wrong} />
      </div>
      <div className='split' style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <Column title='key = section_row (vị trí)' rows={state.pos.rows} />
        <Column title='key = sectionId_rowId (id)' rows={state.id.rows} />
      </div>
    </div>
  );
}

function Column({ title, rows }: { title: string; rows: RenderedRow[] }) {
  return (
    <div className='card'>
      <b>{title}</b>
      {rows.map((r) => (
        <div
          key={r.key}
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            padding: '4px 6px',
            margin: '3px 0',
            borderRadius: 4,
            background: r.shown !== r.expected ? 'rgba(234,67,53,.25)' : r.rendered ? 'rgba(66,133,244,.2)' : 'transparent',
          }}
        >
          <span>{r.shown}</span>
          <span className='muted' style={{ fontSize: 12 }}>
            {r.key} {r.rendered ? '· render' : '· giữ'}
            {r.shown !== r.expected ? ` · đúng là "${r.expected}"` : ''}
          </span>
        </div>
      ))}
    </div>
  );
}
