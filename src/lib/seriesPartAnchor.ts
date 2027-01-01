/**
 * id của một phần trên trang series. Dựa vào số bài đầu tiên, nên không đổi
 * khi sửa tên phần hay thêm phần mới ở cuối.
 */
export const seriesPartAnchor = (part: { from: number }) => `tu-bai-${part.from}`;
