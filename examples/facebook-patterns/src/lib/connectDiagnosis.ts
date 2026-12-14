/**
 * Viết lại ý tưởng của `IrisSubscribeChecker` (facebook.com, kênh MQTT của Messenger): sau mỗi lần kết
 * nối, máy khách phải làm hai việc theo đúng thứ tự: đăng ký topic nhận tin (`/t_ms`), rồi mới gửi yêu
 * cầu tạo/đồng bộ phiên (`/messenger_sync_create_queue` hoặc `/messenger_sync_get_diffs`). Lớp này không
 * sửa gì cả, chỉ đứng xem và đếm lỗi để biết máy khách hỏng ở bước nào:
 * - kết nối xong → xoá cờ, hẹn giờ 8 giây;
 * - đã đăng ký rồi mới gửi yêu cầu phiên → đúng thứ tự, huỷ hẹn giờ, không đếm gì;
 * - hết 8 giây mà chưa gửi yêu cầu phiên → đếm "không có phiên" (tách riêng lần kết nối đầu tiên), kèm
 *   hai đếm phụ: có/không có nơi cung cấp dữ liệu, có/không có đăng ký topic;
 * - hết 8 giây mà chưa đăng ký topic → đếm "không đăng ký topic";
 * - có cả hai nhưng gửi yêu cầu phiên TRƯỚC khi đăng ký → đếm "phiên trước đăng ký";
 * - kết nối hỏng, mất kết nối hoặc tắt theo dõi → huỷ hẹn giờ;
 * - trên các tên miền di động thì mặc định tắt.
 * Khác bản gốc: tên topic, thời gian và bộ hẹn giờ truyền vào được; trả về các đếm cho demo.
 */

export interface ConnectDiagnosisOptions {
  /** có nơi cung cấp dữ liệu đồng bộ hay không (bản gốc truyền vào một hàm) */
  hasProvider: () => boolean;
  count: (name: string) => void;
  timeoutMs?: number;
  subscribeTopic?: string;
  sessionTopics?: string[];
  hostname?: string;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (id: unknown) => void;
}

export const MOBILE_HOSTS = ['m.facebook.com', 'mobile.facebook.com', 'mtouch.facebook.com'];

export class ConnectDiagnosis {
  private subscribed = false;
  private sessionSent = false;
  private inOrder = false;
  private enabled = true;
  private connections = 0;
  private timer: unknown = null;
  private readonly timeoutMs: number;
  private readonly subscribeTopic: string;
  private readonly sessionTopics: string[];
  private readonly setTimer: (fn: () => void, ms: number) => unknown;
  private readonly clearTimer: (id: unknown) => void;
  private readonly opts: ConnectDiagnosisOptions;

  constructor(opts: ConnectDiagnosisOptions) {
    this.opts = opts;
    this.timeoutMs = opts.timeoutMs ?? 8000;
    this.subscribeTopic = opts.subscribeTopic ?? '/t_ms';
    this.sessionTopics = opts.sessionTopics ?? ['/messenger_sync_get_diffs', '/messenger_sync_create_queue'];
    this.setTimer = opts.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer = opts.clearTimer ?? ((id) => clearTimeout(id as ReturnType<typeof setTimeout>));
    if (opts.hostname !== undefined && MOBILE_HOSTS.includes(opts.hostname)) this.enabled = false;
  }

  start(): void {
    this.enabled = true;
  }

  stop(): void {
    this.enabled = false;
    this.cancel();
  }

  onConnected(): void {
    this.connections++;
    this.cancel();
    this.subscribed = false;
    this.sessionSent = false;
    this.inOrder = false;
    if (this.enabled) this.timer = this.setTimer(() => this.check(), this.timeoutMs);
  }

  onConnectFailure(): void {
    this.cancel();
  }

  onConnectionLost(): void {
    this.cancel();
  }

  onSubscribe(topic: string): void {
    if (topic === this.subscribeTopic) this.subscribed = true;
  }

  onPublish(topic: string): void {
    if (!this.sessionTopics.includes(topic)) return;
    this.sessionSent = true;
    if (this.subscribed) {
      this.inOrder = true;
      this.cancel();
    }
  }

  get pending(): boolean {
    return this.timer !== null;
  }

  private cancel(): void {
    if (this.timer !== null) {
      this.clearTimer(this.timer);
      this.timer = null;
    }
  }

  private check(): void {
    this.timer = null;
    const { count, hasProvider } = this.opts;
    if (!this.sessionSent) {
      const name = this.connections === 1 ? 'no_session_initial_connect' : 'no_session';
      count(name);
      count(name + (hasProvider() ? '.with_provider' : '.without_provider'));
      count(name + (this.subscribed ? '.with_topic_subscribe' : '.without_topic_subscribe'));
    }
    if (!this.subscribed) count('no_topic_subscribe');
    if (this.subscribed && this.sessionSent && !this.inOrder) count('session_before_topic_subscribe');
  }
}
