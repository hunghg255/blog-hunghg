import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'self-xss-console-warning',
  title: 'Cảnh báo Self-XSS trong console',
  desc: '%c có CSS, đường lùi bằng hình ký tự, cắt dòng cho chữ không có dấu cách',
  order: 303,
  load: () => import('../ConsoleWarningDemo'),
} satisfies DemoRegistration;
