import { getSortedBlogsData } from './blogs';

/**
 * Series bài viết: các bài có `series: <id>` + `seriesOrder: <số>` trong front matter
 * được gom lại thành một nhóm, sắp theo seriesOrder thay vì theo ngày.
 */

export type SeriesPart = { title: string; from: number; to: number };

export type SeriesInfo = {
  id: string;
  title: string;
  description: string;
  image: string;
  parts: SeriesPart[];
};

export const SERIES: Record<string, SeriesInfo> = {
  facebook: {
    id: 'facebook',
    title: 'Học từ mã nguồn Facebook',
    description:
      'Đọc bundle JavaScript của facebook.com, rút ra 295 kỹ thuật frontend và viết lại bằng React + TypeScript, mỗi bài có demo chạy ngay trong bài.',
    image: 'https://blog.hunghg.me/blogs/fb-series.png',
    parts: [
      { title: 'Mở đầu', from: 0, to: 0 },
      { title: 'Phần 1: hạ tầng chạy ngầm', from: 1, to: 8 },
      { title: 'Phần 2: giao diện và SPA', from: 9, to: 20 },
      { title: 'Phần 3: đi sâu vào bundle', from: 21, to: 37 },
      { title: 'Phần 4: Messenger và realtime', from: 38, to: 42 },
      { title: 'Phần 5: sản phẩm (composer, thanh toán, quảng cáo, Pages)', from: 43, to: 50 },
      { title: 'Phần 6: hạ tầng sâu', from: 51, to: 57 },
      { title: 'Phần 7: video và upload', from: 58, to: 62 },
      { title: 'Phần 8: thuật toán và cấu trúc dữ liệu', from: 63, to: 70 },
      { title: 'Phần 9: thời gian, chuỗi và URL', from: 71, to: 74 },
      { title: 'Phần 10: hạ tầng, bảo mật và hình học', from: 75, to: 82 },
      { title: 'Phần 11: kết nối và realtime', from: 83, to: 86 },
      { title: 'Phần 12: bên trong Relay', from: 87, to: 91 },
      { title: 'Phần 13: trình phát video', from: 92, to: 95 },
      { title: 'Phần 14: Messenger và văn bản', from: 96, to: 100 },
      { title: 'Phần 15: canvas, bản đồ và các bug kinh điển', from: 101, to: 105 },
      { title: 'Phần 16: chữ hai chiều, nén log, âm thanh và lịch rảnh', from: 106, to: 109 },
      { title: 'Phần 17: sticker, Hot Like, tự phát video, cuộn chuột và keyframes', from: 110, to: 115 },
      { title: 'Phần 18: mention, thời gian tương đối, cache, định dạng tin nhắn, khoá giữa tab và emoji', from: 116, to: 121 },
      { title: 'Phần 19: đang nhập, hàng đợi lưu khi tab ẩn, số rút gọn, chặn bão log, sắp xếp tự nhiên, đoán markdown', from: 122, to: 127 },
      { title: 'Phần 20: ảnh thu nhỏ video, phát hiện buffer, hàng đợi tải video, đồng hồ dùng chung, chỉ mục typeahead, gộp lời gọi và thử lại', from: 128, to: 133 },
      { title: 'Phần 21: phím tắt theo lớp, hashtag Unicode, sự kiện giữa các tab, ghép danh sách và thời lượng, clipboard, pool object và canvas', from: 134, to: 139 },
      { title: 'Phần 22: tương phản cao, theo dõi kích thước bằng iframe, textarea tự giãn, khung vùng chọn, tiến trình giả, lệnh xoá chữ theo grapheme', from: 140, to: 145 },
      { title: 'Phần 23: thứ tự Tab cho popover, Web Push, license DRM qua EME, dán HTML vào editor, một video nhiều chỗ, cache tải trước video', from: 146, to: 151 },
      { title: 'Phần 24: IntersectionObserver dự phòng, đường dẫn hướng video 360, nhiều luồng trên một kết nối MQTT, đọc URL an toàn, xoá chữ quanh thực thể, localStorage cho chắc', from: 152, to: 157 },
      { title: 'Phần 25: cache cho bảng cuộn dài, toán của carousel, menu nhảy tới vùng, áp lực ngược phía ghi, handle đăng ký trả ngay, bài đăng lạc quan', from: 158, to: 163 },
      { title: 'Phần 26: âm báo một lần cho nhiều tab, timer theo trang, đo thao tác theo kịch bản, tự đo mất log, tải bảng theo từng ô, hàng đợi tải ảnh', from: 164, to: 169 },
      { title: 'Phần 27: một bộ lắng nghe cho cả trang, đo độ trễ sự kiện, dựng URL có kiểu, gắn token chống CSRF, ngữ cảnh log theo DOM, định dạng ngày theo khoảng', from: 170, to: 175 },
      { title: 'Phần 28: sổ ghi thanh cố định khi cuộn, ghép Resource Timing với request, cài đặt hai bản có xác nhận, ngữ cảnh cho callback bất đồng bộ, cắt danh sách cho vừa thanh bên, số liệu phiên tìm kiếm', from: 176, to: 181 },
      { title: 'Phần 29: đọc marker JPEG để đoán ảnh 360, store có lịch sử quay lui và phát lại, ghi chú đo lường có kiểu với đối tượng rỗng, trạng thái giao diện ghi vào URL và đọc ngược, khoảng năm tháng ngày giữa hai ngày, chấm xanh online tự tắt đúng lúc', from: 182, to: 187 },
      { title: 'Phần 30: chuỗi hoạt ảnh bù độ trễ để không bị trôi, đại số của hàm easing, đổi mặt cười thành emoji đúng ranh giới và đúng lúc, thanh tua video giữ vị trí khi kéo, khoảng ngày có preset và kỳ so sánh, chạy hàm khi đủ nhiều sự kiện', from: 188, to: 193 },
      { title: 'Phần 31: đường dẫn theo dõi, đo độ trễ realtime, vùng chọn ngược, ảnh mã hoá, nhấp nháy tiêu đề và cây lá của khối chữ', from: 194, to: 199 },
      { title: 'Phần 32: gõ bằng bộ gõ, vùng chọn thành số, kho theo khoá, tín hiệu bằng ảnh, giấu địa chỉ link và bộ lọc tên miền', from: 200, to: 205 },
      { title: 'Phần 33: chia bề rộng dock chat, đổi khoá cây khối, đếm tương tác video, chẩn đoán MQTT, giữ chỗ đọc và khung xem ảnh', from: 206, to: 211 },
      { title: 'Phần 34: túi huỷ đăng ký, câu tìm kiếm có cấu trúc, lịch theo giờ, giờ trong ngày, danh sách bạn xếp hạng và con trỏ lật ảnh', from: 212, to: 217 },
      { title: 'Phần 35: một request nhiều phản hồi, góc nhìn ảnh 360, ghi style qua cssText, cầu postMessage có bản giả, module tải lười và cây đoạn thời gian', from: 218, to: 223 },
      { title: 'Phần 36: giờ địa phương rơi vào chỗ hở DST, xoá vùng trong cây khối, cửa sổ tua video trực tiếp, kiểm tra hiện ra khi cuộn, chọn đường khi dán và bộ đếm thời gian tự thân', from: 224, to: 229 },
      { title: 'Phần 37: menu chọn thoát khỏi khung cuộn, đường đi điều hướng và điểm bấm, chia cột bảng theo flexGrow, popup tự đổi kích thước, dirty bit cho từng hàng và thử lại trang API chia đôi limit', from: 230, to: 235 },
      { title: 'Phần 38: đồng hồ "x phút trước" hẹn đúng lần đổi chữ, cổng quyết định báo tin nhắn, chuỗi nguồn dự phòng cho request Relay, chính sách thử lại của Graph API, trang bình luận có cờ ẩn hiện và id cuộc trò chuyện có kiểu', from: 236, to: 241 },
      { title: 'Phần 39: số đỏ trên biểu tượng thông báo và lịch sử số đếm, so hai ảnh chụp danh sách bình luận, tìm trong cuộc trò chuyện với tin lính canh, cửa sổ cuộc gọi bắt tay bằng hai nonce, bộ chọn ngày điền dần và dàn phẳng interaction trace', from: 242, to: 247 },
      { title: 'Phần 40: log luồng đăng bài có video, tóm tắt cuộc gọi qua lần tải lại, timeout theo tốc độ khi gửi từng phần, đọc URL theo bảng kiểu của route, cổng chuyển dần sang endpoint mới và tìm emoji theo từ đồng nghĩa', from: 248, to: 253 },
      { title: 'Phần 41: tua lại trạng thái debug của video, lọc lỗi theo cửa sổ và gắn trọng số, video dự phòng khi tab không hoạt động, chọn số vạch trục cho nhãn không trùng, LRU xoá trong O(1) bằng số thế hệ và cắt chữ nhiều nút bằng tìm nhị phân', from: 254, to: 259 },
      { title: 'Phần 42: hồi sinh dấu đánh dấu trong payload server, chờ phần tử được gắn vào DOM, kiểm tra bất biến cây khối Draft.js, đếm khung rớt của animation, gộp sâu với chiến lược mảng và dispatcher đăng ký store tường minh', from: 260, to: 265 },
      { title: 'Phần 43: pool canvas WebGL có giới hạn, theo dõi nơi còn gọi code cũ, lệnh DOM gửi kèm response, bảng route sắp theo độ cụ thể, thay token không lặp dấu câu và khoá cache từ props', from: 266, to: 271 },
      { title: 'Phần 44: hai hàm so sâu, debounce chạy đầu, JSON-RPC hai chiều với iframe, cắt chữ không cắt đôi range, ô nhập mốc thời gian và hook state lưu localStorage', from: 272, to: 277 },
      { title: 'Phần 45: trộn bình luận theo giây video, video tự lặp có giới hạn, cập nhật chờ thread về, câu trả lời mẫu có ô điền, đổi store thành Promise và ghép hàm so sánh', from: 278, to: 283 },
      { title: 'Phần 46: kéo hay bấm theo ngưỡng, thời lượng không dùng tháng trung bình, xoay ảnh 360 theo cuộn, tên trong dòng đã thu hồi tin nhắn, mốc thời gian phụ đề và di chuyển khối trong cây Draft.js', from: 284, to: 289 },
      { title: 'Phần 47: EventEmitter khi đang phát, giờ hẹn theo múi giờ của tiệm, ô hạn dùng thẻ MM/YY, đọc trường JSON theo đường dẫn, so hai vùng nhắm quảng cáo và tự đọc chuỗi ISO 8601', from: 290, to: 295 },
      { title: 'Phần 48: đóng băng sâu và cập nhật sâu, toạ độ có hệ viewport/document, placeholder vẫn hiện khi focus, chọn lại cùng tệp, chặn bôi đen chữ theo vùng và khoá tỉ lệ với điểm ảnh thật', from: 296, to: 301 },
      { title: 'Phần 49: thả cả thư mục vào trang, cảnh báo Self-XSS trong console, chuỗi đã dịch giả làm chuỗi, che mờ cả trang trừ một phần tử, cấu hình tooltip từ data-* và lịch sử ngôn ngữ trong cookie', from: 302, to: 307 },
      { title: 'Phần 50: callback đúng một lần cho request CORS, ghi nhận khi phần tử hiện trọn vẹn, menu mở khi rê chuột, đóng popover khi khung cuộn trôi đi, menu chọn một và chọn nhiều, giữ con trỏ khi đổi sang soạn thảo khối', from: 308, to: 313 },
      { title: 'Phần 51: huỷ vùng trang kéo theo mọi vùng bên trong, bật tắt behavior theo lớp, nghe nhiều store mà tính lại một lần, thông báo desktop thay nhau theo tag, nháp ô soạn bài giữ tệp đang tải, số bình luận đổi ngay mà chuỗi hiển thị không lệch', from: 314, to: 319 },
      { title: 'Phần 52: ghép ô soạn thành chuỗi và range mention không lệch, bộ nhớ snapshot cho debugger time travel, điều khiển toàn màn hình cho trình phát video, giới hạn HD, UHD và ngưỡng MOS cho rendition, kiểm link, email và số trong form bán hàng, nút B sáng hay tắt và kiểu chờ của Draft.js', from: 320, to: 325 },
    ],
  },
  'system-design': {
    id: 'system-design',
    title: 'System Design trong production',
    description:
      'Từ thiết kế API và database tới caching, mở rộng database, load balancing, rate limiting, message queue và chọn giữa microservices hay modular monolith.',
    image: 'https://blog.hunghg.me/blogs/system-design-series.png',
    parts: [
      { title: 'Nền tảng: API và database', from: 1, to: 1 },
      { title: 'Tăng tốc và mở rộng dữ liệu', from: 2, to: 3 },
      { title: 'Mở rộng lưu lượng', from: 4, to: 5 },
      { title: 'Bất đồng bộ và kiến trúc', from: 6, to: 8 },
    ],
  },
  ai: {
    id: 'ai',
    title: 'AI cho lập trình viên',
    description:
      'Làm việc với AI agent khi viết code (verification, trust ladder, để agent tự merge), đưa model AI chạy thẳng trong trình duyệt, và các kiến trúc RAG.',
    image: 'https://blog.hunghg.me/blogs/ai-series.png',
    parts: [
      { title: 'Làm việc với AI agent', from: 1, to: 2 },
      { title: 'AI ngay trong trình duyệt', from: 3, to: 3 },
      { title: 'RAG cho ứng dụng LLM', from: 4, to: 4 },
    ],
  },
  web: {
    id: 'web',
    title: 'Học từ mã nguồn các web lớn',
    description:
      'Đọc code production của Telegram, Apple, HubSpot, Trello, Zappos, Outlook… rút ra 64 kỹ thuật frontend dùng được ngay, mỗi bài có code viết lại và demo chạy trong bài.',
    image: 'https://blog.hunghg.me/blogs/web-series.png',
    parts: [
      { title: 'Mở đầu', from: 0, to: 0 },
      { title: 'Phần 1: trải nghiệm người dùng', from: 1, to: 7 },
      { title: 'Phần 2: hiệu năng và đo lường', from: 8, to: 13 },
      { title: 'Phần 3: nhiều tab, phiên đăng nhập, cập nhật', from: 14, to: 16 },
      { title: 'Phần 4: kiến trúc', from: 17, to: 20 },
      { title: 'Phần 5: soạn thảo và hiển thị nội dung', from: 21, to: 26 },
      { title: 'Phần 6: tương tác', from: 27, to: 33 },
      { title: 'Phần 7: mạng, dữ liệu và async', from: 34, to: 39 },
      { title: 'Phần 8: hiệu năng và vận hành', from: 40, to: 41 },
      { title: 'Phần 9: thuật toán và dữ liệu phía client', from: 42, to: 48 },
      { title: 'Phần 10: thời gian, ngôn ngữ, định dạng', from: 49, to: 51 },
      { title: 'Phần 11: tương tác và giao diện', from: 52, to: 57 },
      { title: 'Phần 12: media', from: 58, to: 59 },
      { title: 'Phần 13: đo lường, bảo mật, vận hành', from: 60, to: 64 },
    ],
  },
  telegram: {
    id: 'telegram',
    title: 'Học từ mã nguồn Telegram',
    description:
      'Đi sâu vào Telegram: gửi tin lạc quan, store tự viết, animation FLIP, worker nói thẳng với worker, binlog chịu mất điện, cây Merkle, hạt chạy trên GPU, kính lỏng bằng shader, và hơn 20 kỹ thuật hiệu năng có số đo… mỗi bài có code viết lại và demo chạy trong bài.',
    image: 'https://blog.hunghg.me/blogs/tg-series.png',
    parts: [
      { title: 'Mở đầu', from: 0, to: 0 },
      { title: 'Phần 1: dữ liệu và đồng bộ', from: 1, to: 5 },
      { title: 'Phần 2: animation và giao diện', from: 6, to: 10 },
      { title: 'Phần 3: media, mobile, thông báo', from: 11, to: 14 },
      { title: 'Phần 4: soạn tin, media, chi tiết UI', from: 15, to: 24 },
      { title: 'Phần 5: lập lịch, worker, bộ nhớ, khởi động', from: 25, to: 34 },
      { title: 'Phần 6: kỹ thuật mới trong bản cuối 2026', from: 35, to: 42 },
      { title: 'Phần 7: giao thức, bảo mật, đồng bộ', from: 43, to: 51 },
      { title: 'Phần 8: cấu trúc dữ liệu và lưu trữ', from: 52, to: 57 },
      { title: 'Phần 9: đồ hoạ và chuyển động', from: 58, to: 63 },
      { title: 'Phần 10: hiệu năng, vẽ và bố cục', from: 64, to: 70 },
      { title: 'Phần 11: hiệu năng, CPU và cấu trúc dữ liệu', from: 71, to: 76 },
      { title: 'Phần 12: hiệu năng, mạng, lưu trữ và bộ nhớ', from: 77, to: 81 },
      { title: 'Phần 13: render và tính toán', from: 82, to: 86 },
      { title: 'Phần 14: mạng', from: 87, to: 90 },
      { title: 'Phần 15: đồ hoạ và tương tác', from: 91, to: 94 },
    ],
  },
  udemy: {
    id: 'udemy',
    title: 'Học từ mã nguồn Udemy',
    description:
      'Đi sâu frontend của Udemy: DRM đa hệ, video và tiến độ học, bài thi có giờ, preview code, ProseMirror, file .ics, pipeline tracking… mỗi bài có code viết lại và demo chạy trong bài.',
    image: 'https://blog.hunghg.me/blogs/ud-series.png',
    parts: [
      { title: 'Mở đầu', from: 0, to: 0 },
      { title: 'Phần 1: video và học bài', from: 1, to: 6 },
      { title: 'Phần 2: bài tập, bài thi, lab', from: 7, to: 10 },
      { title: 'Phần 3: editor và nội dung', from: 11, to: 14 },
      { title: 'Phần 4: hạ tầng và trải nghiệm', from: 15, to: 20 },
    ],
  },
  whatsapp: {
    id: 'whatsapp',
    title: 'Học từ mã nguồn WhatsApp Web',
    description:
      'Đọc bundle WhatsApp Web 2020: giải mã JPEG progressive có HMAC, kho media tự co theo quota, render tin nhắn theo cửa sổ, emoji trie, chống homograph… mỗi bài có code viết lại và demo chạy trong bài.',
    image: 'https://blog.hunghg.me/blogs/wa-series.png',
    parts: [
      { title: 'Mở đầu', from: 0, to: 0 },
      { title: 'Phần 1: media và mã hoá', from: 1, to: 4 },
      { title: 'Phần 2: lưu trữ trên trình duyệt', from: 5, to: 7 },
      { title: 'Phần 3: danh sách tin nhắn', from: 8, to: 10 },
      { title: 'Phần 4: soạn tin và chữ', from: 11, to: 14 },
      { title: 'Phần 5: realtime và tiện ích', from: 15, to: 18 },
    ],
  },
};

