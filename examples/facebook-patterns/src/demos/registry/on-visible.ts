import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'on-visible',
  title: 'OnVisible: gọi khi cuộn tới',
  desc: 'Đo lại vị trí khi cuộn, buffer, strict, inverse và cờ lần đo đầu sau reset',
  order: 227,
  load: () => import('../OnVisibleDemo'),
} satisfies DemoRegistration;
