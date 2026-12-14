import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'endpoint-gate',
  title: 'Cổng chuyển sang endpoint mới',
  desc: 'Quyết định theo tham số, danh sách chặn và danh sách cho phép, bộ đếm lý do',
  order: 252,
  load: () => import('../EndpointGateDemo'),
} satisfies DemoRegistration;
