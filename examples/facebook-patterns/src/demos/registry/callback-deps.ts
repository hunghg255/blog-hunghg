import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'callback-deps',
  title: 'Chạy khi đủ nhiều sự kiện',
  desc: 'Điều kiện bền và thoáng qua, giữ sự kiện theo kiểu, listener trả false thì dừng',
  order: 193,
  load: () => import('../CallbackDepsDemo'),
} satisfies DemoRegistration;
