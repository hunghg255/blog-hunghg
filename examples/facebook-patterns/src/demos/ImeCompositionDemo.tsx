import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { CompositeDecorator, HASHTAG, generateTree, plainBlock, regexStrategy, styleRange, type Block } from '../lib/blockTree';
import { CompositionController, MutationLog, applyMutations, encodeOffsetKey, type ApplyReport } from '../lib/imeComposition';
import { domSelectionWriter, getOffsets, readDomSelection, setOffsets, type MiniNode } from '../lib/selectionOffsets';
import { Log, Stat, useLog } from './shared';

const decorator = new CompositeDecorator([{ strategy: regexStrategy(HASHTAG), component: 'hashtag' }]);
const KEY = 'b1';

function initial(): Block {
  return styleRange(plainBlock(KEY, 'Xin chao ban, hen gap o #react nhe'), 4, 8, 'BOLD');
}

const leafCss = (style: readonly string[]): CSSProperties => ({ fontWeight: style.includes('BOLD') ? 700 : undefined });

function offsetKeyOf(node: Node | null): string | null {
  let n: Node | null = node;
  while (n && n.nodeType !== 1) n = n.parentNode;
  return (n as Element | null)?.closest('[data-offset-key]')?.getAttribute('data-offset-key') ?? null;
}

type Phase = 'idle' | 'composing' | 'waiting';

