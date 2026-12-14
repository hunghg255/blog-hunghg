import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'video-autoplay-rules',
  title: 'Luật tự phát video',
  desc: 'Mỗi video chạy chuỗi luật nhỏ (luật đầu tiên lên tiếng thắng), manager chọn đúng một video gần tâm nhất, phép so sánh có vùng hoà',
  order: 113,
  load: () => import('../AutoplayRulesDemo'),
} satisfies DemoRegistration;
