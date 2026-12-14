import { useEffect, useRef, useState } from 'react';
import { openRetryingStream, RequestStreamSocket, RESPONSE_TOPIC, byteLength, type Batch, type Frame, type Transport } from '../lib/requestStreams';
import { Log, Stat, useLog } from './shared';
import './RequestStreamsDemo.css';

/** Máy chủ MQTT giả: có công tắc mạng, độ trễ, tỉ lệ gửi hỏng. */
class FakeMqtt implements Transport {
  connected = true;
  latency = 150;
  failRate = 0;
  rejectRate = 0.2;
  private stateCbs: ((c: boolean) => void)[] = [];
  private subs = new Map<string, (p: string) => void>();
  onPublish: (batch: Batch, bytes: number) => void = () => {};

  isConnected() {
    return this.connected;
  }
  onStateChange(cb: (c: boolean) => void) {
    this.stateCbs.push(cb);
  }
  subscribe(topic: string, cb: (p: string) => void) {
    this.subs.set(topic, cb);
  }
  setConnected(c: boolean) {
    this.connected = c;
    this.stateCbs.forEach((cb) => cb(c));
  }
  async publish(_topic: string, payload: string) {
    await new Promise((r) => setTimeout(r, this.latency));
    if (Math.random() < this.failRate) throw new Error('PUBACK không về');
    const batch = JSON.parse(payload) as Batch;
    this.onPublish(batch, byteLength(payload));
    // Máy chủ trả lời theo từng luồng, mỗi lô về chỉ chứa khung của một luồng.
    const byStream = new Map<number, Frame[]>();
    for (const f of batch.frames) {
      const out: Frame[] = byStream.get(f.streamId) ?? [];
      if (f.type === 'request') out.push({ type: 'data', streamId: f.streamId, data: `đã đăng ký ${JSON.stringify(f.body)}` });
      if (f.type === 'data' && f.shouldAck && f.dataId != null) {
        const accepted = Math.random() >= this.rejectRate;
        out.push({ type: 'ack', streamId: f.streamId, dataId: f.dataId, success: accepted, code: accepted ? undefined : 'landed_but_not_accepted' });
      }
      if (out.length) byStream.set(f.streamId, out);
    }
    setTimeout(() => {
      if (!this.connected) return;
      byStream.forEach((frames) => this.subs.get(RESPONSE_TOPIC)?.(JSON.stringify({ id: null, frames })));
    }, this.latency);
  }
}

const TOPICS = ['tin nhắn', 'đang gõ', 'trạng thái online'];

