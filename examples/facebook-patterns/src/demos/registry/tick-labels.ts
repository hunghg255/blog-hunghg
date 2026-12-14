import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tick-labels',
  title: 'Vạch trục khi nhãn rút gọn bị trùng',
  desc: 'Bước đẹp, nới miền theo độ lớn và bớt vạch khi trùng nhãn',
  order: 257,
  load: () => import('../TickLabelsDemo'),
} satisfies DemoRegistration;
