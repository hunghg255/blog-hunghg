/**
 * Chia phần chiều rộng còn dư của bảng cho các cột theo `flexGrow`, có nhóm cột lồng nhau.
 *
 * - Mỗi cột có `width` cố định. Phần dư = chiều rộng khung − tổng `width` (không âm: bảng
 *   rộng hơn khung thì không co, thanh cuộn ngang lo phần đó).
 * - Chia bằng "nồi còn lại": cột thứ i nhận floor(flexGrow_i / tổngFlexCònLại × phầnDưCònLại),
 *   rồi trừ cả hai khỏi nồi. Cột flex cuối nhận đúng phần còn lại, nên tổng luôn khớp tới từng
 *   pixel mà không cần bước sửa sai làm tròn.
 * - Nhóm cột: flexGrow của nhóm = flexGrow riêng của nhóm + flexGrow các cột con. Nhóm nhận phần
 *   dư như một cột, rồi phần dư đó được chia tiếp cho các cột con theo flexGrow của con.
 *
 * `groupFlex: 'facebook'` giữ đúng hành vi bản gốc: nếu flex nằm ở chính nhóm còn các con đều
 * flexGrow 0, phần dư của nhóm bị mất ở các cột con (con không giãn, tổng các cột con nhỏ hơn
 * chiều rộng nhóm). `'byWidth'` (mặc định) chia phần đó cho con theo tỉ lệ chiều rộng.
 *
 * Ý tưởng từ FixedDataTableWidthHelper (FixedDataTable). Đây là bản viết lại, không phải mã gốc.
 */

export interface ColumnSpec {
  key: string;
  width: number;
  flexGrow?: number;
  /** Bản gốc có tính minWidth của nhóm nhưng không dùng tới. Ở đây cũng chỉ mang theo. */
  minWidth?: number;
  children?: ColumnSpec[];
}

export interface SizedColumn extends ColumnSpec {
  children?: SizedColumn[];
}

export interface AdjustOptions {
  groupFlex?: 'facebook' | 'byWidth';
}

/** Chiều rộng một cột hoặc nhóm: width của chính nó (nhóm thường là 0) + width các con. */
export function columnWidth(c: ColumnSpec): number {
  return (c.width || 0) + (c.children ?? []).reduce((s, ch) => s + (ch.width || 0), 0);
}

/** flexGrow của cột hoặc nhóm: flexGrow riêng + flexGrow các con (chỉ một tầng, như bản gốc). */
export function columnFlex(c: ColumnSpec): number {
  return (c.flexGrow || 0) + (c.children ?? []).reduce((s, ch) => s + (ch.flexGrow || 0), 0);
}

/**
 * Chia `extra` pixel cho các phần có trọng số `weights`. Phần tử trọng số 0 nhận 0.
 * Phần tử khác 0 cuối cùng nhận đúng phần còn lại (nếu `extra` là số nguyên).
 */
export function splitByWeights(weights: number[], extra: number): number[] {
  let poolWeight = weights.reduce((s, w) => s + w, 0);
  let pool = extra;
  return weights.map((w) => {
    if (w === 0 || poolWeight === 0) return 0;
    const share = Math.floor((w / poolWeight) * pool);
    poolWeight -= w;
    pool -= share;
    return share;
  });
}

function distribute(columns: ColumnSpec[], extra: number, opts: Required<AdjustOptions>): SizedColumn[] {
  const shares = splitByWeights(columns.map(columnFlex), extra);
  return columns.map((col, i) => {
    const out: SizedColumn = { ...col, width: columnWidth(col) + shares[i] };
    if (col.children?.length) {
      const kids = col.children;
      const kidFlex = kids.reduce((s, k) => s + (k.flexGrow || 0), 0);
      if (kidFlex === 0 && shares[i] > 0 && opts.groupFlex === 'byWidth') {
        // Flex nằm ở chính nhóm: chia phần dư cho con theo chiều rộng (bản gốc làm mất phần này).
        const parts = splitByWeights(
          kids.map((k) => k.width || 0),
          shares[i],
        );
        out.children = kids.map((k, j) => ({ ...k, width: (k.width || 0) + parts[j] }));
      } else {
        out.children = distribute(kids, shares[i], opts);
      }
    }
    return out;
  });
}

/**
 * Tính lại chiều rộng các cột cho khung rộng `available` pixel.
 * Trả về cây cột (nhóm giữ chiều rộng tổng) và danh sách phẳng các cột lá để vẽ.
 */
export function adjustColumnWidths(columns: ColumnSpec[], available: number, options: AdjustOptions = {}) {
  const opts: Required<AdjustOptions> = { groupFlex: options.groupFlex ?? 'byWidth' };
  const total = columns.reduce((s, c) => s + columnWidth(c), 0);
  const extra = Math.max(available - total, 0);
  const grouped = distribute(columns, extra, opts);
  const flattened: SizedColumn[] = [];
  for (const g of grouped) {
    if (g.children?.length) flattened.push(...g.children);
    else flattened.push(g);
  }
  return { grouped, flattened, extra };
}

/** Chia kiểu "mỗi cột làm tròn riêng", để so: tổng thường hụt vài pixel. */
export function naiveSplit(weights: number[], extra: number): number[] {
  const sum = weights.reduce((s, w) => s + w, 0);
  return weights.map((w) => (sum === 0 ? 0 : Math.floor((w / sum) * extra)));
}
