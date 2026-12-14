import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'selection-rect',
  title: 'Khung vùng chọn và thanh công cụ nổi',
  desc: 'Bỏ hình chữ nhật rộng 0 khi gộp, coi khung toàn số 0 là không có vùng chọn, lật và kẹp thanh công cụ',
  order: 143,
  load: () => import('../SelectionToolbarDemo'),
} satisfies DemoRegistration;