export default function RequestStreamsDemo() {
  const mqttRef = useRef<FakeMqtt | null>(null);
  const socketRef = useRef<RequestStreamSocket | null>(null);
  const streamsRef = useRef<{ id: number; topic: string; close: () => void }[]>([]);
  const { lines, add, clear } = useLog(60);
  const [connected, setConnected] = useState(true);
  const [failRate, setFailRate] = useState(0);
  const [maxBytes, setMaxBytes] = useState(400);
  const [stats, setStats] = useState({ queued: 0, streams: 0, acks: 0, batches: 0, biggest: 0 });
  const [streamIds, setStreamIds] = useState<{ id: number; topic: string }[]>([]);

  useEffect(() => {
    const mqtt = new FakeMqtt();
    mqttRef.current = mqtt;
    // Đổi giới hạn lô là dựng lại cả kết nối giả, nên đưa công tắc về mặc định.
    setConnected(true);
    setFailRate(0);
    let biggest = 0;
    mqtt.onPublish = (batch, bytes) => {
      biggest = Math.max(biggest, bytes);
      add(`lô #${batch.id}: ${batch.frames.length} khung, ${bytes} byte`, 'muted');
    };
    const socket = new RequestStreamSocket(mqtt, { maxBytes, ackTimeoutMs: 5000, log: (m) => add(m, 'warn') });
    socketRef.current = socket;
    streamsRef.current = [];
    setStreamIds([]);
    const timer = setInterval(() => {
      setStats({ queued: socket.queued, streams: socket.streamCount, acks: socket.pendingAcks, batches: socket.published, biggest });
    }, 200);
    return () => {
      clearInterval(timer);
      streamsRef.current.forEach((s) => s.close());
    };
  }, [maxBytes, add]);

  const open = (topic: string) => {
    const socket = socketRef.current;
    if (!socket) return;
    const s = openRetryingStream(socket, { topic }, {
      retriesAllowed: 3,
      defaultDelayMs: 1000,
      onBatch: (b) => {
        for (const f of b.frames) {
          if (f.type === 'data') add(`[${topic}] ${String(f.data)}`, 'ok');
          if (f.type === 'status') add(`[${topic}] trạng thái ${f.status}${f.shouldRetry ? ', sẽ thử lại' : ''}`, 'warn');
        }
      },
      onGiveUp: (why) => {
        add(`[${topic}] bỏ luồng: ${why}`, 'err');
        streamsRef.current = streamsRef.current.filter((x) => x.id !== s.id);
        setStreamIds(streamsRef.current.map(({ id, topic: t }) => ({ id, topic: t })));
      },
    });
    streamsRef.current.push({ id: s.id, topic, close: s.close });
    setStreamIds(streamsRef.current.map(({ id, topic: t }) => ({ id, topic: t })));
  };

  const sendWithAck = async (id: number, topic: string, size = 20) => {
    const socket = socketRef.current;
    if (!socket) return;
    try {
      const ok = await socket.amendWithAck(id, 'a'.repeat(size));
      add(`[${topic}] xác nhận: ${ok ? 'đã nhận' : 'tới nơi nhưng không chấp nhận'}`, ok ? 'ok' : 'warn');
    } catch (e) {
      add(`[${topic}] không tới: ${String(e)}`, 'err');
    }
  };

  const burst = () => {
    const first = streamsRef.current[0];
    if (!first) return add('mở một luồng trước đã', 'warn');
    for (let i = 0; i < 12; i++) void sendWithAck(first.id, first.topic, 60);
  };

  const toggleNet = (c: boolean) => {
    setConnected(c);
    mqttRef.current?.setConnected(c);
    add(c ? 'có mạng lại: xả hàng đợi' : 'mất mạng: khung nằm lại hàng đợi, các luồng tự xếp lịch đăng ký lại', c ? 'ok' : 'warn');
  };

  return (
    <div className='page rsd-demo'>
      <h1>Nhiều luồng yêu cầu chung một kết nối MQTT</h1>
      <p className='hint'>
        Mở vài luồng, gửi dữ liệu cần xác nhận, rồi tắt mạng và gửi tiếp: khung nằm trong hàng đợi, có mạng lại thì gửi hết trong một lô. Giới hạn
        lô ở đây nhỏ (thay cho 511 KiB) để thấy lô bị chia đôi.
      </p>
      <div className='toolbar'>
        {TOPICS.map((t) => (
          <button key={t} className='btn' onClick={() => open(t)}>
            Mở luồng "{t}"
          </button>
        ))}
      </div>
      <div className='toolbar'>
        <label className='switch'>
          <input type='checkbox' checked={connected} onChange={(e) => toggleNet(e.target.checked)} /> có mạng
        </label>
        <label>
          gửi hỏng{' '}
          <select
            value={failRate}
            onChange={(e) => {
              const v = Number(e.target.value);
              setFailRate(v);
              if (mqttRef.current) mqttRef.current.failRate = v;
            }}
          >
            <option value={0}>0%</option>
            <option value={0.3}>30%</option>
            <option value={1}>100%</option>
          </select>
        </label>
        <label>
          lô tối đa{' '}
          <select value={maxBytes} onChange={(e) => setMaxBytes(Number(e.target.value))}>
            <option value={400}>400 byte</option>
            <option value={1200}>1200 byte</option>
            <option value={100}>100 byte (khung đơn cũng quá to)</option>
          </select>
        </label>
        <button className='btn' onClick={burst}>
          Gửi dồn 12 khung
        </button>
        <button className='btn' onClick={clear}>
          Xoá log
        </button>
      </div>
      <ul className='rsd-streams'>
        {streamIds.length === 0 && <li className='muted'>Chưa có luồng nào.</li>}
        {streamIds.map((s) => (
          <li key={s.id}>
            <span>
              #{s.id} {s.topic}
            </span>
            <button className='btn' onClick={() => void sendWithAck(s.id, s.topic)}>
              Gửi, chờ xác nhận
            </button>
            <button className='btn' onClick={() => streamsRef.current.find((x) => x.id === s.id)?.close()}>
              Huỷ
            </button>
          </li>
        ))}
      </ul>
      <div className='stats'>
        <Stat label='khung trong hàng đợi' value={stats.queued} />
        <Stat label='luồng đang mở' value={stats.streams} />
        <Stat label='đang chờ xác nhận' value={stats.acks} />
        <Stat label='lô đã gửi' value={stats.batches} />
        <Stat label='lô to nhất (byte)' value={stats.biggest} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
