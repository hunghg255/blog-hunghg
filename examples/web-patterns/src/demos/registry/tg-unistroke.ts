import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-unistroke',
  title: 'Telegram #92: Vẽ nguệch ngoạc ra hình đẹp',
  desc: 'Nhận ra năm hình từ một nét vẽ, không cần máy học',
  order: 192,
  load: () => import('../TgUnistrokeDemo'),
} satisfies DemoRegistration;
