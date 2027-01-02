import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-clahe',
  title: 'Telegram #93: Làm rõ ảnh tối',
  desc: 'Cân bằng sáng theo 16 ô, có trần để không nổi nhiễu',
  order: 193,
  load: () => import('../TgClaheDemo'),
} satisfies DemoRegistration;
