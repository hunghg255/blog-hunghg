import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-merkle-proof',
  title: 'Telegram #48: Cây Merkle tự mang bằng chứng',
  desc: 'Kiểm tra và sửa một khoá khi chỉ cầm vài nhánh của cây',
  order: 148,
  load: () => import('../TgProofTrieDemo'),
} satisfies DemoRegistration;
