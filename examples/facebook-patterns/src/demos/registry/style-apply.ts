import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'style-apply',
  title: 'Ghi nhiều style qua cssText',
  desc: 'Đọc, xoá thuộc tính bị đè, ghi lại cả chuỗi một lần',
  order: 220,
  load: () => import('../StyleApplyDemo'),
} satisfies DemoRegistration;
