import { useEffect, useId, useState, type KeyboardEvent } from 'react';
import type { ArchiveRecord } from '../../data';
import { useDetailRating } from './detail-rating-context';
import styles from './DetailPaperPanel.module.css';

const SCORES = [1, 2, 3, 4, 5] as const;

const SCORE_LABELS: Record<(typeof SCORES)[number], string> = {
  1: '鬼作',
  2: '差',
  3: '一般',
  4: '佳作',
  5: '神作',
};

function StarGlyph({ filled }: { filled: boolean }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={styles.ratingStarSvg}
    >
      <path
        d="M12 2.6l2.85 5.78 6.38.93-4.62 4.5 1.09 6.35L12 17.16l-5.7 3 1.09-6.35-4.62-4.5 6.38-.93L12 2.6z"
        fill={filled ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * 暖棉纸详情单内的可交互星级评分区。
 *
 * 与外层暖棉纸、琥珀焦糖强调色及暖棕细线保持一致，
 * 支持悬停预览、点击打分/改分、再次点击撤销及方向键切换。
 */
export function DetailPaperRating({ record }: { record: ArchiveRecord | undefined }) {
  const baseId = useId();
  const [hoverScore, setHoverScore] = useState(0);
  const { onRateRecord, ratingPendingId, ratingError } = useDetailRating();

  const rating = record?.stats?.rating;
  const ratingLoaded = Boolean(rating);
  const average = rating?.average ?? 0;
  const count = rating?.count ?? 0;
  const mine = rating?.mine ?? null;
  const isPending = Boolean(record && ratingPendingId === record.id);
  const errorMessage = record && ratingError?.id === record.id ? ratingError.message : null;
  const interactive = Boolean(record && ratingLoaded && onRateRecord);
  const disabled = !interactive || isPending;

  useEffect(() => {
    setHoverScore(0);
  }, [record?.id, disabled]);

  const shownScore = hoverScore || (mine ?? 0);
  const focusScore = mine ?? 1;
  const activeLegendScore = hoverScore || mine || 0;

  const scoreText = !ratingLoaded ? '—' : count > 0 ? average.toFixed(1) : '0';
  const countText = ratingLoaded ? `（${count} 人评）` : '评分加载中';

  let statusText = '正在读取评分状态…';
  let statusAccent = false;
  if (isPending) {
    statusText = '正在保存评分…';
  } else if (hoverScore > 0 && hoverScore >= 1 && hoverScore <= 5) {
    const label = SCORE_LABELS[hoverScore as (typeof SCORES)[number]];
    statusText = `${hoverScore} 分 · ${label}${hoverScore === mine ? '（点击撤销）' : ''}`;
    statusAccent = true;
  } else if (mine !== null && mine >= 1 && mine <= 5) {
    const label = SCORE_LABELS[mine as (typeof SCORES)[number]];
    statusText = `我的评分：${mine} 分（${label}）`;
    statusAccent = true;
  } else if (ratingLoaded) {
    statusText = '未评分';
  }

  const pickScore = (score: number) => {
    if (disabled || !record || !onRateRecord) return;
    void onRateRecord(record, score === mine ? 0 : score);
  };

  const handleStarKeyDown = (event: KeyboardEvent<HTMLButtonElement>, score: number) => {
    let next: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = Math.min(5, score + 1);
    if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = Math.max(1, score - 1);
    if (event.key === 'Home') next = 1;
    if (event.key === 'End') next = 5;
    if (next === null) return;
    event.preventDefault();
    if (!disabled && record && onRateRecord && next !== mine) {
      void onRateRecord(record, next);
    }
    document.getElementById(`${baseId}-star-${next}`)?.focus();
  };

  return (
    <section className={styles.section} aria-labelledby={`${baseId}-heading`}>
      <h3 id={`${baseId}-heading`} className={styles.sectionTitle}>
        作品评分
      </h3>
      <div className={styles.ratingCard}>
        <div className={styles.ratingTop}>
          <div className={styles.ratingSummary}>
            <div className={styles.ratingHeadline}>
              <span className={styles.ratingScore}>{scoreText}</span>
              <span className={styles.ratingMax}>/ 5</span>
              <span className={styles.ratingCount}>{countText}</span>
            </div>
            <p
              className={`${styles.ratingStatus} ${statusAccent ? styles.ratingStatusAccent : ''}`}
            >
              {statusText}
            </p>
          </div>

          <div
            role="radiogroup"
            aria-label="给当前作品打分"
            aria-disabled={disabled || undefined}
            className={styles.ratingTray}
            onMouseLeave={() => setHoverScore(0)}
          >
            {SCORES.map((score) => {
              const filled = score <= shownScore;
              const isMine = score === mine;
              const label = SCORE_LABELS[score];
              return (
                <button
                  key={score}
                  id={`${baseId}-star-${score}`}
                  type="button"
                  role="radio"
                  aria-checked={isMine}
                  aria-label={
                    isMine
                      ? `撤销 ${score} 分评分（${label}）`
                      : `打 ${score} 分（${label}）`
                  }
                  disabled={disabled}
                  tabIndex={score === focusScore ? 0 : -1}
                  onMouseEnter={() => {
                    if (!disabled) setHoverScore(score);
                  }}
                  onFocus={() => {
                    if (!disabled) setHoverScore(score);
                  }}
                  onBlur={() => setHoverScore(0)}
                  onKeyDown={(event) => handleStarKeyDown(event, score)}
                  onClick={() => pickScore(score)}
                  className={[
                    styles.ratingStar,
                    filled ? styles.ratingStarFilled : '',
                    disabled ? styles.ratingStarDisabled : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  <StarGlyph filled={filled} />
                </button>
              );
            })}
          </div>
        </div>

        {errorMessage ? (
          <p role="alert" className={styles.ratingError}>
            {errorMessage}
          </p>
        ) : null}

        <div className={styles.ratingFooter}>
          <p className={styles.ratingLegend} aria-label="评分档位说明">
            {SCORES.map((score, index) => (
              <span key={score}>
                {index > 0 ? (
                  <span className={styles.ratingLegendSep} aria-hidden="true">
                    ·
                  </span>
                ) : null}
                <span
                  className={[
                    styles.ratingLegendItem,
                    activeLegendScore === score ? styles.ratingLegendActive : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  {score} {SCORE_LABELS[score]}
                </span>
              </span>
            ))}
          </p>
          <p className={styles.ratingHint}>支持匿名评分与随时改分，再次点击已选星级可撤销。</p>
        </div>
      </div>
    </section>
  );
}
