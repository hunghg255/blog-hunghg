/**
 * Nối thẳng hai Web Worker bằng MessageChannel để dữ liệu không đi vòng qua luồng chính, theo cách
 * Telegram Web A nối worker giải mã sticker với worker vẽ WebGPU (lib/gpuCanvas). Viết lại từ đầu,
 * thêm phần "bên nhận báo đã xong" để bên gửi không đổ khung nhanh hơn mức bên kia kịp vẽ.
 */
export interface FrameMessage {
  kind: 'frame';
  index: number;
  sentAt: number;
  pixels: ArrayBuffer;
}
interface AckMessage {
  kind: 'ack';
}

/** Phần của MessagePort mà hai hàm dưới cần: Worker, MessagePort và port giả trong test đều hợp. */
export interface PortLike {
  postMessage(message: unknown, transfer: Transferable[]): void;
  onmessage: ((event: MessageEvent) => void) | null;
}

/** Bên gửi: tối đa `maxInFlight` khung chưa được xác nhận. Quá mức thì bỏ khung, không xếp hàng. */
export function createFrameSender(port: PortLike, maxInFlight = 2) {
  let inFlight = 0;
  let dropped = 0;
  port.onmessage = (event: MessageEvent<AckMessage>) => {
    if (event.data.kind === 'ack') inFlight = Math.max(0, inFlight - 1);
  };
  return {
    /** Trả về false nếu bên kia còn bận. Gửi xong thì `pixels` ở phía này rỗng, vì bộ nhớ đã được chuyển đi. */
    send(index: number, pixels: ArrayBuffer, sentAt: number) {
      if (inFlight >= maxInFlight) {
        dropped++;
        return false;
      }
      inFlight++;
      const message: FrameMessage = { kind: 'frame', index, sentAt, pixels };
      port.postMessage(message, [pixels]);
      return true;
    },
    canSend: () => inFlight < maxInFlight,
    stats: () => ({ inFlight, dropped }),
  };
}

/** Bên nhận: vẽ xong mới xác nhận, kể cả khi vẽ lỗi, nếu không bên gửi sẽ đứng luôn. */
export function createFrameReceiver(port: PortLike, draw: (frame: FrameMessage) => void) {
  port.onmessage = (event: MessageEvent<FrameMessage>) => {
    if (event.data.kind !== 'frame') return;
    try {
      draw(event.data);
    } finally {
      const ack: AckMessage = { kind: 'ack' };
      port.postMessage(ack, []);
    }
  };
}

/** Trao cho mỗi worker một đầu của kênh. Sau dòng này luồng chính không còn đứng giữa. */
export function connectWorkers(producer: Worker, consumer: Worker) {
  const { port1, port2 } = new MessageChannel();
  producer.postMessage({ kind: 'connect', port: port1 }, [port1]);
  consumer.postMessage({ kind: 'connect', port: port2 }, [port2]);
}
