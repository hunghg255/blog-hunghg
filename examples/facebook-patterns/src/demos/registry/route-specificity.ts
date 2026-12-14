import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'route-specificity',
  title: 'Bảng route theo độ cụ thể',
  desc: 'Hạng từng đoạn, chèn nhị phân, khớp route đầu tiên',
  order: 269,
  load: () => import('../RouteSpecificityDemo'),
} satisfies DemoRegistration;
