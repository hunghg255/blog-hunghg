import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'live-rewind',
  title: 'Tua lại video đang phát trực tiếp',
  desc: 'Cửa sổ có thể tua, nút về trực tiếp và khi nào thoát chế độ tua lại',
  order: 226,
  load: () => import('../LiveRewindDemo'),
} satisfies DemoRegistration;
