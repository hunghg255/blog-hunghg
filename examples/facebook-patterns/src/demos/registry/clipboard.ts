import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'clipboard',
  title: 'Clipboard và clipboard phụ',
  desc: 'writeText có đường lùi execCommand, và Ctrl+K/Ctrl+Y kiểu Emacs không cần quyền clipboard',
  order: 138,
  load: () => import('../ClipboardDemo'),
} satisfies DemoRegistration;
