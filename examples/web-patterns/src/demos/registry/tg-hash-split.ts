import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-hash-split',
  title: 'Telegram #55: Lần ghi chậm nhất của Map',
  desc: 'Đo thật: Map lớn đứng bao lâu khi nới, và cách chia nhỏ cú đứng đó',
  order: 155,
  load: () => import('../TgSplitMapDemo'),
} satisfies DemoRegistration;
