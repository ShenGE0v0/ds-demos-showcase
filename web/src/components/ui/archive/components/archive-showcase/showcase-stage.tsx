import { useCallback, useId, type CSSProperties, type MutableRefObject } from 'react';
import type { ArchiveStore } from '../../data';
import type { ModelProvider } from '../../model-provider';
import type { ModelVoteEntry } from '../../model-votes-data';
import { ArchiveCoverPreview, type ArchiveCoverPreviewHandle } from './ArchiveCoverPreview';
import type { ArchiveLoadingStage } from './ArchiveLoadingContent';
import { ArchiveStartupOverlay, type StartupPhase } from './ArchiveStartupOverlay';
import { ArchiveTitleOverlay, type ArchiveTitleOverlayHandle } from './ArchiveTitleOverlay';
import { ArchiveToast, type ArchiveToastHandle } from './ArchiveToast';
import { DetailAccessRegion, type DetailAccessRegionHandle } from './DetailAccessRegion';
import { DetailCardOverlay, type DetailCardOverlayHandle } from './DetailCardOverlay';
import { MobileControls, type MobileControlsHandle } from './MobileControls';
import {
  MobileDetailSheet,
  type MobileDetailSheetHandle,
  type MobileSheetState,
} from './MobileDetailSheet';
import { ModelVotesOverlay, type ModelVotesOverlayHandle } from './ModelVotesOverlay';
import { SearchModal, type SearchModalHandle } from './SearchModal';
import type { ShowcaseMode } from './types';

interface ShowcaseStageProps {
  viewportRef: MutableRefObject<HTMLDivElement | null>;
  stageRef: MutableRefObject<HTMLDivElement | null>;
  sceneContainerRef: MutableRefObject<HTMLDivElement | null>;
  atmosphereRef: MutableRefObject<HTMLDivElement | null>;
  titleOverlayRef: MutableRefObject<ArchiveTitleOverlayHandle | null>;
  coverPreviewRef: MutableRefObject<ArchiveCoverPreviewHandle | null>;
  modelVotesRef: MutableRefObject<ModelVotesOverlayHandle | null>;
  mobileControlsRef: MutableRefObject<MobileControlsHandle | null>;
  mobileSheetRef: MutableRefObject<MobileDetailSheetHandle | null>;
  detailAccessRef: MutableRefObject<DetailAccessRegionHandle | null>;
  detailCardOverlayRef: MutableRefObject<DetailCardOverlayHandle | null>;
  searchModalRef: MutableRefObject<SearchModalHandle | null>;
  toastRef: MutableRefObject<ArchiveToastHandle | null>;
  viewportClassName: string;
  stageClassName?: string;
  style?: CSSProperties;
  activeMode: ShowcaseMode;
  introActive: boolean;
  displayTitle: string;
  displayProvider?: ModelProvider;
  displayRecord?: ArchiveStore['records'][number];
  currentSelectedRecord?: ArchiveStore['records'][number];
  promptText: string;
  resolvedCoverUrl: string | null;
  coverVisible: boolean;
  modelVotes: readonly ModelVoteEntry[];
  activeSortId: string | null;
  mobileSheetState: MobileSheetState;
  detailCardOpen: boolean;
  detailAccessVisible: boolean;
  dockVisible: boolean;
  backVisible: boolean;
  coarsePointer: boolean;
  orientation: 'portrait' | 'landscape';
  modalOpen: boolean;
  modalClosing: boolean;
  modalSiblingsInert: boolean;
  stageInert: boolean;
  searchRecords: readonly ArchiveStore['records'][number][];
  searchCategories: readonly string[];
  searchQuery: string;
  searchFilter: string;
  startupPhase: StartupPhase;
  startupStage: ArchiveLoadingStage;
  startupOverlayVisible: boolean;
  startupFading: boolean;
  startupError: unknown;
  hideStartupControls: boolean;
  showStartupControls: boolean;
  effectiveReduced: boolean;
  startupPortalTarget?: HTMLElement | null;
  reducedSurfaceTransitions: boolean;
  animatedTitles: boolean;
  animatedCover: boolean;
  touchCoverInteractive: boolean;
  onResolveProviderUrl: (provider: ModelProvider) => string;
  onResolveAssetUrl: (path: string) => string;
  onTouchOpen: () => void;
  onReturnFocusToScene: () => void;
  onShouldAnimate: () => boolean;
  onSelectModel: (entry: ModelVoteEntry) => void;
  onOpenSearch: () => void;
  onBackToArchive: () => void;
  onToggleDetail: () => void;
  onCopyDetailPrompt: () => Promise<boolean>;
  onDetailFocusIn: () => void;
  onToggleMobileSheet: () => void;
  onMobileSheetDomChange: (state: string) => void;
  onSearchQueryChange: (query: string) => void;
  onSearchFilterChange: (filter: string) => void;
  onSelectSearchRecord: (record: ArchiveStore['records'][number]) => void;
  onResetSearch: () => void;
  onCloseSearch: () => void;
  onCompleteStartup: () => void;
}

