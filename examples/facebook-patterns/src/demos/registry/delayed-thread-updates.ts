import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'delayed-thread-updates',
  title: 'Cập nhật chờ thread về',
  desc: 'Giữ tin realtime của thread chưa tải và giữ đúng thứ tự',
  order: 280,
  load: () => import('../DelayedDispatchDemo'),
} satisfies DemoRegistration;
