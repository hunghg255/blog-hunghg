/**
 * Viết lại ý tưởng của `DockTabsViewportCalculator` + hai file tiện ích đi kèm (facebook.com): thanh
 * dock ở đáy màn hình chứa các tab chat nhỏ và một nhóm "cuộc trò chuyện ghim". Bề rộng còn trống được
 * tính một lần rồi chia cho hai nhóm theo luật ưu tiên:
 * - bề rộng tổng = bề rộng cửa sổ (không tính thanh cuộn) − phần bị thanh cố định hai bên chiếm − lề 50
 *   − nút danh sách bạn bè − nút của nhân viên − khoảng 35; không bao giờ âm;
 * - bề rộng nút nhân viên chỉ tăng, không giảm (lấy max từ trước tới giờ), để dock không nhảy qua lại
 *   khi nút đó co giãn;
 * - không có tab ghim → chat lấy hết; không có tab chat → ghim lấy hết; không đủ chỗ cho tab chat đầu
 *   tiên, hoặc phần còn lại không đủ cho tab ghim đầu tiên → chat lấy hết; còn lại thì ghim lấy vừa đủ
 *   một tab ghim mở to cộng nút chọn, chat lấy phần còn lại;
 * - đang toàn màn hình thì không tính (phép đo lúc đó vô nghĩa), chỉ nhớ là "cần tính lại", và tính
 *   ở lượt sau khi thoát toàn màn hình.
 * Khác bản gốc: không đọc DOM (phép đo được truyền vào), không dùng Arbiter/DataStore; phần
 * `Math.max` thừa ở bước chia được bỏ (điều kiện phía trên đã bảo đảm nó không đổi kết quả).
 */

export const DOCK_MARGIN = 50;
export const DOCK_GAP = 35;

/** tab chat: rộng 284, cách nhau 9 */
export const CHAT_TAB_WIDTH = 284;
export const TAB_SPACING = 9;
export const CHAT_TAB_SLOT = CHAT_TAB_WIDTH + TAB_SPACING;
export const MIN_FIRST_CHAT = CHAT_TAB_SLOT + 1;

/** tab ghim: mở to 496, thu nhỏ 210, cộng khoảng cách 9 và viền 2; nút chọn rộng 52 */
export const PINNED_RAISED = 496 + TAB_SPACING + 2;
export const PINNED_LOWERED = 210 + TAB_SPACING + 2;
export const PINNED_SELECTOR = 52;
export const MIN_FIRST_PINNED = PINNED_RAISED + PINNED_SELECTOR;

export interface DockMetrics {
  /** bề rộng cửa sổ không tính thanh cuộn */
  viewportWidth: number;
  /** phần bị thanh cố định trái/phải chiếm */
  boundsLeft: number;
  boundsRight: number;
  /** nút danh sách bạn bè ở góc dock */
  buddyNubWidth: number;
  /** các nút khác trong dock (bản gốc gọi là nút của nhân viên) */
  employeeNubWidth: number;
}

export interface DockSplit {
  chat: number;
  pinned: number;
}

export function totalDockWidth(m: DockMetrics, maxEmployeeNub: number): number {
  const w = m.viewportWidth - (m.boundsLeft + m.boundsRight) - DOCK_MARGIN - m.buddyNubWidth - maxEmployeeNub - DOCK_GAP;
  return Math.max(w, 0);
}

export function splitDockWidth(total: number, chatTabs: number, pinnedTabs: number): DockSplit {
  const allChat = { chat: total, pinned: 0 };
  if (pinnedTabs === 0) return allChat;
  if (chatTabs === 0) return { chat: 0, pinned: total };
  if (total <= MIN_FIRST_CHAT) return allChat;
  if (total - MIN_FIRST_CHAT < MIN_FIRST_PINNED) return allChat;
  return { chat: total - MIN_FIRST_PINNED, pinned: MIN_FIRST_PINNED };
}

/** số tab chat vừa với một bề rộng */
export function chatTabsThatFit(width: number): number {
  return Math.max(0, Math.floor(width / CHAT_TAB_SLOT));
}

export interface DockViewportOptions {
  measure: () => DockMetrics;
  onChange: (split: DockSplit, total: number) => void;
  /** chạy ở lượt sau; mặc định setTimeout 0 (bản gốc dùng setImmediate) */
  defer?: (fn: () => void) => void;
}

export class DockViewport {
  private total = 0;
  private maxEmployee = 0;
  private chatTabs = 0;
  private pinnedTabs = 0;
  private fullScreen = false;
  private dirty = false;
  private readonly defer: (fn: () => void) => void;
  private readonly opts: DockViewportOptions;

  constructor(opts: DockViewportOptions) {
    this.opts = opts;
    this.defer = opts.defer ?? ((fn) => void setTimeout(fn, 0));
    this.recalcTotal();
  }

  /** gọi khi cửa sổ đổi kích thước, dock đổi kích thước, hoặc sidebar vừa khởi tạo */
  resize(): void {
    if (this.fullScreen) {
      this.dirty = true;
      return;
    }
    this.recalcTotal();
    this.emit();
  }

  setFullScreen(on: boolean): void {
    this.fullScreen = on;
    if (on) {
      this.dirty = false;
      return;
    }
    if (this.dirty) {
      this.dirty = false;
      this.defer(() => this.resize());
    }
  }

  /** số tab đổi thì chỉ chia lại, không đo lại cửa sổ */
  setTabs(chatTabs: number, pinnedTabs: number): void {
    this.chatTabs = chatTabs;
    this.pinnedTabs = pinnedTabs;
    this.emit();
  }

  get totalWidth(): number {
    return this.total;
  }

  get split(): DockSplit {
    return splitDockWidth(this.total, this.chatTabs, this.pinnedTabs);
  }

  private recalcTotal(): void {
    const m = this.opts.measure();
    this.maxEmployee = Math.max(this.maxEmployee, m.employeeNubWidth);
    this.total = totalDockWidth(m, this.maxEmployee);
  }

  private emit(): void {
    this.opts.onChange(this.split, this.total);
  }
}
