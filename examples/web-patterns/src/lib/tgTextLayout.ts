/**
 * Tính bố cục chữ tách khỏi việc đưa nó lên màn hình. Phần tính không đụng DOM nên chạy được trong worker; phần áp dụng
 * chỉ vẽ những con số đã có. Theo ý tưởng asyncLayout của TextNode trong Telegram iOS. Viết lại từ đầu.
 */
export interface LayoutInput {
  text: string;
  font: string;
  lineHeight: number;
  maxWidth: number;
}

/** Dữ liệu thuần: gửi qua postMessage được, và không bao giờ bị sửa sau khi tính xong. */
export interface TextLayout extends LayoutInput {
  lines: string[];
  width: number;
  height: number;
}

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const same = (a: LayoutInput, b: LayoutInput) =>
  a.text === b.text && a.font === b.font && a.maxWidth === b.maxWidth && a.lineHeight === b.lineHeight;

/** previous: bố cục đang dùng. Đầu vào y hệt thì trả lại chính nó, không tính gì. */
export function layoutText(ctx: Context, input: LayoutInput, previous?: TextLayout): TextLayout {
  if (previous && same(previous, input)) return previous;
  ctx.font = input.font;
  const space = ctx.measureText(' ').width;
  const lines: string[] = [];
  let widest = 0;
  for (const paragraph of input.text.split('\n')) {
    let line = '';
    let lineWidth = 0;
    for (const word of paragraph.split(' ')) {
      const wordWidth = ctx.measureText(word).width;
      if (line && lineWidth + space + wordWidth > input.maxWidth) {
        lines.push(line);
        widest = Math.max(widest, lineWidth);
        line = word;
        lineWidth = wordWidth;
      } else {
        lineWidth += (line ? space : 0) + wordWidth;
        line = line ? `${line} ${word}` : word;
      }
    }
    lines.push(line);
    widest = Math.max(widest, lineWidth);
  }
  return { ...input, lines, width: Math.ceil(widest), height: lines.length * input.lineHeight };
}

/** Phần chạy trên luồng chính: chỉ còn vẽ từng dòng ở toạ độ có sẵn. */
export function drawLayout(ctx: Context, layout: TextLayout, x: number, y: number) {
  ctx.font = layout.font;
  ctx.textBaseline = 'middle';
  layout.lines.forEach((line, i) => ctx.fillText(line, x, y + (i + 0.5) * layout.lineHeight));
}

/** Gọi worker và luôn lấy kết quả mới nhất: đổi bề rộng ba lần liên tiếp thì hai lần đầu bị bỏ. */
export class LayoutQueue {
  private worker = new Worker(new URL('./tgTextLayout.worker.ts', import.meta.url), { type: 'module' });
  private latest = 0;

  compute(inputs: LayoutInput[]) {
    const job = ++this.latest;
    return new Promise<TextLayout[] | undefined>((resolve, reject) => {
      const onMessage = ({ data }: MessageEvent<{ job: number; layouts: TextLayout[] }>) => {
        if (data.job !== job) return;
        this.worker.removeEventListener('message', onMessage);
        resolve(job === this.latest ? data.layouts : undefined);
      };
      this.worker.addEventListener('message', onMessage);
      this.worker.addEventListener('error', (event) => reject(new Error(event.message)), { once: true });
      this.worker.postMessage({ job, inputs });
    });
  }

  close() {
    this.worker.terminate();
  }
}
