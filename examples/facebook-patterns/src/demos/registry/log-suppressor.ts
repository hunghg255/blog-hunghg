import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'log-suppressor',
  title: 'Chặn bão log',
  desc: 'Tốc độ trung bình theo khoá, một dòng cảnh báo khi bắt đầu chặn, vòng quét thả khoá đã im',
  order: 125,
  load: () => import('../LogSuppressorDemo'),
} satisfies DemoRegistration;
