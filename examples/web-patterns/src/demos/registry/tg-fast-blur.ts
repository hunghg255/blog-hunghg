import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-fast-blur',
  title: 'Telegram #69: Làm mờ không phụ thuộc bán kính',
  desc: 'Ba cách làm mờ, đo ở bán kính 4 và 60',
  order: 169,
  load: () => import('../TgFastBlurDemo'),
} satisfies DemoRegistration;
