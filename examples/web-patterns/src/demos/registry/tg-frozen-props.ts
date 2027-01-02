import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-frozen-props',
  title: 'Telegram #83: Đóng băng thứ đang đóng',
  desc: 'Hộp thoại mờ dần mà chữ không biến mất trước',
  order: 183,
  load: () => import('../TgFrozenPropsDemo'),
} satisfies DemoRegistration;
