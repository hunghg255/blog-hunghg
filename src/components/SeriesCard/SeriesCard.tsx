import Link from 'next/link';
import { seriesPartAnchor } from '~lib/seriesPartAnchor';
import styles from './seriesCard.module.css';

export type SeriesCardData = {
  id: string;
  title: string;
  description: string;
  image: string;
  count: number;
  firstPostId: string;
  parts: { title: string; from: number; to: number }[];
};

/** Khoảng số bài của một phần, vd "#9–#20". Bài mở đầu (số 0) không có số. */
function rangeLabel({ from, to }: { from: number; to: number }) {
  if (to > from) return `#${from}–#${to}`;
  return from > 0 ? `#${from}` : '';
}

/**
 * Thẻ rộng đại diện cho cả một series trong danh sách bài viết.
 * Mục lục gập sẵn và có chiều cao tối đa, nên thẻ không dài ra khi series thêm phần.
 */
export default function SeriesCard({ series }: { series: SeriesCardData }) {
  return (
    <article className={styles.card}>
      <Link href={`/series/${series.id}`} className={styles.cover} tabIndex={-1} aria-hidden>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={series.image} alt='' loading='lazy' />
      </Link>
      <div className={styles.body}>
        <p className={styles.eyebrow}>
          Series <span aria-hidden>·</span> {series.count} bài
        </p>
        <h3 className={styles.title}>
          <Link href={`/series/${series.id}`}>{series.title}</Link>
        </h3>
        <p className={styles.description}>{series.description}</p>
        <div className={styles.actions}>
          <Link href={`/series/${series.id}`} className={styles.primary}>
            Xem cả series <span aria-hidden>→</span>
          </Link>
          {series.firstPostId && (
            <Link href={`/blogs/${series.firstPostId}`} className={styles.secondary}>
              Đọc bài đầu tiên
            </Link>
          )}
        </div>
      </div>
      {series.parts.length > 0 && (
        <details className={styles.toc}>
          <summary>
            Mục lục <small>{series.parts.length} mục</small>
          </summary>
          <ul className={styles.parts} aria-label={`Mục lục series ${series.title}`}>
            {series.parts.map((part) => (
              <li key={part.title}>
                <Link href={`/series/${series.id}#${seriesPartAnchor(part)}`}>
                  <span>{part.title}</span>
                  <small>{rangeLabel(part)}</small>
                </Link>
              </li>
            ))}
          </ul>
        </details>
      )}
    </article>
  );
}
