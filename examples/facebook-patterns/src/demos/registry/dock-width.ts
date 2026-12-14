import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'dock-width',
  title: 'Chia bề rộng dock cho tab chat và tab ghim',
  desc: 'Đo một lần, nút nhân viên chỉ tăng, ưu tiên tab chat, hoãn tính khi toàn màn hình',
  order: 206,
  load: () => import('../DockWidthDemo'),
} satisfies DemoRegistration;
