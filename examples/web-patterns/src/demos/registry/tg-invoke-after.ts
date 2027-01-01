import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-invoke-after',
  title: 'Telegram #44: Gửi song song, server xếp hàng',
  desc: 'Ba tin gửi cùng lúc, tới lộn xộn, server vẫn chạy đúng thứ tự',
  order: 144,
  load: () => import('../TgInvokeAfterDemo'),
} satisfies DemoRegistration;
