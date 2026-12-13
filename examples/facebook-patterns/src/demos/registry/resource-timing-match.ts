import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'resource-timing-match',
  title: 'Ghép Resource Timing với request',
  desc: 'Ghép entry với request của ứng dụng theo URL và thời gian, đếm cache bằng transferSize',
  order: 177,
  load: () => import('../ResourceTimingDemo'),
} satisfies DemoRegistration;
