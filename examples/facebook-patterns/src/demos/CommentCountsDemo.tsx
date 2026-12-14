import { useRef, useState } from 'react';
import {
  CommentCounts,
  type CountDelta,
  type LegacyChange,
  type LegacyFeedback,
  addComment,
  addReply,
  deleteComment,
  legacyUpdate,
} from '../lib/commentCounts';
import { Log, Stat, useLog } from './shared';

/** Chuỗi như server gửi: dưới 1000 là số trơn, từ 1000 rút gọn kiểu "1,2K". */
const serverText = (n: number) => (n < 1000 ? String(n) : `${(Math.floor(n / 100) / 10).toString().replace('.', ',')}K`);

interface Post {
  name: string;
  legacy: LegacyFeedback;
  legacyHistory: LegacyFeedback[];
  fresh: CommentCounts;
  ops: string[];
}

function makePost(name: string, total: number, top: number): Post {
  return {
    name,
    legacy: { total, totalText: serverText(total), topCount: top, topText: serverText(top), isEmpty: total === 0 },
    legacyHistory: [],
    fresh: new CommentCounts(total, top),
    ops: [],
  };
}

const setup = () => ({
  seq: 0,
  posts: [makePost('Bài 9 bình luận', 9, 6), makePost('Bài 999 bình luận', 999, 700), makePost('Bài 1.234 bình luận', 1234, 800)],
});

export default function CommentCountsDemo() {
  const { lines, add, clear } = useLog();
  const env = useRef(setup());
  const [sel, setSel] = useState(2);
  const [, setTick] = useState(0);
  const p = env.current.posts[sel];

  function report(label: string) {
    add(`${p.name}: ${label}`, 'muted');
    add(`Bản gốc: hiện "${p.legacy.totalText}", số thật ${p.legacy.total}, cấp một ${p.legacy.topCount}`, 'warn');
    add(`Bản mới: hiện "${p.fresh.display()}", số thật ${p.fresh.total}, cấp một ${p.fresh.top}, đang chờ ${p.fresh.pendingCount}`, 'ok');
    setTick((t) => t + 1);
  }

  function change(label: string, d: CountDelta, legacyChange: LegacyChange) {
    const id = `op-${++env.current.seq}`;
    p.legacyHistory.push(p.legacy);
    p.legacy = legacyUpdate(p.legacy, legacyChange);
    p.fresh.apply(id, d);
    p.ops.push(id);
    report(label);
  }

  function fail() {
    const id = p.ops.pop();
    const prev = p.legacyHistory.pop();
    if (!id || !prev) return add('Không còn thao tác nào để hoàn tác', 'muted');
    p.legacy = prev;
    p.fresh.rollback(id);
    report('Gửi thất bại, hoàn tác thao tác cuối');
  }

  function confirm() {
    const total = p.fresh.total;
    const top = p.fresh.top;
    p.legacy = { total, totalText: serverText(total), topCount: top, topText: serverText(top), isEmpty: total === 0 };
    p.legacyHistory = [];
    p.fresh.reconcile(total, top, p.ops);
    p.ops = [];
    report('Server trả số mới, đã gồm mọi thao tác');
  }

  return (
    <div className='page'>
      <p className='hint'>
        Thêm hoặc xoá bình luận thì số đếm đổi ngay. Bản gốc giữ chuỗi server đã định dạng và chỉ sửa được chuỗi số trơn, nên "1,2K" đứng yên dù
        số thật đã xuống dưới 1000. Xoá bình luận có 5 trả lời thì bản gốc trừ 6 cả ở số cấp một. Bản mới chỉ giữ số, tự định dạng gọn theo tiếng
        Việt, và nhớ từng thao tác chờ để hoàn tác đúng thao tác đó.
      </p>
      <div className='toolbar'>
        {env.current.posts.map((x, i) => (
          <button key={x.name} className={`btn${i === sel ? ' active' : ''}`} onClick={() => setSel(i)}>
            {x.name}
          </button>
        ))}
      </div>
      <div className='toolbar'>
        <button className='btn' onClick={() => change('thêm bình luận', addComment(), { modifier: 1 })}>
          Thêm bình luận
        </button>
        <button className='btn' onClick={() => change('thêm trả lời', addReply(), { modifier: 1, isReply: true })}>
          Thêm trả lời
        </button>
        <button className='btn' onClick={() => change('xoá bình luận có 5 trả lời', deleteComment(5), { modifier: -1, totalModifier: -6 })}>
          Xoá bình luận có 5 trả lời
        </button>
        <button
          className='btn'
          onClick={() => {
            for (let i = 0; i < 50; i++) change('xoá bình luận có 5 trả lời', deleteComment(5), { modifier: -1, totalModifier: -6 });
          }}
        >
          Xoá 50 bình luận như vậy
        </button>
        <button className='btn' onClick={fail}>
          Gửi thất bại
        </button>
        <button className='btn' onClick={confirm}>
          Server trả số mới
        </button>
        <button
          className='btn'
          onClick={() => {
            env.current = setup();
            clear();
            setTick((t) => t + 1);
          }}
        >
          Đặt lại
        </button>
      </div>
      <div className='stats'>
        <Stat label='Đang hiện (gốc / mới)' value={`${p.legacy.totalText} / ${p.fresh.display()}`} />
        <Stat label='Số thật (gốc / mới)' value={`${p.legacy.total} / ${p.fresh.total}`} />
        <Stat label='Bình luận cấp một (gốc / mới)' value={`${p.legacy.topCount} / ${p.fresh.top}`} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
