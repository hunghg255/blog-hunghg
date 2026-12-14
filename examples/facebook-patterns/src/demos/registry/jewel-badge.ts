import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'jewel-badge',
  title: 'Biểu tượng thông báo và lịch sử số đếm',
  desc: 'Số trên biểu tượng theo thời gian, ghi lúc bấm đầu tiên, đồng bộ đã xem giữa các tab',
  order: 242,
  load: () => import('../JewelBadgeDemo'),
} satisfies DemoRegistration;