export function ShowcaseStage({
  viewportRef,
  stageRef,
  sceneContainerRef,
  atmosphereRef,
  titleOverlayRef,
  coverPreviewRef,
  modelVotesRef,
  mobileControlsRef,
  mobileSheetRef,
  detailAccessRef,
  detailCardOverlayRef,
  searchModalRef,
  toastRef,
  viewportClassName,
  stageClassName,
  style,
  activeMode,
  introActive,
  displayTitle,
  displayProvider,
  displayRecord,
  currentSelectedRecord,
  promptText,
  resolvedCoverUrl,
  coverVisible,
  modelVotes,
  activeSortId,
  mobileSheetState,
  detailCardOpen,
  detailAccessVisible,
  dockVisible,
  backVisible,
  coarsePointer,
  orientation,
  modalOpen,
  modalClosing,
  modalSiblingsInert,
  stageInert,
  searchRecords,
  searchCategories,
  searchQuery,
  searchFilter,
  startupPhase,
  startupStage,
  startupOverlayVisible,
  startupFading,
  startupError,
  hideStartupControls,
  showStartupControls,
  effectiveReduced,
  startupPortalTarget,
  reducedSurfaceTransitions,
  animatedTitles,
  animatedCover,
  touchCoverInteractive,
  onResolveProviderUrl,
  onResolveAssetUrl,
  onTouchOpen,
  onReturnFocusToScene,
  onShouldAnimate,
  onSelectModel,
  onOpenSearch,
  onBackToArchive,
  onToggleDetail,
  onCopyDetailPrompt,
  onDetailFocusIn,
  onToggleMobileSheet,
  onMobileSheetDomChange,
  onSearchQueryChange,
  onSearchFilterChange,
  onSelectSearchRecord,
  onResetSearch,
  onCloseSearch,
  onCompleteStartup,
}: ShowcaseStageProps) {
  const detailContentId = useId();
  const returnFocusFromDetail = useCallback(() => {
    if (detailAccessVisible) detailAccessRef.current?.focusToggle();
    else onReturnFocusToScene();
  }, [detailAccessRef, detailAccessVisible, onReturnFocusToScene]);

  return (
    <div id="viewport" ref={viewportRef} className={viewportClassName} style={style}>
      <div
        id="stage"
        ref={stageRef}
        className={stageClassName}
        data-mode={activeMode}
        data-intro={String(introActive)}
      >
        <div id="three-scene" ref={sceneContainerRef} className="three-scene" tabIndex={-1} />
        <div ref={atmosphereRef} className="archive-atmosphere" />
        <ArchiveTitleOverlay
          ref={titleOverlayRef}
          title={displayTitle}
          provider={displayProvider}
          animated={animatedTitles}
          archiveVisible={activeMode === 'archive'}
          surfaceAnimated={!reducedSurfaceTransitions}
          liveTitle={displayRecord?.title ?? ''}
          resolveProviderUrl={onResolveProviderUrl}
        />
        <ArchiveCoverPreview
          ref={coverPreviewRef}
          src={resolvedCoverUrl}
          visible={coverVisible}
          animated={animatedCover}
          touchInteractive={touchCoverInteractive}
          modalOpen={modalOpen}
          onTouchOpen={onTouchOpen}
          onReturnFocusToScene={onReturnFocusToScene}
        />
        <ModelVotesOverlay
          ref={modelVotesRef}
          entries={modelVotes}
          activeSortId={activeSortId}
          resolveProviderUrl={onResolveProviderUrl}
          shouldAnimate={onShouldAnimate}
          onSelectModel={onSelectModel}
        />
        <DetailAccessRegion
          ref={detailAccessRef}
          visible={detailAccessVisible}
          open={detailCardOpen}
          contentId={detailContentId}
          onToggle={onToggleDetail}
          onFocusIn={onDetailFocusIn}
        />
        <MobileDetailSheet
          ref={mobileSheetRef}
          sheetState={mobileSheetState}
          record={currentSelectedRecord}
          promptText={promptText}
          animated={!reducedSurfaceTransitions}
          coarse={coarsePointer}
          isPortrait={orientation === 'portrait'}
          modalOpen={modalOpen}
          modalSiblingsInert={modalSiblingsInert}
          resolveAssetUrl={onResolveAssetUrl}
          onToggleSheet={onToggleMobileSheet}
          onCopyPrompt={onCopyDetailPrompt}
          onReturnFocusToScene={onReturnFocusToScene}
          onSheetStateDomChange={onMobileSheetDomChange}
        />
        <div id="modal-root">
          <SearchModal
            ref={searchModalRef}
            open={modalOpen}
            closing={modalClosing}
            records={searchRecords}
            categories={searchCategories}
            query={searchQuery}
            filter={searchFilter}
            reduced={reducedSurfaceTransitions}
            onQueryChange={onSearchQueryChange}
            onFilterChange={onSearchFilterChange}
            onSelectRecord={onSelectSearchRecord}
            onReset={onResetSearch}
            onClose={onCloseSearch}
          />
        </div>
      </div>
      {/* 以下浮层与 DetailCardOverlay 同在 #viewport 层叠上下文，保证 Toast / 触屏控件稳居阅读层之上 */}
      <DetailCardOverlay
        ref={detailCardOverlayRef}
        contentId={detailContentId}
        open={detailAccessVisible && detailCardOpen}
        record={currentSelectedRecord}
        stats={currentSelectedRecord?.stats}
        modalOpen={modalOpen}
        stageInert={stageInert}
        onCopyPrompt={onCopyDetailPrompt}
        onReturnFocus={returnFocusFromDetail}
      />
      <MobileControls
        ref={mobileControlsRef}
        dockVisible={dockVisible}
        backVisible={backVisible}
        animated={!reducedSurfaceTransitions}
        coarse={coarsePointer}
        modalOpen={modalOpen}
        modalSiblingsInert={modalSiblingsInert}
        onOpenSearch={onOpenSearch}
        onBackToArchive={onBackToArchive}
        onReturnFocusToScene={onReturnFocusToScene}
      />
      <ArchiveToast ref={toastRef} shouldAnimate={onShouldAnimate} />
      <ArchiveStartupOverlay
        phase={startupPhase}
        stage={startupStage}
        visible={startupOverlayVisible}
        fading={startupFading}
        hideControls={hideStartupControls}
        showControls={showStartupControls}
        reducedMotion={effectiveReduced}
        error={startupError}
        onEnter={onCompleteStartup}
        portalTarget={startupPortalTarget}
      />
    </div>
  );
}
