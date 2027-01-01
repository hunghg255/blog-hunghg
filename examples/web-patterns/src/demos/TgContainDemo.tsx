import { useEffect, useRef, useState } from 'react';
import { frameCost, isolationCss, layoutCost, median, type Isolation } from '../lib/tgContain';
import { Bars, num, useRun, type Bar } from './tgPerf';
import './TgContainDemo.css';

const ROWS = 3000;
const LABELS: Record<Isolation, string> = { none: 'không có gì', contain: 'contain: layout style', auto: 'content-visibility: auto' };
const CHANGES = {
  text: { label: 'Sửa chữ trong một tin', run: (list: HTMLElement, i: number) => (list.children[ROWS - 5].querySelector('p')!.textContent = `đã sửa lần ${i}, ${'dài thêm một chút '.repeat(i % 4)}`) },
  insert: {
    label: 'Chèn một tin lên đầu',
    run: (list: HTMLElement) => {
      const last = list.lastElementChild!;
      last.remove();
      list.prepend(last);
    },
  },
  width: { label: 'Đổi bề rộng khung chat', run: (list: HTMLElement, i: number) => (list.style.width = `${i % 2 ? 96 : 100}%`) },
};

function build(list: HTMLElement) {
  list.innerHTML = Array.from(
    { length: ROWS },
    (_, i) =>
      `<div class="tgct-row"><b>${'ABCDEFGH'[i % 8]}</b><div><strong>Người gửi ${i % 8}</strong><p>${'mai họp lúc ba giờ nhé, nhớ mang bản in '.repeat(1 + (i % 4))}</p><small>1${i % 10}:${10 + (i % 50)}</small></div></div>`,
  ).join('');
}

export default function TgContainDemo() {
  const list = useRef<HTMLDivElement>(null);
  const css = useRef<HTMLStyleElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [groups, setGroups] = useState<{ title: string; bars: Bar[] }[]>([]);

  useEffect(() => {
    build(list.current!);
    box.current!.scrollTop = box.current!.scrollHeight;
  }, []);

  const { button } = useRun(async () => {
    const el = list.current!;
    const next: typeof groups = [];
    for (const { label, run } of Object.values(CHANGES)) {
      const layout: Bar[] = [];
      for (const isolation of Object.keys(LABELS) as Isolation[]) {
        css.current!.textContent = `.tgct-row { ${isolationCss[isolation]} }`;
        el.style.width = '100%';
        await frameCost(() => {});
        box.current!.scrollTop = box.current!.scrollHeight;
        await frameCost(() => {});
        const forced: number[] = [];
        const frames: number[] = [];
        for (let i = 0; i < 9; i++) {
          // hai lần đổi phải khác nhau, nếu không lần sau chẳng có gì để tính
          forced.push(layoutCost(el, () => run(el, i * 2)));
          frames.push(await frameCost(() => run(el, i * 2 + 1)));
        }
        layout.push({
          label: LABELS[isolation],
          value: median(frames),
          text: `${num(median(frames), 1)} (${num(median(forced), 1)}) ms`,
          tone: isolation === 'auto' ? 'ok' : isolation === 'none' ? 'err' : undefined,
        });
      }
      next.push({ title: label, bars: layout });
      setGroups([...next]);
    }
    css.current!.textContent = '';
    el.style.width = '100%';
  });

  return (
    <div className='page'>
      <h1>Đổi một tin trong {num(ROWS)} tin</h1>
      <p className='hint'>Cả {num(ROWS)} tin đều nằm trong DOM. Số đầu là cả khung hình (style, bố cục, vẽ), số trong ngoặc là riêng style và bố cục.</p>
      <div className='toolbar'>{button()}</div>
      {groups.map((group) => (
        <Bars key={group.title} {...group} />
      ))}
      <style ref={css} />
      <div className='tgct' ref={box} aria-hidden>
        <div ref={list} />
      </div>
    </div>
  );
}