export type BlogPost = ReturnType<typeof getSortedBlogsData>[number] & {
  series?: string;
  seriesOrder?: number;
  description?: string;
  image?: string;
  tags?: string[];
};

export type SeriesSummary = SeriesInfo & {
  count: number;
  /** ngày của bài mới nhất trong series, để xếp chung với bài lẻ */
  date: string;
  firstPostId: string;
};

export function getSeriesPosts(id: string): BlogPost[] {
  return (getSortedBlogsData() as BlogPost[])
    .filter((post) => post.series === id)
    .sort((a, b) => (a.seriesOrder ?? 0) - (b.seriesOrder ?? 0));
}

export function getSeriesSummary(id: string): SeriesSummary {
  const posts = getSeriesPosts(id);
  const latest = posts.reduce((max, p) => (p.date > max ? p.date : max), '');
  return { ...SERIES[id], count: posts.length, date: latest, firstPostId: posts[0]?.id ?? '' };
}

/** Bài không thuộc series nào (bài lẻ), mới nhất trước. */
export function getStandalonePosts(): BlogPost[] {
  return (getSortedBlogsData() as BlogPost[]).filter((post) => !post.series);
}

export function getAllSeriesSummaries(): SeriesSummary[] {
  return Object.keys(SERIES)
    .map(getSeriesSummary)
    .filter((s) => s.count > 0);
}
