import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'cross-tab-events',
  title: 'Sự kiện giữa các tab',
  desc: 'Event emitter qua localStorage và sự kiện storage; vì sao phát hai lần cùng mili giây chỉ tới một lần',
  order: 136,
  load: () => import('../CrossTabDemo'),
} satisfies DemoRegistration;
