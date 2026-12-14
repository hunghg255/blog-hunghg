import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'relative-time',
  title: '“5 phút trước” cho cả trang',
  desc: 'Một setInterval chung cho mọi nhãn thời gian, giờ server, ba kiểu chữ, so với Intl.RelativeTimeFormat',
  order: 117,
  load: () => import('../RelativeTimeDemo'),
} satisfies DemoRegistration;