export default function ImeCompositionDemo() {
  const [block, setBlock] = useState<Block>(initial);
  const [version, setVersion] = useState(0);
  const [phase, setPhase] = useState<Phase>('idle');
  const [recorded, setRecorded] = useState(0);
  const [lastApplied, setLastApplied] = useState<ApplyReport['applied']>([]);
  const rootRef = useRef<HTMLDivElement>(null);
  const blockRef = useRef(block);
  blockRef.current = block;
  const pendingSel = useRef<{ start: number; end: number } | null>(null);
  const observer = useRef<MutationObserver | null>(null);
  const mlog = useRef(new MutationLog());
  const { lines, add } = useLog(40);

  const tree = useMemo(() => generateTree(block, decorator), [block]);

  const controller = useMemo(
    () =>
      new CompositionController({
        startObserving: () => {
          const root = rootRef.current!;
          mlog.current.flush();
          const obs = new MutationObserver((records) => {
            for (const r of records) {
              mlog.current.add({ type: r.type === 'characterData' ? 'characterData' : 'childList', text: r.target.textContent ?? '', removedCount: r.removedNodes.length, offsetKey: offsetKeyOf(r.target) });
            }
            setRecorded(mlog.current.size);
          });
          obs.observe(root, { subtree: true, characterData: true, childList: true });
          observer.current = obs;
        },
        stopAndFlush: () => {
          const obs = observer.current;
          if (obs) {
            for (const r of obs.takeRecords()) mlog.current.add({ type: r.type === 'characterData' ? 'characterData' : 'childList', text: r.target.textContent ?? '', removedCount: r.removedNodes.length, offsetKey: offsetKeyOf(r.target) });
            obs.disconnect();
          }
          observer.current = null;
          return mlog.current.flush();
        },
        commit: (mutations) => {
          const root = rootRef.current;
          const sel = root ? readDomSelection() : null;
          const offs = root && sel ? getOffsets(root as unknown as MiniNode, sel) : null;
          const report: ApplyReport = { applied: [], skipped: [] };
          const next = applyMutations({ [KEY]: blockRef.current }, mutations, decorator, report)[KEY];
          setLastApplied(report.applied);
          add(mutations.size ? `Chốt: thay ${report.applied.length} lá: ${report.applied.map((a) => `[${a.start},${a.end}) → "${a.text}"`).join(', ')}` : 'Chốt: không có thay đổi', mutations.size ? 'ok' : 'muted');
          pendingSel.current = offs ? { start: offs.start, end: offs.end } : null;
          setBlock(next);
          setVersion((v) => v + 1); // vẽ lại toàn bộ DOM: bỏ những gì trình duyệt tự sửa
          setPhase('idle');
          setRecorded(0);
        },
      }),
    [add],
  );

  useLayoutEffect(() => {
    const root = rootRef.current;
    const p = pendingSel.current;
    if (!root || !p) return;
    pendingSel.current = null;
    if (document.activeElement !== root) root.focus(); // vẽ lại theo key mới làm mất focus
    try {
      setOffsets(root as unknown as MiniNode, p, domSelectionWriter());
    } catch {
      /* vùng chọn không đặt được thì thôi */
    }
  }, [version, block]);

  useEffect(() => () => observer.current?.disconnect(), []);

  const replaceSelection = (text: string, backspace = false) => {
    const root = rootRef.current!;
    const sel = readDomSelection();
    const o = sel ? getOffsets(root as unknown as MiniNode, sel) : null;
    if (!o) return;
    let s = Math.min(o.start, o.end);
    const e = Math.max(o.start, o.end);
    if (backspace && s === e) s = Math.max(0, s - 1);
    const b = blockRef.current;
    const style = b.chars[s] ?? b.chars[s - 1] ?? b.chars[0];
    const chars = [...b.chars.slice(0, s), ...Array.from(text, () => style), ...b.chars.slice(e)];
    pendingSel.current = { start: s + text.length, end: s + text.length };
    setBlock({ ...b, text: b.text.slice(0, s) + text + b.text.slice(e), chars: chars.filter(Boolean) });
  };

  const simulate = async () => {
    const root = rootRef.current!;
    const last = root.querySelector<HTMLElement>(`[data-offset-key="${encodeOffsetKey(KEY, 0, tree[0].leaves.length - 1)}"]`) ?? root.querySelector<HTMLElement>('[data-offset-key]');
    const node = last?.firstChild;
    if (!node || node.nodeType !== 3) return;
    const textNode = node as Text;
    root.focus();
    const base = textNode.data;
    const idx = base.indexOf('ban');
    if (idx === -1) {
      add('Không tìm thấy chữ "ban" trong lá đầu tiên. Bấm "Đặt lại" rồi thử lại.', 'warn');
      return;
    }
    controller.onCompositionStart();
    setPhase('composing');
    add('compositionstart: từ đây trình duyệt tự sửa DOM, React đứng yên', 'muted');
    for (const step of ['bna', 'ban', 'banj', 'bạn']) {
      await new Promise((r) => setTimeout(r, 350));
      textNode.data = base.slice(0, idx) + step + base.slice(idx + 3);
      add(`DOM: "${step}"`, 'muted');
    }
    controller.onCompositionEnd();
    setPhase('waiting');
    add('compositionend: chờ 20 ms rồi chốt', 'muted');
  };

  return (
    <div className='page'>
      <p className='hint'>
        Gõ có dấu bằng bộ gõ của máy (Telex, VNI, Pinyin...) vào ô dưới, hoặc bấm "Mô phỏng gõ Telex". Trong lúc gõ ghép, ô soạn thảo để trình duyệt tự sửa DOM và chỉ ghi lại lá nào bị sửa. Khi
        gõ xong, nó chép chữ của từng lá vào mô hình rồi vẽ lại.
      </p>
      <div
        key={version}
        ref={rootRef}
        className='card'
        contentEditable
        suppressContentEditableWarning
        spellCheck={false}
        style={{ fontSize: 18, lineHeight: 1.8, outline: 'none', whiteSpace: 'pre-wrap' }}
        onCompositionStart={() => {
          controller.onCompositionStart();
          setPhase('composing');
          add('compositionstart', 'muted');
        }}
        onCompositionEnd={() => {
          controller.onCompositionEnd();
          setPhase('waiting');
          add('compositionend: chờ 20 ms', 'muted');
        }}
        onKeyDown={(e) => {
          if (controller.onKeyDown(e.key) === 'prevent') e.preventDefault();
          if (!controller.composing && e.key === 'Enter') e.preventDefault();
        }}
        onBeforeInput={(e) => {
          const ne = e.nativeEvent as InputEvent;
          if (controller.composing || ne.isComposing || ne.inputType === 'insertCompositionText') return;
          if (ne.inputType === 'insertText' && ne.data) {
            e.preventDefault();
            replaceSelection(ne.data);
          }
        }}
        onKeyDownCapture={(e) => {
          if (!controller.composing && e.key === 'Backspace') {
            e.preventDefault();
            replaceSelection('', true);
          }
        }}
      >
        {block.text.length === 0 ? <br /> : null}
        {tree.map((d, di) => (
          <span key={di} style={d.decoratorKey ? { color: '#7dd3fc' } : undefined}>
            {d.leaves.map((l, li) =>
              l.end > l.start ? (
                <span key={li} data-offset-key={encodeOffsetKey(KEY, di, li)} style={leafCss(block.chars[l.start]?.style ?? [])}>
                  {block.text.slice(l.start, l.end)}
                </span>
              ) : null,
            )}
          </span>
        ))}
      </div>
      <div className='toolbar'>
        <button className='btn primary' onClick={simulate} disabled={phase !== 'idle'}>
          Mô phỏng gõ Telex: ban → bạn
        </button>
        <button
          className='btn'
          onClick={() => {
            setBlock(initial());
            setVersion((v) => v + 1);
          }}
        >
          Đặt lại
        </button>
      </div>
      <div className='stats'>
        <Stat label='Trạng thái' value={phase === 'composing' ? 'đang gõ ghép' : phase === 'waiting' ? 'chờ chốt' : 'bình thường'} />
        <Stat label='Lá bị sửa (đang ghi)' value={recorded} />
        <Stat label='Lá thay ở lần chốt trước' value={lastApplied.length} />
        <Stat label='Số lá' value={tree.reduce((n, d) => n + d.leaves.length, 0)} />
      </div>
      <div className='log'>
        Mô hình: "{block.text}"
      </div>
      <Log lines={lines} />
    </div>
  );
}
