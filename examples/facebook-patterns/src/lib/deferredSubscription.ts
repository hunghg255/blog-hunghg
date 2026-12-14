/**
 * Đăng ký nhận tin realtime khi kết nối còn chưa sẵn:
 * - subscribe trả handle ngay lập tức, việc tải thư viện và mở luồng diễn ra phía sau;
 * - chọn đường truyền theo chủ đề: chủ đề nằm trong danh sách cho phép đi luồng request riêng,
 *   còn lại đi kênh pub/sub chung;
 * - unsubscribe gọi trước khi kết nối xong vẫn đúng: chờ xong rồi huỷ ngay, và từ lúc gọi
 *   không còn chuyển tin nào cho listener;
 * - trạng thái luồng (được nhận, bị từ chối, đang chạy, tạm dừng, đã đóng) đổi sang tên của ứng dụng.
 * Ý tưởng từ SkywalkerManager của Facebook. Đây là bản viết lại, không phải mã của Meta.
 */

export type Transport = 'stream' | 'pubsub';
export type StreamStatus = 'accepted' | 'rejected' | 'started' | 'paused' | 'closed';
export type LifecycleEvent = 'onCreated' | 'onReject' | 'onActive' | 'onPause' | 'onTerminate';

export const LIFECYCLE: Record<StreamStatus, LifecycleEvent> = {
  accepted: 'onCreated',
  rejected: 'onReject',
  started: 'onActive',
  paused: 'onPause',
  closed: 'onTerminate',
};

export interface Message {
  topic: string;
  payload: unknown;
}

/** Một kết nối đã mở xong, phía đường truyền cụ thể trả về. */
export interface Connection {
  cancel(): void | Promise<void>;
}

export interface TransportClient {
  open(topic: string, onMessage: (m: Message) => void, onStatus: (s: StreamStatus) => void): Promise<Connection>;
}

export interface HubConfig {
  /** Chủ đề nào đi luồng request riêng. */
  routeOf(topic: string): Transport;
  /** Tải client cho mỗi đường truyền, chỉ gọi một lần mỗi loại. */
  load: Record<Transport, () => Promise<TransportClient>>;
}

export interface SubscribeOptions {
  onLifecycle?(e: LifecycleEvent): void;
  onSubscribed?(): void;
  onUnsubscribed?(): void;
  /** Lỗi khi tải client hay mở luồng. */
  onError?(e: unknown): void;
}

export interface SubscriptionHandle {
  readonly topic: string;
  readonly transport: Transport;
  isUnsubscribed(): boolean;
  /** Xong khi luồng thật đã huỷ (hoặc khi nó chưa từng mở được). */
  unsubscribe(): Promise<void>;
}

export function createSubscriptionHub(config: HubConfig) {
  // Nhớ promise chứ không chỉ kết quả: hai lần subscribe liền nhau dùng chung một lần tải.
  const clients = new Map<Transport, Promise<TransportClient>>();
  const live = new Set<SubscriptionHandle>();

  const client = (t: Transport) => {
    let p = clients.get(t);
    if (!p) {
      p = config.load[t]();
      // Tải lỗi thì quên đi để lần sau thử lại.
      p.catch(() => clients.delete(t));
      clients.set(t, p);
    }
    return p;
  };

  function subscribe(topic: string, onMessage: (m: Message) => void, opts: SubscribeOptions = {}): SubscriptionHandle {
    const transport = config.routeOf(topic);
    let unsubscribed = false;

    const connection = client(transport).then((c) =>
      c.open(
        topic,
        (m) => {
          // Cổng chặn: sau unsubscribe không chuyển tin nữa, dù luồng chưa kịp đóng.
          if (!unsubscribed) onMessage(m);
        },
        (s) => opts.onLifecycle?.(LIFECYCLE[s]),
      ),
    );

    connection.then(
      () => {
        // Đã unsubscribe trong lúc chờ: chính unsubscribe đang chờ promise này để huỷ.
        if (!unsubscribed) opts.onSubscribed?.();
      },
      (e: unknown) => {
        live.delete(handle);
        opts.onError?.(e);
      },
    );

    // Không dùng this trong handle: tách method ra (const { unsubscribe } = h) vẫn chạy.
    const handle: SubscriptionHandle = {
      topic,
      transport,
      isUnsubscribed: () => unsubscribed,
      unsubscribe: async () => {
        if (unsubscribed) return;
        unsubscribed = true;
        live.delete(handle);
        try {
          const conn = await connection;
          await conn.cancel();
        } catch {
          // Mở luồng lỗi thì không có gì để huỷ.
        }
        opts.onUnsubscribed?.();
      },
    };
    live.add(handle);
    return handle;
  }

  return {
    subscribe,
    /** Liệt kê mọi đăng ký còn sống, ở cả hai đường truyền. */
    list: () => [...live],
    transportOf: (topic: string) => config.routeOf(topic),
  };
}
