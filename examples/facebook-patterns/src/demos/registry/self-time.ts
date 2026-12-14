import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'self-time',
  title: 'Bộ đếm thời gian riêng lồng nhau',
  desc: 'Cha tạm dừng khi con chạy, dừng cha khi con còn mở thì thời gian dồn về đâu',
  order: 229,
  load: () => import('../SelfTimeDemo'),
} satisfies DemoRegistration;
