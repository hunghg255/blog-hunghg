import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'trace-flatten',
  title: 'Dàn phẳng interaction trace',
  desc: 'Chọn trace theo phiên ghi, đổi số đo thành khối và xuất định dạng Trace Event',
  order: 247,
  load: () => import('../TraceFlattenDemo'),
} satisfies DemoRegistration;
