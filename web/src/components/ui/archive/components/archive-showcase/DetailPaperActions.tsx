import { useEffect, useState, type MouseEvent } from 'react';
import type { ArchiveRecord } from '../../data';
import { resolveArchiveCardStats } from '../../data-stats';
import { useDetailActions } from './detail-actions-context';
import styles from './DetailPaperActions.module.css';

function DownloadGlyph() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true" className={styles.icon}>
      <path
        d="M12 3.5v11.2m0 0l-4.2-4.2m4.2 4.2l4.2-4.2M4.5 16.5v2.2a1.8 1.8 0 0 0 1.8 1.8h11.4a1.8 1.8 0 0 0 1.8-1.8v-2.2"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function FavoriteStarGlyph({ filled }: { filled: boolean }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" className={styles.icon}>
      <path
        d="M12 2.8l2.75 5.58 6.15.9-4.45 4.33 1.05 6.13L12 16.85l-5.5 2.89 1.05-6.13L3.1 9.28l6.15-.9L12 2.8z"
        fill={filled ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ChevronGlyph({ open }: { open: boolean }) {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={`${styles.chevron} ${open ? styles.chevronOpen : ''}`}
    >
      <path
        d="M6 9l6 6 6-6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function isPlainLeftClick(event: MouseEvent<HTMLAnchorElement>): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

/**
 * 暖棉纸详情单紧凑档案元信息与下载 / 收藏 / 加入收藏夹操作区。
 */
export function DetailPaperActions({ record }: { record: ArchiveRecord | undefined }) {
  const {
    isAuthenticated = false,
    authLoading = false,
    loginUrl = '/login',
    collectionsUrl = '/me/collections',
    collections = [],
    collectionsLoading = false,
    collectionsError = null,
    collectionStatusSlug = null,
    inDefaultCollection = false,
    selectedCollectionIds = [],
    collectionBusy = false,
    collectionMutationError = null,
    onToggleDefaultCollection,
    onToggleCustomCollection,
    onRetryCollections,
    onNavigateInternal,
  } = useDetailActions();

  const [pickerOpen, setPickerOpen] = useState(false);
  const [loginPromptMode, setLoginPromptMode] = useState<'favorite' | 'collection' | null>(null);

  useEffect(() => {
    setPickerOpen(false);
    setLoginPromptMode(null);
  }, [record?.id, isAuthenticated]);

  const findings = record?.findings?.length ? record.findings : [];
  const statsDisplay = resolveArchiveCardStats(record?.stats);
  const metaItems: string[] = [...findings, `下载 ${statsDisplay.downloads}`];
  if (statsDisplay.comments !== '—') {
    metaItems.push(`评论 ${statsDisplay.comments}`);
  }

  const downloadable = record?.stats?.downloadable;
  const statusMatchesRecord = Boolean(record && collectionStatusSlug === record.id);
  const isInDefault = isAuthenticated && statusMatchesRecord && inDefaultCollection;
  const customCollections = collections.filter((item) => !item.isDefault);
  const defaultCollection = collections.find((item) => item.isDefault);
  const selectedCustomCount =
    isAuthenticated && statusMatchesRecord
      ? customCollections.filter((item) => selectedCollectionIds.includes(item.id)).length
      : 0;

  const favoriteDisabled = Boolean(
    !record ||
      authLoading ||
      (isAuthenticated &&
        (collectionsLoading || Boolean(collectionsError) || !defaultCollection || collectionBusy)),
  );
  const collectionTriggerDisabled = Boolean(!record || authLoading);
  const mutationErrorMessage =
    record && collectionMutationError?.id === record.id ? collectionMutationError.message : null;

  const handleInternalLinkClick = (event: MouseEvent<HTMLAnchorElement>, path: string) => {
    if (!onNavigateInternal || !isPlainLeftClick(event)) return;
    event.preventDefault();
    onNavigateInternal(path);
  };

  const handleDefaultFavoriteClick = () => {
    if (!record || favoriteDisabled) return;
    if (!isAuthenticated) {
      setPickerOpen(false);
      setLoginPromptMode((prev) => (prev === 'favorite' ? null : 'favorite'));
      return;
    }
    setLoginPromptMode(null);
    void onToggleDefaultCollection?.(record);
  };

  const handlePickerTriggerClick = () => {
    if (!record || collectionTriggerDisabled) return;
    if (!isAuthenticated) {
      setPickerOpen(false);
      setLoginPromptMode((prev) => (prev === 'collection' ? null : 'collection'));
      return;
    }
    setLoginPromptMode(null);
    setPickerOpen((prev) => !prev);
  };

  return (
    <div className={styles.wrap}>
      <p className={styles.metaLine} aria-label="档案摘要">
        {metaItems.map((item, index) => (
          <span key={`${index}-${item}`}>
            {index > 0 ? (
              <span className={styles.metaDot} aria-hidden="true">
                ·
              </span>
            ) : null}
            <span className={styles.metaItem}>{item}</span>
          </span>
        ))}
      </p>

      <div className={styles.actionsWrap}>
        {record && downloadable === true ? (
          <a
            href={`/download/${encodeURIComponent(record.id)}`}
            download
            className={styles.downloadBtn}
          >
            <DownloadGlyph />
            <span>下载 ZIP</span>
          </a>
        ) : (
          <button
            type="button"
            disabled
            className={`${styles.downloadBtn} ${styles.downloadBtnDisabled}`}
          >
            <DownloadGlyph />
            <span>{downloadable === false ? '暂不支持下载' : '下载 ZIP'}</span>
          </button>
        )}

        <div className={styles.actionRow}>
          <button
            type="button"
            disabled={favoriteDisabled}
            aria-pressed={isInDefault}
            onClick={handleDefaultFavoriteClick}
            className={[
              styles.actionBtn,
              isInDefault ? styles.actionBtnActive : '',
              favoriteDisabled ? styles.actionBtnDisabled : '',
            ]
              .filter(Boolean)
              .join(' ')}
          >
            <FavoriteStarGlyph filled={isInDefault} />
            <span>{isInDefault ? '已收藏' : '收藏'}</span>
          </button>

          <button
            type="button"
            disabled={collectionTriggerDisabled}
            aria-expanded={isAuthenticated ? pickerOpen : loginPromptMode === 'collection'}
            onClick={handlePickerTriggerClick}
            className={[
              styles.actionBtn,
              selectedCustomCount > 0 ? styles.actionBtnActive : '',
              collectionTriggerDisabled ? styles.actionBtnDisabled : '',
            ]
              .filter(Boolean)
              .join(' ')}
          >
            <span>加入收藏夹</span>
            {selectedCustomCount > 0 ? (
              <span className={styles.badgeCount}>({selectedCustomCount})</span>
            ) : null}
            <ChevronGlyph open={isAuthenticated && pickerOpen} />
          </button>
        </div>

        {!isAuthenticated && loginPromptMode ? (
          <div className={styles.authNotice} role="status">
            <span>
              {loginPromptMode === 'favorite'
                ? '登录后可收藏当前作品'
                : '登录后可将作品加入收藏夹'}
            </span>
            <a
              href={loginUrl}
              onClick={(event) => handleInternalLinkClick(event, loginUrl)}
              className={styles.inlineLink}
            >
              去登录 →
            </a>
          </div>
        ) : null}

        {isAuthenticated && pickerOpen ? (
          <div className={styles.pickerTray} role="region" aria-label="选择收藏夹">
            {collectionsLoading ? (
              <p className={styles.pickerStatus}>正在加载收藏夹…</p>
            ) : collectionsError ? (
              <div className={styles.pickerErrorRow}>
                <p role="alert" className={styles.pickerError}>
                  {collectionsError}
                </p>
                {onRetryCollections ? (
                  <button type="button" onClick={onRetryCollections} className={styles.retryBtn}>
                    重试
                  </button>
                ) : null}
              </div>
            ) : customCollections.length === 0 ? (
              <div className={styles.pickerEmpty}>
                <span>还没有自定义收藏夹</span>
                <a
                  href={collectionsUrl}
                  onClick={(event) => handleInternalLinkClick(event, collectionsUrl)}
                  className={styles.inlineLink}
                >
                  去新建 →
                </a>
              </div>
            ) : (
              <>
                <ul className={styles.pickerList}>
                  {customCollections.map((item) => {
                    const checked =
                      statusMatchesRecord && selectedCollectionIds.includes(item.id);
                    return (
                      <li key={item.id}>
                        <label className={styles.pickerOption}>
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={collectionBusy || !statusMatchesRecord}
                            onChange={(event) => {
                              if (!record) return;
                              void onToggleCustomCollection?.(record, item.id, event.target.checked);
                            }}
                          />
                          <span>{item.name}</span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
                <div className={styles.pickerFooter}>
                  <a
                    href={collectionsUrl}
                    onClick={(event) => handleInternalLinkClick(event, collectionsUrl)}
                    className={styles.inlineLink}
                  >
                    管理收藏夹 →
                  </a>
                </div>
              </>
            )}
          </div>
        ) : null}

        {mutationErrorMessage ? (
          <p role="alert" className={styles.pickerError}>
            {mutationErrorMessage}
          </p>
        ) : null}
      </div>
    </div>
  );
}
