import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'transport-markers',
  title: 'Hồi sinh payload server',
  desc: 'Dấu __m, __lazy, __rc, __map trong JSON thành giá trị sống',
  order: 260,
  load: () => import('../TransportMarkersDemo'),
} satisfies DemoRegistration;
