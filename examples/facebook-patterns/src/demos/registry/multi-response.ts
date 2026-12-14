import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'multi-response',
  title: 'Một request, nhiều phản hồi',
  desc: 'JSONP, iframe ẩn và fetch stream chung một giao diện',
  order: 218,
  load: () => import('../MultiResponseDemo'),
} satisfies DemoRegistration;
