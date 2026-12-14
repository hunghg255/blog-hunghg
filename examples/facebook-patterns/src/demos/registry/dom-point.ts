import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'dom-point',
  title: 'Toạ độ có hệ: viewport, document',
  desc: 'Điểm khác độ dời, đổi hệ với scroll chụp sẵn',
  order: 297,
  load: () => import('../DomPointDemo'),
} satisfies DemoRegistration;
