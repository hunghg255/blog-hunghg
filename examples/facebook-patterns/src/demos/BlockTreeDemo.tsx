import { useMemo, useState, type CSSProperties } from 'react';
import { CompositeDecorator, HASHTAG, MENTION, URL_RE, countLeaves, generateTree, plainBlock, poolSize, regexStrategy, styleRange, type Block, type Decorator } from '../lib/blockTree';
import { Stat } from './shared';

interface StyleOp {
  start: number;
  end: number;
  style: 'BOLD' | 'ITALIC';
}

const DECORATORS: Record<string, Decorator<string>> = {
  hashtag: { strategy: regexStrategy(HASHTAG), component: 'hashtag' },
  mention: { strategy: regexStrategy(MENTION), component: 'mention' },
  url: { strategy: regexStrategy(URL_RE), component: 'url' },
};
const COLORS: Record<string, string> = { hashtag: '#7dd3fc', mention: '#fcd34d', url: '#34d399' };

const css = (style: readonly string[]): CSSProperties => ({ fontWeight: style.includes('BOLD') ? 700 : undefined, fontStyle: style.includes('ITALIC') ? 'italic' : undefined });

export default function BlockTreeDemo() {
  const [text, setText] = useState('Hẹn @lan.nguyen tối nay xem #react ở https://react.dev nhé');
  const [ops, setOps] = useState<StyleOp[]>([
    { start: 0, end: 15, style: 'BOLD' },
    { start: 10, end: 30, style: 'ITALIC' },
  ]);
  const [order, setOrder] = useState(['mention', 'hashtag', 'url']);
  const [enabled, setEnabled] = useState<Record<string, boolean>>({ hashtag: true, mention: true, url: true });
  const [range, setRange] = useState({ start: 4, end: 9 });

  const block: Block = useMemo(() => ops.reduce((b, o) => styleRange(b, Math.min(o.start, text.length), Math.min(o.end, text.length), o.style), plainBlock('b1', text)), [text, ops]);
  const decorator = useMemo(() => new CompositeDecorator(order.filter((k) => enabled[k]).map((k) => DECORATORS[k])), [order, enabled]);
  const tree = useMemo(() => generateTree(block, decorator), [block, decorator]);

  const add = (style: StyleOp['style']) => setOps((prev) => [...prev, { ...range, style }]);

  return (
    <div className='page'>
      <p className='hint'>
        Một khối chữ được chia hai tầng: tầng trên theo decorator (hashtag, nhắc tên, link), tầng dưới theo kiểu chữ. Mỗi lá là một đoạn liền có cùng kiểu, và ô soạn thảo vẽ mỗi lá thành
        một span.
      </p>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} style={{ width: '100%' }} />
      <div className='toolbar'>
        <label>
          Từ <input type='number' min={0} max={text.length} value={range.start} onChange={(e) => setRange({ ...range, start: Number(e.target.value) })} style={{ width: 60 }} />
        </label>
        <label>
          tới <input type='number' min={0} max={text.length} value={range.end} onChange={(e) => setRange({ ...range, end: Number(e.target.value) })} style={{ width: 60 }} />
        </label>
        <button className='btn' onClick={() => add('BOLD')}>
          In đậm
        </button>
        <button className='btn' onClick={() => add('ITALIC')}>
          In nghiêng
        </button>
        <button className='btn' onClick={() => setOps([])}>
          Bỏ hết kiểu
        </button>
      </div>
      <div className='toolbar'>
        {order.map((k, i) => (
          <label key={k} className='switch'>
            <input type='checkbox' checked={enabled[k]} onChange={(e) => setEnabled({ ...enabled, [k]: e.target.checked })} />
            <span style={{ color: COLORS[k] }}>
              {i + 1}. {k}
            </span>
          </label>
        ))}
        <button className='btn' onClick={() => setOrder([...order.slice(1), order[0]])}>
          Đổi thứ tự ưu tiên
        </button>
      </div>
      <div className='card' style={{ fontSize: 18, lineHeight: 2 }}>
        {tree.map((d) => {
          const comp = d.decoratorKey ? decorator.componentFor(d.decoratorKey) : null;
          return (
            <span key={d.start} style={comp ? { background: COLORS[comp] + '33', borderBottom: `2px solid ${COLORS[comp]}` } : undefined} title={comp ?? undefined}>
              {d.leaves.map((l) => (
                <span key={l.start} style={{ ...css(block.chars[l.start]?.style ?? []), outline: '1px dashed rgba(127,127,127,.5)' }}>
                  {text.slice(l.start, l.end)}
                </span>
              ))}
            </span>
          );
        })}
      </div>
      <div className='stats'>
        <Stat label='Đoạn decorator' value={tree.length} />
        <Stat label='Lá (span)' value={countLeaves(tree)} />
        <Stat label='Ký tự' value={text.length} />
        <Stat label='Bản metadata dùng chung' value={poolSize()} />
      </div>
      <div className='log'>
        {tree.map((d) => (
          <div key={d.start}>
            [{d.start}, {d.end}) {d.decoratorKey ? `decorator ${d.decoratorKey} (${decorator.componentFor(d.decoratorKey)})` : 'không decorator'}:{' '}
            {d.leaves.map((l) => `[${l.start},${l.end}) ${block.chars[l.start]?.style.join('+') || 'thường'}`).join(' · ')}
          </div>
        ))}
      </div>
    </div>
  );
}
