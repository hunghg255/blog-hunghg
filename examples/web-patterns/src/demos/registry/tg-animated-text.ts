import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-animated-text',
  title: 'Telegram #63: Chữ chỉ động phần khác nhau',
  desc: 'Số đếm và trạng thái đổi chữ, phần giống nhau trượt về chỗ mới',
  order: 163,
  load: () => import('../TgTextDiffDemo'),
} satisfies DemoRegistration;
