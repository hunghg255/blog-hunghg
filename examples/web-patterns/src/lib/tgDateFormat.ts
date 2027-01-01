/**
 * Định dạng giờ cho danh sách dài: dựng bộ định dạng một lần rồi dùng mãi. Theo ý tưởng cache hai tầng trong
 * util/localization/dateFormat.ts của Telegram Web A. Viết lại từ đầu, tầng kết quả để tuỳ chọn vì nó chỉ có lợi
 * khi format() đắt hơn việc dựng khoá.
 */
export class DateFormats {
  private formatters = new Map<string, Intl.DateTimeFormat>();
  private results = new Map<string, string>();
  private keepResults: number;
  /** số lần phải dựng Intl.DateTimeFormat thật */
  created = 0;

  /** keepResults: giữ bao nhiêu chuỗi kết quả, 0 là không giữ */
  constructor(keepResults = 0) {
    this.keepResults = keepResults;
  }

  /** Lấy một lần ở ngoài vòng lặp thì bên trong chỉ còn format(). */
  formatter(locale: string, options: Intl.DateTimeFormatOptions) {
    const key = keyOf(locale, options);
    let formatter = this.formatters.get(key);
    if (!formatter) {
      formatter = new Intl.DateTimeFormat(locale, options);
      this.formatters.set(key, formatter);
      this.created++;
    }
    return formatter;
  }

  format(locale: string, date: Date, options: Intl.DateTimeFormatOptions) {
    if (!this.keepResults) return this.formatter(locale, options).format(date);
    const key = `${date.getTime()}${keyOf(locale, options)}`;
    let text = this.results.get(key);
    if (text === undefined) {
      text = this.formatter(locale, options).format(date);
      // Map nhớ thứ tự thêm vào, nên phần tử đầu là phần tử cũ nhất
      if (this.results.size >= this.keepResults) this.results.delete(this.results.keys().next().value!);
      this.results.set(key, text);
    }
    return text;
  }

  /** Gọi khi đổi ngôn ngữ, đổi kiểu 12/24 giờ, hoặc máy đổi múi giờ: bộ định dạng giữ múi giờ lúc nó được dựng. */
  reset() {
    this.formatters.clear();
    this.results.clear();
  }
}

// { hour, minute } và { minute, hour } phải ra cùng một khoá
const keyOf = (locale: string, options: Intl.DateTimeFormatOptions) => {
  let key = locale;
  for (const name of Object.keys(options).sort()) key += `;${name}=${options[name as keyof Intl.DateTimeFormatOptions]}`;
  return key;
};
