import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-nine-slice',
  title: 'Telegram #68: Bóng đổ chín mảnh',
  desc: 'Vẽ bóng một lần rồi kéo giãn cho mọi bong bóng',
  order: 168,
  load: () => import('../TgNineSliceDemo'),
} satisfies DemoRegistration;
