import { useState } from 'react';
import { LegacyPageletSet, RegionTree, containsByParent, node, type TreeNode } from '../lib/pageletTree';
import { Log, Stat, useLog } from './shared';

interface Scenario {
  stories: number;
  portal: boolean;
  throwing: boolean;
}

/** Dựng cây nút: body > feed > story i, popup nằm trong story 1 (hoặc bị chuyển ra body). */
function buildNodes(s: Scenario) {
  const body = node('body');
  const feed = node('feed', body);
  const stories = Array.from({ length: s.stories }, (_, i) => node(`story${i + 1}`, feed));
  const popup = node('popup', stories[0]);
  const list: Array<[string, TreeNode]> = [['feed', feed], ...stories.map((n) => [n.name, n] as [string, TreeNode]), ['popup', popup]];
  return { body, popup, list };
}

function runLegacy(s: Scenario) {
  const { body, popup, list } = buildNodes(s);
  const ran: string[] = [];
  const set = new LegacyPageletSet<TreeNode>(containsByParent);
  for (const [id, root] of list) {
    set.setRoot(id, root);
    set.addDestructor(id, () => {
      if (s.throwing && id === 'story2') throw new Error('hàm dọn của story2 lỗi');
      ran.push(id);
    });
  }
  if (s.portal) popup.parent = body;
  set.checks = 0;
  let error = '';
  try {
    set.remove('feed');
  } catch (err) {
    error = (err as Error).message;
  }
  return { ran, left: set.ids(), checks: set.checks, error };
}

function runFresh(s: Scenario) {
  const { body, popup, list } = buildNodes(s);
  const ran: string[] = [];
  const tree = new RegionTree<TreeNode>(containsByParent);
  for (const [id, root] of list) {
    tree.create(id);
    tree.attach(id, root);
    tree.addDestructor(id, () => {
      if (s.throwing && id === 'story2') throw new Error('hàm dọn của story2 lỗi');
      ran.push(id);
    });
  }
  if (s.portal) popup.parent = body;
  tree.checks = 0;
  const report = tree.destroy('feed');
  return { ran, left: tree.ids(), checks: tree.checks, errors: report.errors.length };
}

const short = (ids: string[]) => (ids.length > 6 ? `${ids.slice(0, 5).join(', ')} … (${ids.length})` : ids.join(', ') || '(không)');

export default function PageletTreeDemo() {
  const { lines, add, clear } = useLog();
  const [s, setS] = useState<Scenario>({ stories: 3, portal: true, throwing: false });
  const [last, setLast] = useState<{ a: ReturnType<typeof runLegacy>; b: ReturnType<typeof runFresh> } | null>(null);

  function destroy() {
    const a = runLegacy(s);
    const b = runFresh(s);
    setLast({ a, b });
    add(`Huỷ "feed" với ${s.stories} bài${s.portal ? ', popup đã chuyển ra body' : ''}${s.throwing ? ', story2 lỗi khi dọn' : ''}`, 'muted');
    add(
      `Bản gốc: dọn ${short(a.ran)}; còn sót ${short(a.left)}${a.error ? `; dừng giữa chừng vì "${a.error}"` : ''}`,
      a.left.length || a.error ? 'err' : 'ok',
    );
    add(`Bản mới: dọn ${short(b.ran)}; còn sót ${short(b.left)}${b.errors ? `; ${b.errors} lỗi được gom lại` : ''}`, 'ok');
  }

  const toggle = (k: 'portal' | 'throwing') => setS((x) => ({ ...x, [k]: !x[k] }));

  return (
    <div className='page'>
      <p className='hint'>
        Trang có vùng "feed" chứa các bài, bài 1 có một popup bình luận. Popup thường được chuyển (portal) ra body để không bị khung cuộn
        cắt. Bấm "Huỷ vùng feed" để xem bản gốc (tìm vùng con lúc huỷ bằng cách hỏi DOM) và bản mới (chốt cha con lúc gắn) dọn những gì.
      </p>
      <div className='toolbar'>
        <button className={`btn${s.stories === 3 ? ' active' : ''}`} onClick={() => setS((x) => ({ ...x, stories: 3 }))}>
          3 bài
        </button>
        <button className={`btn${s.stories === 200 ? ' active' : ''}`} onClick={() => setS((x) => ({ ...x, stories: 200 }))}>
          200 bài
        </button>
        <button className={`btn${s.portal ? ' active' : ''}`} onClick={() => toggle('portal')}>
          Popup đã portal ra body
        </button>
        <button className={`btn${s.throwing ? ' active' : ''}`} onClick={() => toggle('throwing')}>
          Hàm dọn của bài 2 ném lỗi
        </button>
      </div>
      <div className='toolbar'>
        <button className='btn' onClick={destroy}>
          Huỷ vùng feed
        </button>
        <button className='btn' onClick={() => (clear(), setLast(null))}>
          Xoá log
        </button>
      </div>
      <div className='stats'>
        <Stat label='Vùng còn sót (gốc / mới)' value={last ? `${last.a.left.length} / ${last.b.left.length}` : '-'} />
        <Stat label='Hàm dọn đã chạy (gốc / mới)' value={last ? `${last.a.ran.length} / ${last.b.ran.length}` : '-'} />
        <Stat label='Lần hỏi contains khi huỷ (gốc / mới)' value={last ? `${last.a.checks} / ${last.b.checks}` : '-'} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
