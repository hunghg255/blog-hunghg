import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'markdown-detect',
  title: 'Đoán văn bản có phải markdown',
  desc: '1000 ký tự đầu, chuỗi regex rẻ, bỏ # đơn vì hashtag; các luật hay khớp nhầm với tiếng Việt',
  order: 127,
  load: () => import('../MarkdownDetectDemo'),
} satisfies DemoRegistration;
