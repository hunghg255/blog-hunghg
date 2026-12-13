import { memo, useMemo, useRef, useState } from 'react';
import {
  directionMap,
  firstStrong,
  firstStrongBmpOnly,
  htmlDirIfDifferent,
  independentDirections,
  paragraphDirections,
  type DirectionMap,
  type FirstStrong,
  type StrongDir,
} from '../lib/bidi';
import { Stat } from './shared';
import './BidiDemo.css';

type Tab = 'paragraphs' | 'strong' | 'memo';

export default function BidiDemo() {
  const [tab, setTab] = useState<Tab>('paragraphs');
  return (
    <div className='page bidi-demo'>
      <h1>Hướng chữ cho từng đoạn: tiếng Ả Rập, tiếng Do Thái lẫn với tiếng Việt</h1>
      <div className='toolbar' role='tablist'>
        {(
          [
            ['paragraphs', '1. Hướng từng đoạn'],
            ['strong', '2. Ký tự mạnh đầu tiên'],
            ['memo', '3. Map hướng và memo'],
          ] as const
        ).map(([k, label]) => (
          <button key={k} role='tab' aria-selected={tab === k} className={tab === k ? 'primary' : ''} onClick={() => setTab(k)}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'paragraphs' && <ParagraphsTab />}
      {tab === 'strong' && <StrongTab />}
      {tab === 'memo' && <MemoTab />}
    </div>
  );
}

const PRESETS: Record<string, string> = {
  'Trả lời bằng tiếng Ả Rập': 'مرحبا، كيف حالك؟\n123 :)\n— 😀\nHẹn gặp lúc 7 giờ nhé',
  'Danh sách tiếng Do Thái': 'רשימת קניות:\n1. 2 ק"ג\n2. 500 גרם\n- - -\nOK, cảm ơn',
  'Tiếng Việt có số và emoji': 'Đơn hàng #1024\n123.000 ₫\n👍👍\nمرحبا ở cuối',
};

function ParagraphsTab() {
  const [text, setText] = useState(PRESETS['Trả lời bằng tiếng Ả Rập']);
  const [base, setBase] = useState<StrongDir>('ltr');
  const paras = text.split('\n');
  const carried = paragraphDirections(paras, base);
  const independent = independentDirections(paras, base);
  const differs = carried.filter((d, i) => d !== independent[i]).length;
  return (
    <section>
      <p className='hint'>
        Mỗi dòng là một đoạn. Dòng chỉ có số, dấu câu hay emoji không có ký tự "mạnh" nào nên không tự biết mình theo hướng nào. Cột
        giữa để mỗi đoạn tự đoán (giống <code>dir="auto"</code>), đoạn trung tính rơi về hướng của trang. Cột phải làm như trình soạn
        thảo của Facebook: đoạn trung tính <b>thừa hướng của đoạn trước</b>.
      </p>
      <div className='toolbar'>
        {Object.keys(PRESETS).map((k) => (
          <button key={k} onClick={() => setText(PRESETS[k])}>
            {k}
          </button>
        ))}
        <label className='muted'>
          Hướng trang{' '}
          <select value={base} onChange={(e) => setBase(e.target.value as StrongDir)}>
            <option value='ltr'>ltr</option>
            <option value='rtl'>rtl</option>
          </select>
        </label>
      </div>
      <textarea className='bidi-input' value={text} onChange={(e) => setText(e.target.value)} rows={5} spellCheck={false} />
      <div className='bidi-cols' dir={base}>
        <Column title='Không đặt dir (theo trang)' paras={paras} dirs={paras.map(() => base)} base={base} />
        <Column title='Mỗi đoạn tự đoán' paras={paras} dirs={independent} base={base} />
        <Column title='Thừa hướng đoạn trước (Facebook)' paras={paras} dirs={carried} base={base} highlight={independent} />
      </div>
      <div className='stats'>
        <Stat label='đoạn' value={paras.length} />
        <Stat label='đoạn đổi hướng nhờ thừa hướng' value={<span className={differs ? 'warn' : ''}>{differs}</span>} />
      </div>
    </section>
  );
}

function Column({ title, paras, dirs, base, highlight }: { title: string; paras: string[]; dirs: StrongDir[]; base: StrongDir; highlight?: StrongDir[] }) {
  return (
    <div className='card bidi-col' dir='ltr'>
      <h3>{title}</h3>
      <div dir={base}>
        {paras.map((p, i) => (
          <div
            key={i}
            className={'bidi-para' + (highlight && highlight[i] !== dirs[i] ? ' changed' : '')}
            dir={htmlDirIfDifferent(dirs[i], base)}
          >
            <span className='bidi-tag'>{dirs[i]}</span>
            <span>{p || ' '}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

const SAMPLES = [
  'Hello مرحبا',
  '123 שלום',
  '«مرحبا» là xin chào',
  '😀👍',
  '𞤀𞤁𞤂 Adlam rồi tới Latin',
  '𝐁𝐨𝐥𝐝 trong khối toán học',
  '‏!ok (RLM ở đầu)',
];

function describe(r: FirstStrong) {
  if (r.dir === 'neutral') return <span className='muted'>không có (trung tính)</span>;
  const cp = r.char!.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0');
  return (
    <>
      <b className={r.dir === 'rtl' ? 'warn' : 'ok'}>{r.dir}</b> <span className='muted'>«{r.char}» U+{cp} ở vị trí {r.index}</span>
    </>
  );
}

function StrongTab() {
  const [custom, setCustom] = useState('𞤀𞤁 Adlam');
  const rows = [custom, ...SAMPLES];
  return (
    <section>
      <p className='hint'>
        Hướng của một đoạn = hướng của ký tự "mạnh" đầu tiên (chữ cái), bỏ qua số, dấu câu, khoảng trắng, emoji. Bảng ký tự trong bản
        gốc là regex không có cờ <code>u</code> và chỉ liệt kê BMP, nên chữ ngoài BMP như Adlam (viết phải sang trái) bị tách thành hai
        nửa surrogate và bị bỏ qua.
      </p>
      <input className='bidi-one' value={custom} onChange={(e) => setCustom(e.target.value)} spellCheck={false} aria-label='Câu thử' />
      <table className='bidi-table'>
        <thead>
          <tr>
            <th>Câu</th>
            <th>Duyệt theo code point</th>
            <th>Như bản gốc (chỉ BMP)</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((s, i) => {
            const a = firstStrong(s);
            const b = firstStrongBmpOnly(s);
            return (
              <tr key={i} className={a.dir !== b.dir ? 'diff' : ''}>
                <td dir='auto'>{s}</td>
                <td>{describe(a)}</td>
                <td>{describe(b)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

let renderCount = 0;
const DirBadges = memo(function DirBadges({ map }: { map: DirectionMap }) {
  renderCount++;
  return (
    <div className='bidi-badges'>
      {[...map.entries()].map(([k, d]) => (
        <span key={k} className={'bidi-badge ' + d}>
          {k}:{d}
        </span>
      ))}
      <span className='muted' data-testid='render-count'>
        component này đã render {renderCount} lần
      </span>
    </div>
  );
});

function MemoTab() {
  const [text, setText] = useState('مرحبا\n123\nHello');
  const [reuse, setReuse] = useState(true);
  const prev = useRef<DirectionMap | undefined>(undefined);
  const changes = useRef(0);
  const keys = useRef(0);
  const blocks = text.split('\n').map((t, i) => ({ key: 'b' + i, text: t }));
  const map = useMemo(() => {
    const next = directionMap(blocks, reuse ? prev.current : undefined);
    if (next !== prev.current) changes.current++;
    prev.current = next;
    return next;
    // blocks đổi ở mỗi lần gõ phím, đúng như editor
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, reuse]);
  return (
    <section>
      <p className='hint'>
        Trình soạn thảo tính lại hướng của mọi đoạn ở mỗi phím gõ. Nếu kết quả giống hệt lần trước thì trả lại <b>đúng object cũ</b>,
        nên component <code>memo</code> nhận map không render lại. Gõ thêm chữ vào cuối một dòng: hướng không đổi, số lần render đứng
        yên. Tắt "dùng lại map cũ" để thấy nó render ở mọi phím.
      </p>
      <label>
        <input type='checkbox' checked={reuse} onChange={(e) => setReuse(e.target.checked)} /> dùng lại map cũ khi không đổi
      </label>
      <textarea className='bidi-input' value={text} onChange={(e) => {
          keys.current++;
          setText(e.target.value);
        }}
        rows={4} spellCheck={false} />
      <DirBadges map={map} />
      <div className='stats'>
        <Stat label='lần map đổi object' value={changes.current} />
        <Stat label='phím đã gõ' value={keys.current} />
      </div>
    </section>
  );
}
