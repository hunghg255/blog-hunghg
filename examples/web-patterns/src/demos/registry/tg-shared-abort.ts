import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-shared-abort',
  title: 'Telegram #51: Huỷ khi người cuối cùng bỏ đi',
  desc: 'Ba nơi dùng chung một lượt tải, chỉ dừng khi không còn ai cần',
  order: 151,
  load: () => import('../TgSharedOperationDemo'),
} satisfies DemoRegistration;
