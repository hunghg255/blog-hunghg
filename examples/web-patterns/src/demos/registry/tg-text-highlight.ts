import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-text-highlight',
  title: 'Telegram #35: Tô sáng chữ tìm được mà không sửa DOM',
  desc: 'Tô sáng chữ bằng CSS Custom Highlight',
  order: 135,
  load: () => import('../TgTextHighlightDemo'),
} satisfies DemoRegistration;
