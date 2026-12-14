import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'word-commands',
  title: 'Xoá ký tự, xoá từ, đảo ký tự',
  desc: 'Backspace và Ctrl+T theo cụm grapheme, xoá từ bằng lớp Unicode, so với cách đếm UTF-16 của Draft.js',
  order: 145,
  load: () => import('../WordCommandsDemo'),
} satisfies DemoRegistration;
