import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'sticker-picker',
  title: 'Bảng chọn sticker',
  desc: 'Nhớ tab ở biến cấp module, chuỗi ưu tiên tab, danh sách gần đây không nhảy, lỗi khoanh trong từng ô, tải thêm khi cuộn',
  order: 112,
  load: () => import('../StickerPickerDemo'),
} satisfies DemoRegistration;
