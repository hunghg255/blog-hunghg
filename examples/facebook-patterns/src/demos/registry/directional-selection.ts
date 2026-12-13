import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'directional-selection',
  title: 'Đặt vùng chọn có hướng',
  desc: 'Dựng lại vùng chọn ngược bằng collapse + extend qua nhiều lá, ẩn danh DOM khi lỗi',
  order: 196,
  load: () => import('../DirectionalSelectionDemo'),
} satisfies DemoRegistration;
