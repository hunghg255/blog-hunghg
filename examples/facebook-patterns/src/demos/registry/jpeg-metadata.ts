import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'jpeg-metadata',
  title: 'Đọc marker JPEG, đoán ảnh 360',
  desc: 'Lấy kích thước, EXIF, XMP từ header mà không giải nén, rồi quyết định có hỏi máy chủ không',
  order: 182,
  load: () => import('../JpegMetadataDemo'),
} satisfies DemoRegistration;
