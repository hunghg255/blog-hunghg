import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-dust',
  title: 'Telegram #59: Tin nhắn tan thành bụi',
  desc: 'Bấm để xoá, mỗi hạt là một mẩu ảnh của chính tin đó',
  order: 159,
  load: () => import('../TgDustDemo'),
} satisfies DemoRegistration;
