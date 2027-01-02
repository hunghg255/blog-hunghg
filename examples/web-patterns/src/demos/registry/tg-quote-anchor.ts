import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-quote-anchor',
  title: 'Telegram #94: Trích dẫn bám chỗ cũ',
  desc: 'Tin gốc bị sửa, đoạn trích vẫn trỏ đúng dòng',
  order: 194,
  load: () => import('../TgQuoteAnchorDemo'),
} satisfies DemoRegistration;
