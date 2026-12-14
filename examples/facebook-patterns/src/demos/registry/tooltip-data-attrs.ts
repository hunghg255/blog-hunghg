import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tooltip-data-attrs',
  title: 'Cấu hình tooltip từ data-* và kho',
  desc: 'delay "0" thành 1000 ms, offsetY là chuỗi, || không tắt được cờ, ưu tiên nguồn rõ ràng',
  order: 306,
  load: () => import('../TooltipConfigDemo'),
} satisfies DemoRegistration;
