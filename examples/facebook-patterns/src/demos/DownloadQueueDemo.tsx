import { useEffect, useRef, useState } from 'react';
import { bufferAheadStrategy, computePriority, playingStrategy, PriorityTaskQueue, SequentialScheduler, type SchedulerEvent, type Task } from '../lib/downloadPriorityQueue';
import { Log, Stat, useLog } from './shared';
import './DownloadQueueDemo.css';

const TARGET = 12; // giây buffer muốn có
const CHUNK = 2; // giây media mỗi lần tải
const CHUNK_MS = 700;

interface Video {
  id: string;
  name: string;
  playing: boolean;
  buffer: number;
  task: ChunkTask | null;
  downloaded: number;
}

class ChunkTask implements Task {
  readonly id: string;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private rejectFn: ((e: unknown) => void) | null = null;
  private onDone: () => void;
  running = false;

  constructor(id: string, onDone: () => void) {
    this.id = id;
    this.onDone = onDone;
  }

  run() {
    this.running = true;
    return new Promise<void>((resolve, reject) => {
      this.rejectFn = reject;
      this.timer = setTimeout(() => {
        this.onDone();
        resolve();
      }, CHUNK_MS);
    });
  }

  cancel() {
    if (this.timer) clearTimeout(this.timer);
    this.rejectFn?.(new Error('task cancelled'));
  }
}

export default function DownloadQueueDemo() {
  const [legacyBug, setLegacyBug] = useState(false);
  const [, force] = useState(0);
  const { lines, add, clear } = useLog(50);
  const addRef = useRef(add);
  addRef.current = add;
  const legacyRef = useRef(legacyBug);
  legacyRef.current = legacyBug;
  const videos = useRef<Video[]>(
    ['Clip mèo', 'Trận bóng', 'Công thức nấu ăn', 'Livestream'].map((name, i) => ({ id: `v${i + 1}`, name, playing: false, buffer: i === 0 ? 8 : 0, task: null, downloaded: 0 })),
  );
  const seq = useRef(0);
  const { queue, scheduler } = useRef(
    (() => {
      const queue = new PriorityTaskQueue<ChunkTask>(2, 2);
      const scheduler = new SequentialScheduler(queue, {
        taskTimeout: 60_000,
        onEvent: (e: SchedulerEvent) => {
          const label = (id: string) => id.replace(/#.*/, '');
          const name = (id: string) => videos.current.find((v) => v.id === label(id))?.name ?? id;
          if (e.type === 'start') addRef.current(`tải ${name(e.id)} (${e.reason === 'preempt' ? 'chen ngang' : e.reason === 'next' ? 'tới lượt' : 'hàng rỗng'})`, e.reason === 'preempt' ? 'warn' : undefined);
          if (e.type === 'preempt') addRef.current(`huỷ lượt tải của ${name(e.id)}`, 'err');
        },
      });
      scheduler.start();
      return { queue, scheduler };
    })(),
  ).current;

  const priorityOf = (v: Video) =>
    computePriority([playingStrategy(() => v.playing), bufferAheadStrategy(() => (legacyRef.current ? null : v.buffer), 6)]);

  useEffect(() => {
    const id = setInterval(() => {
      for (const v of videos.current) {
        if (v.playing) v.buffer = Math.max(0, v.buffer - 0.1);
        const p = priorityOf(v);
        if (!v.task && v.buffer < TARGET) {
          const task = new ChunkTask(`${v.id}#${++seq.current}`, () => {
            v.buffer = Math.min(30, v.buffer + CHUNK);
            v.downloaded += CHUNK;
          });
          v.task = task;
          queue.enqueue(task, p).then(
            () => (v.task = null),
            () => (v.task = null),
          );
        } else if (v.task && !v.task.running) {
          queue.updatePriority(v.task, p);
        }
      }
      force((x) => x + 1);
    }, 100);
    return () => {
      clearInterval(id);
      scheduler.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const running = scheduler.running;
  const snapshot = queue.snapshot();
  const nameOf = (taskId: string) => videos.current.find((v) => taskId.startsWith(v.id + '#'))?.name ?? taskId;

  return (
    <div className='page dq-demo'>
      <h1>Một suất tải cho cả trang</h1>
      <p className='hint'>
        Mọi video dùng chung một hàng đợi và chỉ một lượt tải chạy mỗi lúc. Ưu tiên = đang phát (1) + buffer dưới 6 giây (1). Đạt mức 2 là "gấp": huỷ lượt đang chạy để chen ngang.
      </p>
      <div className='toolbar'>
        <label className='switch'>
          <input type='checkbox' checked={legacyBug} onChange={(e) => setLegacyBug(e.target.checked)} /> Bản build cũ: chiến lược buffer không bao giờ nhận dữ liệu, luôn cho 1
        </label>
        <button className='btn' onClick={clear}>
          Xoá log
        </button>
      </div>
      <div className='split'>
        <div>
          <div className='dq-grid'>
            {videos.current.map((v) => {
              const p = priorityOf(v);
              const isRunning = running?.id.startsWith(v.id + '#');
              return (
                <div key={v.id} className={`card dq-video${isRunning ? ' dq-running' : ''}`}>
                  <div className='dq-head'>
                    <b>{v.name}</b>
                    <button
                      className={`btn${v.playing ? ' primary' : ''}`}
                      onClick={() => {
                        v.playing = !v.playing;
                        force((x) => x + 1);
                      }}
                    >
                      {v.playing ? 'Đang phát' : 'Phát'}
                    </button>
                  </div>
                  <div className='dq-bar'>
                    <div style={{ width: `${(Math.min(v.buffer, 20) / 20) * 100}%` }} className={v.buffer < 6 ? 'dq-low' : undefined} />
                  </div>
                  <span className='muted'>
                    buffer {v.buffer.toFixed(1)} s · ưu tiên <b className={p >= 2 ? 'warn' : undefined}>{p}</b>
                    {isRunning ? ' · đang tải' : v.task ? ' · đang xếp hàng' : ''}
                  </span>
                </div>
              );
            })}
          </div>
          <div className='stats'>
            <Stat label='đang tải' value={running ? nameOf(running.id) : '—'} />
            <Stat label='trong hàng' value={queue.length} />
          </div>
          <table className='dq-table'>
            <thead>
              <tr>
                <th>Xô ưu tiên</th>
                <th>Thứ tự trong xô (vào trước ra trước)</th>
              </tr>
            </thead>
            <tbody>
              {snapshot.length === 0 && (
                <tr>
                  <td colSpan={2} className='muted'>
                    hàng rỗng
                  </td>
                </tr>
              )}
              {snapshot.map((b) => (
                <tr key={b.priority}>
                  <td>{b.priority}</td>
                  <td>{b.ids.map(nameOf).join(' → ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className='hint'>Thử bấm phát hai video cùng lúc khi cả hai đều ít buffer: hai tác vụ cùng "gấp" huỷ nhau liên tục và không lượt nào tải xong. Bật lỗi của bản build cũ thì chỉ cần phát hai video là đủ, vì buffer bao nhiêu cũng bị coi là thiếu.</p>
        </div>
        <div className='sticky'>
          <Log lines={lines} />
        </div>
      </div>
    </div>
  );
}
