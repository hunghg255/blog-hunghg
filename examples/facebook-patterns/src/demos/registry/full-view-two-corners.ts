import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'full-view-two-corners',
  title: 'Đã xem trọn bằng hai góc',
  desc: 'Thẻ cao hơn màn hình vẫn được tính là xem trọn, nếu danh sách threshold có mức dưới trần ratio',
  order: 309,
  load: () => import('../FullViewDemo'),
} satisfies DemoRegistration;
