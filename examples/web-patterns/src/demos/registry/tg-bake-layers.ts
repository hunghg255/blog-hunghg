import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-bake-layers',
  title: 'Telegram #64: Gộp lớp hoà trộn khi đứng yên',
  desc: 'Nền chat hai lớp soft-light thành một ảnh, và tách ra ngay khi chuyển động',
  order: 164,
  load: () => import('../TgBakeLayersDemo'),
} satisfies DemoRegistration;
