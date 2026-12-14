import { useMemo, useRef, useState } from 'react';
import { FbtResult, type FbtListener } from '../lib/fbtResult';
import { Log, Stat, useLog } from './shared';

const LOCALES: Array<{ label: string; build: (name: unknown) => unknown[] }> = [
  { label: 'Tiếng Việt', build: (n) => ['Xin chào, ', n, '! Chúc một ngày tốt lành'] },
  { label: 'English', build: (n) => ['Hello, ', n, '! Have a nice day'] },
  { label: '日本語 (tên đứng đầu)', build: (n) => [n, 'さん、こんにちは！良い一日を'] },
  { label: 'Türkçe', build: (n) => ['Merhaba ', n, '! İyi günler, iyi işler'] },
];

type Snippet = { label: string; run: (label: FbtResult) => unknown };

const SNIPPETS: Snippet[] = [
  { label: "label.toUpperCase()", run: (l) => l.toUpperCase() },
  { label: "label.split(' ')[0]", run: (l) => l.split(' ')[0] },
  { label: "label + ' 👋'", run: (l) => (l as unknown as string) + ' 👋' },
  { label: '`${label}`', run: (l) => `${l}` },
  { label: 'label.length > 20', run: (l) => (l.length as number) > 20 },
  { label: "label.contains('a')", run: (l) => l.contains('a') },
  { label: 'JSON.stringify({ label })', run: (l) => JSON.stringify({ label: l }) },
];

export default function FbtResultDemo() {
  const { lines, add, clear } = useLog();
  const [loc, setLoc] = useState(0);
  const [counts, setCounts] = useState({ legacy: 0, fresh: 0, thrown: 0 });
  const pending = useRef<string[]>([]);

  const listener: FbtListener = useMemo(
    () => ({
      onStringMethodUsed: (m) => pending.current.push(`dùng "${m}" trên chữ đã dịch`),
      onStringSerializationError: () => pending.current.push('một phần không phải chuỗi (thẻ <b> tên người) bị bỏ khi đổi sang chuỗi'),
    }),
    [],
  );

  // Tên người là một "phần tử" (không phải chuỗi), như khi chèn <b>{name}</b> vào câu dịch.
  const nameNode = { type: 'b', props: { children: 'Lan' } };
  const nameText = new FbtResult(['Lan']);
  const build = (legacy: boolean, asNode: boolean) => new FbtResult(LOCALES[loc].build(asNode ? nameNode : nameText) as never[], listener, { legacy });

  function run(s: Snippet) {
    const next = { ...counts };
    for (const legacy of [true, false]) {
      pending.current = [];
      const who = legacy ? 'Bản gốc' : 'Bản mới';
      try {
        const out = s.run(build(legacy, false));
        add(`${who}: ${s.label} → ${JSON.stringify(out)}`, pending.current.length ? 'warn' : 'ok');
      } catch (e) {
        next.thrown++;
        add(`${who}: ${s.label} ném ${(e as Error).constructor.name}: ${(e as Error).message}`, 'err');
      }
      for (const p of pending.current) add(`  báo: ${p}`, 'muted');
      if (legacy) next.legacy += pending.current.length;
      else next.fresh += pending.current.length;
    }
    setCounts(next);
  }

  function serializeWithNode() {
    pending.current = [];
    const r = build(false, true);
    add(`String(câu có thẻ tên) → ${JSON.stringify(String(r))}`, 'warn');
    for (const p of pending.current) add(`  báo: ${p}`, 'muted');
    add(`flattenToArray() vẫn giữ đủ ${r.flattenToArray().length} phần để vẽ bằng React`, 'ok');
  }

  const sample = build(false, false);
  const tr = LOCALES[loc].label === 'Türkçe';

  return (
    <div className='page'>
      <p className='hint'>
        Câu chào đã dịch là một object giả làm chuỗi. Bấm từng đoạn code thường gặp để xem bản gốc và bản mới trả gì, và lần nào bị báo.
      </p>
      <div className='toolbar'>
        {LOCALES.map((l, i) => (
          <button key={l.label} className={'btn' + (i === loc ? ' active' : '')} onClick={() => setLoc(i)}>
            {l.label}
          </button>
        ))}
      </div>
      <div className='log'>
        <div>Câu đã dịch: {String(sample)}</div>
        {tr && (
          <div className='warn'>
            toUpperCase(): {String(sample).toUpperCase()} · toLocaleUpperCase('tr'): {String(sample).toLocaleUpperCase('tr')}
          </div>
        )}
      </div>
      <div className='toolbar'>
        {SNIPPETS.map((s) => (
          <button key={s.label} className='btn' onClick={() => run(s)}>
            {s.label}
          </button>
        ))}
        <button className='btn' onClick={serializeWithNode}>
          Đổi câu có thẻ tên thành chuỗi
        </button>
        <button
          className='btn'
          onClick={() => {
            clear();
            setCounts({ legacy: 0, fresh: 0, thrown: 0 });
          }}
        >
          Xoá log
        </button>
      </div>
      <div className='stats'>
        <Stat label='Lần bị báo (bản gốc)' value={counts.legacy} />
        <Stat label='Lần bị báo (bản mới)' value={counts.fresh} />
        <Stat label='Lỗi ném ra' value={counts.thrown} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
