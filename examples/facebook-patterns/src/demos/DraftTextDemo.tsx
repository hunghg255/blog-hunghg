import { useState } from 'react';
import { type Block, type Rendered, coveredTexts, entityTransformer, legacyToText, liveMarkupCount, makeBlock, toText } from '../lib/draftToText';
import { Stat } from './shared';

const FULL_NAMES: Record<string, string> = { 'user:1': 'Lan 🌸 Trần', 'user:2': 'Minh' };

const inputStyle = {
  width: '100%',
  boxSizing: 'border-box' as const,
  background: 'var(--surface-2)',
  color: 'var(--text)',
  border: '1px solid var(--border)',
  borderRadius: 8,
  padding: 8,
  font: '14px/1.5 ui-monospace, monospace',
};

function Result({ title, r, expected }: { title: string; r: Rendered; expected: string[] }) {
  const covered = coveredTexts(r);
  return (
    <div className='log' style={{ marginTop: 8 }}>
      <div className='muted'>{title}</div>
      <div style={{ whiteSpace: 'pre-wrap' }}>{r.text}</div>
      {r.ranges.map((x, i) => (
        <div key={i} className={covered[i] === expected[i] ? 'ok' : 'warn'}>
          {x.entity} → offset {x.offset}, dài {x.length}, đang trỏ vào "{covered[i]}"
        </div>
      ))}
      <div className={liveMarkupCount(r.text) > 0 ? 'err' : 'ok'}>Markup mention còn sống trong chữ thường: {liveMarkupCount(r.text)}</div>
    </div>
  );
}

export default function DraftTextDemo() {
  const [typed, setTyped] = useState('Thử gõ @[4:Sếp] rồi @[5:Admin] nhé, ');
  const [rename, setRename] = useState(true);
  const [emojiFirst, setEmojiFirst] = useState(false);

  const blocks: Block[] = [
    makeBlock([emojiFirst ? '😀 Chào ' : 'Chào ', { text: '@Lan', entity: 'user:1' }, ' và ', { text: '@Minh', entity: 'user:2' }, '!']),
    makeBlock([typed, { text: '@Minh', entity: 'user:2' }, ' ơi']),
  ];
  const transformers = [entityTransformer((e, t) => (rename ? (FULL_NAMES[e] ?? t) : t))];
  const oldR = legacyToText(blocks, transformers);
  const newR = toText(blocks, transformers);
  const expected = coveredTexts(newR);
  const wrongOld = coveredTexts(oldR).filter((t, i) => t !== expected[i]).length;

  return (
    <div className='page'>
      <p className='hint'>
        Ô soạn có hai dòng: dòng đầu nhắc Lan và Minh, dòng hai là chữ bạn gõ rồi nhắc Minh. Khi gửi, nội dung được ghép thành một chuỗi và một danh sách
        range trỏ vào từng mention. Bản gốc chỉ thoát "@[" lần đầu trong một đoạn, quên cộng dấu cách vừa chèn vào độ lệch, và đo độ lệch bằng đơn vị
        UTF-16 nên tên đầy đủ có emoji làm range phía sau trượt đi một ký tự.
      </p>
      <label className='hint' htmlFor='dt-typed'>
        Chữ thường ở dòng hai (gõ "@[số:tên]" vài lần để thử):
      </label>
      <input id='dt-typed' style={inputStyle} value={typed} onChange={(e) => setTyped(e.target.value)} />
      <div className='toolbar'>
        <button className={`btn${rename ? ' active' : ''}`} onClick={() => setRename(!rename)}>
          Thay tên ngắn bằng tên đầy đủ có emoji
        </button>
        <button className={`btn${emojiFirst ? ' active' : ''}`} onClick={() => setEmojiFirst(!emojiFirst)}>
          Thêm emoji ở đầu dòng một
        </button>
        <button className='btn' onClick={() => setTyped('Thử gõ @[4:Sếp] rồi @[5:Admin] nhé, ')}>
          Đặt lại chữ gõ
        </button>
      </div>
      <div className='stats'>
        <Stat label='Range trỏ sai (bản gốc)' value={wrongOld} />
        <Stat label='Markup lọt qua (gốc / mới)' value={`${liveMarkupCount(oldR.text)} / ${liveMarkupCount(newR.text)}`} />
      </div>
      <Result title='Bản gốc' r={oldR} expected={expected} />
      <Result title='Bản mới' r={newR} expected={expected} />
    </div>
  );
}
