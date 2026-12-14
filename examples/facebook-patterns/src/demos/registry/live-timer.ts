import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'live-timer',
  title: 'Nhãn thời gian tự hẹn lần đổi chữ',
  desc: 'Mỗi nhãn báo bao lâu nữa đổi chữ, một hẹn giờ chung lấy số nhỏ nhất',
  order: 236,
  load: () => import('../LiveTimerDemo'),
} satisfies DemoRegistration;
