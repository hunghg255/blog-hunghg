import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'video-thumbnails',
  title: 'Ảnh thu nhỏ từ video',
  desc: 'Tua tới các mốc, vẽ khung lên canvas, chọn khung có JPEG lớn nhất để tránh màn đen',
  order: 128,
  load: () => import('../VideoThumbnailsDemo'),
} satisfies DemoRegistration;
