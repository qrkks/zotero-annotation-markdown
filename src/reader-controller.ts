/**
 * Rendering lifecycle for one Zotero Reader.
 *
 * The controller coordinates discovery, eager/lazy scheduling, editing pauses,
 * caches, diagnostics, styles, and cleanup through injected boundary objects.
 */
import {
  FAST_EDITOR_CLOSED_EVENT,
  type FastEditorClosedDetail,
  type AnnotationSidebarAdapter
} from "./annotation-sidebar-adapter.js";
import type { Settings } from "./settings.js";
import type { MarkdownRenderer, ReaderController } from "./types.js";
import { trackAnnotationScrollTarget } from "./annotation-scroll-target.js";
import { createAnnotationEscapeRecovery, type EscapeScrollRecovery } from "./annotation-escape-scroll.js";
import { trackAnnotationOutline, type AnnotationOutlineController } from "./annotation-outline.js";
import { createNativeAnnotationRowLazyController } from "./native-annotation-row-lazy.js";
import { createSvgPreviewViewer, isSvgPreviewControl, isSvgViewerTarget } from "./svg-preview-viewer.js";
import { createSvgAnnotationBadges } from "./svg-annotation-badges.js";
import { createLinkedImageLoader } from "./linked-image-loader.js";
import { countRenderedImages, type ImageCounts } from "./image-counts.js";

interface ReaderViewLike {
  _repositionPopups?(): void;
  _openAnnotationPopup?(): void;
  _annotationPopup?: unknown;
  _container?: HTMLElement;
}

interface InternalReaderLike extends ReaderViewLike {
  _views?: ReaderViewLike[];
  _annotationSelectionTriggeredFromView?: boolean;
  _enableAnnotationDeletionFromComment?: boolean;
}

interface ReaderLike extends ReaderViewLike {
  document?: Document | null;
  window?: Window | null;
  _iframeWindow?: Window | null;
  _internalReader?: unknown;
  _waitForReader?(): PromiseLike<void> | null;
  _initPromise?: PromiseLike<void> | null;
}

interface Logger {
  log?(message: string): void;
  warn?(message: string, error?: unknown): void;
}

interface IdleDeadlineLike {
  timeRemaining(): number;
}

type RequestIdleCallbackLike = (
  callback: (deadline: IdleDeadlineLike) => void,
  options?: { timeout?: number }
) => number;
type CancelIdleCallbackLike = (handle: number) => void;
type ReaderRoot = Document | HTMLElement;
type RenderCacheKey = string | HTMLElement;
type ActiveRenderStrategy = "eager" | "lazy";

interface RenderDiagnosticSample {
  totalDurationMs: number;
  markdownDurationMs: number;
  domDurationMs: number;
  sourceChars: number;
  cached: boolean;
}

interface CachedRender {
  source: string;
  mathEnabled: boolean;
  mathOutput: string;
  svgEnabled: boolean;
  mermaidEnabled: boolean;
  linkedImagePreviewEnabled: boolean;
  html: string;
  sizeBytes?: number;
}

interface HandleCommentResult {
  mode: "sync" | "eager" | "lazy";
  handled: number;
  filtered: number;
}

interface PausedMutationDiagnostics {
  batches: number;
  mutations: number;
  childList: number;
  attributes: number;
  characterData: number;
  addedNodes: number;
  removedNodes: number;
  activeEditorMutations: number;
  pluginOwnedMutations: number;
}

interface PopupRevealTask {
  frame?: number;
  timeout?: number;
  layoutSignature?: string;
  stableFrames: number;
  renderComplete?: boolean;
  renderSettlingDeadline?: boolean;
  awaitingEmptyEditor?: boolean;
  repositionAfterRender?: boolean;
  clampBeforeReveal?: boolean;
}

interface CommittedAnnotationEdit {
  annotationID: string;
  source: string;
}

interface CreateReaderControllerOptions {
  reader: ReaderLike;
  adapter: AnnotationSidebarAdapter;
  renderer: MarkdownRenderer;
  settings: Settings;
  MutationObserver?: typeof MutationObserver;
  IntersectionObserver?: typeof IntersectionObserver;
  styleText?: string;
  logger?: Logger;
  now?: () => number;
  requestIdleCallback?: RequestIdleCallbackLike;
  cancelIdleCallback?: CancelIdleCallbackLike;
  renderCacheMaxBytes?: number;
  offscreenRenderMaxBytes?: number;
  hostVersion?: string;
  getLocale?(): string | undefined;
  loadLinkedImage?(url: string, signal?: AbortSignal): PromiseLike<string>;
  readerReady?: boolean;
}

const MAX_RENDER_CACHE_BYTES: number = 32 * 1024 * 1024;
const RENDER_CACHE_ENTRY_OVERHEAD_BYTES = 256;
const AUTO_EAGER_MAX_ANNOTATIONS = 30;
const AUTO_EAGER_MAX_SOURCE_CHARS = 50_000;
const MAX_IDLE_RENDER_BATCH = 4;
const MIN_IDLE_TIME_REMAINING_MS = 8;
const ADDED_COMMENT_SCAN_DELAY_MS = 80;
const POPUP_STABLE_LAYOUT_FRAMES = 2;
const EMPTY_POPUP_EDITOR_SETTLE_FRAMES = 2;
const POPUP_VIEWPORT_PADDING_PX = 20;
// Keep the normal quiet-frame path for a clean first paint, but never leave a
// popup invisible when Zotero delays its final position commit. Real Reader
// traces occasionally showed that commit arriving five to eight seconds late.
const POPUP_MAX_HIDDEN_MS = 750;
const POPUP_POSITIONING_ATTRIBUTE = "data-annotation-markdown-popup-positioning";
const POPUP_READY_ATTRIBUTE = "data-annotation-markdown-popup-ready";
const POPUP_ENABLED_ATTRIBUTE = "data-annotation-markdown-popup-enabled";
const ANNOTATION_SCROLLBAR_EVENTS = [
  "pointerdown", "mousedown", "click", "pointerup", "pointercancel", "dragend", "focusin", "keydown"
] as const;

const FAST_EDITOR_EXIT_EVENTS = [
  "pointerdown", "mousedown", "focusin", "pointerup", "pointercancel", "dragend"
] as const;

/**
 * Creates one controller for one Reader.
 *
 * The controller never owns Zotero's source DOM directly; DOM policy stays in
 * `AnnotationSidebarAdapter` and the scoped scroll helpers.
 */
export function createReaderController({
  reader,
  adapter,
  renderer,
  settings,
  getLocale,
  loadLinkedImage,
  MutationObserver: MutationObserverRef = globalThis.MutationObserver,
  IntersectionObserver: IntersectionObserverRef,
  styleText = "",
  logger,
  now: nowRef = now,
  requestIdleCallback: requestIdleCallbackOverride,
  cancelIdleCallback: cancelIdleCallbackOverride,
  renderCacheMaxBytes: renderCacheMaxBytesOverride = MAX_RENDER_CACHE_BYTES,
  offscreenRenderMaxBytes: offscreenRenderMaxBytesOverride = MAX_RENDER_CACHE_BYTES,
  hostVersion,
  readerReady = false
}: CreateReaderControllerOptions): ReaderController {
  let observer: MutationObserver | undefined;
  let stopScrollTargetTracking: (() => void) | undefined;
  let outlineController: AnnotationOutlineController | undefined;
  let escapeScrollRecovery: { comment: HTMLElement; recovery: EscapeScrollRecovery } | undefined;
  let visibilityObserver: IntersectionObserver | undefined;
  let styleElement: HTMLStyleElement | undefined;
  let safetyTimer: number | undefined;
  let renderingPausedGlobally = false;
  let pasteHandler: EventListener | undefined;
  let annotationScrollbarHandler: EventListener | undefined;
  let selectedAnnotationScroller: HTMLElement | null = null;
  let previewScrollbarInteraction = false;
  let annotationScrollbarReleaseTimer: number | undefined;
  let fastEditorEntryHandler: EventListener | undefined;
  let fastEditorClosedHandler: EventListener | undefined;
  let fastEditorExitHandler: EventListener | undefined;
  let fastEditorContextMenuHandler: EventListener | undefined;
  let fastEditorWindowBlurHandler: EventListener | undefined;
  let fastEditorWindowFocusHandler: EventListener | undefined;
  let skipNextFastEditorWindowBlur = false;
  let fastEditorFocusFrame: number | undefined;
  let popupRepositionFrame: number | undefined;
  let focusInHandler: EventListener | undefined;
  let focusOutHandler: EventListener | undefined;
  let editingResumeTimer: number | undefined;
  let editingRemovalObserver: MutationObserver | undefined;
  let pausedComment: HTMLElement | undefined;
  let editPauseStartedAt = 0;
  let pausedMutationDiagnosticsTimer: number | undefined;
  let pausedMutationDiagnostics: PausedMutationDiagnostics | undefined;
  let preparedPopups = new WeakSet<HTMLElement>();
  const popupRevealTasks = new Map<HTMLElement, PopupRevealTask>();
  const popupRevealDeadlines = new Map<HTMLElement, number>();
  let observedComments = new WeakSet<HTMLElement>();
  let visibleComments = new WeakSet<HTMLElement>();
  let visibilityKnownComments = new WeakSet<HTMLElement>();
  let eagerComments = new WeakSet<HTMLElement>();
  let pendingRenderNodes = new Set<HTMLElement>();
  let idleRenderHandle: number | undefined;
  let pendingAddedCommentRoots = new Set<HTMLElement>();
  let addedCommentScanTimer: number | undefined;
  let lazyRenderDiagnosticSamples: RenderDiagnosticSample[] = [];
  const renderCache = new Map<RenderCacheKey, CachedRender>();
  const renderedState = new WeakMap<HTMLElement, Pick<CachedRender, "source" | "mathEnabled" | "mathOutput" | "svgEnabled" | "mermaidEnabled" | "linkedImagePreviewEnabled">>();
  let mountedLinkedImagePreviewEnabled = settings.isLinkedImagePreviewEnabled?.() ?? true;
  const renderCacheMaxBytes = Math.max(0, Number(renderCacheMaxBytesOverride) || 0);
  const offscreenRenderMaxBytes = Math.max(0, Number(offscreenRenderMaxBytesOverride) || 0);
  const renderedNodeWeights = new WeakMap<HTMLElement, number>();
  const offscreenRenderedNodes = new Map<HTMLElement, number>();
  let renderCacheBytes = 0;
  let offscreenRenderedBytes = 0;
  let activeRenderStrategy: ActiveRenderStrategy | undefined;
  let shutdownCleanupFailures: string[] = [];
  // Keep the startup root for observation; shutdown also discovers live roots
  // because Zotero may replace the Reader document body while the plugin runs.
  const root = getReaderRoot(reader);
  const documentRef = root?.ownerDocument ?? reader.document ?? globalThis.document;
  const windowRef = documentRef.defaultView ?? globalThis.window;
  const linkedImages = loadLinkedImage ? createLinkedImageLoader({
    load: loadLinkedImage, IntersectionObserver: windowRef?.IntersectionObserver,
    isImageEnabled: image => !image.matches(".annotation-markdown-linked-image-content") ||
      (settings.isLinkedImagePreviewEnabled?.() ?? true)
  }) : undefined;
  const svgViewer = createSvgPreviewViewer({
    document: documentRef,
    styleText,
    isEnabled: () => Boolean(settings.isSvgEnabled?.() || settings.isMermaidEnabled?.()) && isAnyRenderingEnabled(),
    isLinkedImageEnabled: isAnyRenderingEnabled,
    beforeOpen: () => adapter.closeActiveFastEditor?.() ?? true
  });
  const imageBadgeCache = new Map<string, ImageCounts>();
  const svgBadges = createSvgAnnotationBadges({
    reader,
    document: documentRef,
    MutationObserver: MutationObserverRef,
    isEnabled: isAnyRenderingEnabled,
    getLocale,
    getImageCounts(source) {
      const cached = imageBadgeCache.get(source);
      if (cached !== undefined) return cached;
      let value: ImageCounts = { img: 0, svg: 0 };
      try {
        // Template content is inert, including image URLs. Badge discovery
        // must never fetch offscreen images or wait for their load outcome.
        const template = documentRef.createElement("template");
        template.innerHTML = renderer.render(source);
        value = countRenderedImages(template.content);
      } catch {
        // A bad comment must not interrupt page annotation discovery.
      }
      if (imageBadgeCache.size >= 256) imageBadgeCache.clear();
      imageBadgeCache.set(source, value);
      return value;
    }
  });
  const IntersectionObserverCtor = IntersectionObserverRef ?? windowRef?.IntersectionObserver ?? globalThis.IntersectionObserver;
  const requestIdleCallbackRef = requestIdleCallbackOverride ??
    windowRef.requestIdleCallback?.bind(windowRef) as RequestIdleCallbackLike | undefined;
  const cancelIdleCallbackRef = cancelIdleCallbackOverride ??
    windowRef.cancelIdleCallback?.bind(windowRef) as CancelIdleCallbackLike | undefined;
  const nativeRowLazyController = createNativeAnnotationRowLazyController({
    getPageWindow: () => reader._iframeWindow ?? windowRef,
    document: documentRef,
    MutationObserver: MutationObserverRef,
    hostVersion,
    isEnabled: () => (
      settings.isEnabled() && Boolean(settings.isNativeRowLazyEnabled?.())
    ),
    logger
  });

  function renderNode(node: HTMLElement): RenderDiagnosticSample | undefined {
    const diagnosticsEnabled = isPerformanceDiagnosticsEnabled();
    const totalStartedAt = diagnosticsEnabled ? nowRef() : 0;
    let markdownDurationMs = 0;
    let domDurationMs = 0;
    let sourceChars = 0;
    let cachedRender = false;

    try {
      if (!isCommentRenderingEnabled(node)) {
        if (adapter.isRendered(node) || adapter.hasPreview?.(node)) {
          if (adapter.restoreSourceDomForEditing) {
            adapter.restoreSourceDomForEditing(node);
          } else {
            adapter.restoreSourceText(node);
          }
        }
        deleteCachedRender(node);
        return;
      }

      if (adapter.isEditable(node)) {
        return;
      }

      const source = adapter.getSourceText(node);
      sourceChars = source.length;
      if (!source.trim()) {
        if (adapter.isRendered(node) || adapter.hasPreview?.(node)) {
          if (adapter.restoreSourceDomForEditing) {
            adapter.restoreSourceDomForEditing(node);
          } else {
            adapter.restoreSourceText(node);
          }
        }
        deleteCachedRender(node);
        removeOffscreenRenderedNode(node);
        renderedNodeWeights.delete(node);
        return;
      }

      const mathEnabled = Boolean(settings.isMathEnabled?.() ?? true);
      const mathOutput = settings.getMathOutput?.() ?? "htmlAndMathml";
      const svgEnabled = Boolean(settings.isSvgEnabled?.());
      const mermaidEnabled = Boolean(settings.isMermaidEnabled?.());
      const linkedImagePreviewEnabled = settings.isLinkedImagePreviewEnabled?.() ?? true;
      const cached = getCachedRender(node);
      if (cached?.source === source && cached?.mathEnabled === mathEnabled && cached?.mathOutput === mathOutput && cached?.svgEnabled === svgEnabled && cached?.mermaidEnabled === mermaidEnabled && cached?.linkedImagePreviewEnabled === linkedImagePreviewEnabled) {
        cachedRender = true;
        renderedNodeWeights.set(node, cached.sizeBytes ?? estimateRenderCacheBytes(cached));
        const domStartedAt = diagnosticsEnabled ? nowRef() : 0;
        adapter.applyRenderedHtml(node, cached.html);
        linkedImages?.observe(node);
        renderedState.set(node, { source, mathEnabled, mathOutput, svgEnabled, mermaidEnabled, linkedImagePreviewEnabled });
        if (diagnosticsEnabled) {
          domDurationMs = Math.max(0, nowRef() - domStartedAt);
          return createRenderDiagnosticSample();
        }
        return undefined;
      }

      const markdownStartedAt = diagnosticsEnabled ? nowRef() : 0;
      const html = renderer.render(source);
      if (diagnosticsEnabled) {
        markdownDurationMs = Math.max(0, nowRef() - markdownStartedAt);
      }
      setCachedRender(node, { source, mathEnabled, mathOutput, svgEnabled, mermaidEnabled, linkedImagePreviewEnabled, html });
      const domStartedAt = diagnosticsEnabled ? nowRef() : 0;
      adapter.applyRenderedHtml(node, html);
      linkedImages?.observe(node);
      renderedState.set(node, { source, mathEnabled, mathOutput, svgEnabled, mermaidEnabled, linkedImagePreviewEnabled });
      if (diagnosticsEnabled) {
        domDurationMs = Math.max(0, nowRef() - domStartedAt);
        return createRenderDiagnosticSample();
      }
    } catch {
      if (adapter.isRendered(node)) {
        adapter.restoreSourceText(node);
      }
      deleteCachedRender(node);
    }

    return undefined;

    function createRenderDiagnosticSample(): RenderDiagnosticSample {
      return {
        totalDurationMs: Math.max(0, nowRef() - totalStartedAt),
        markdownDurationMs,
        domDurationMs,
        sourceChars,
        cached: cachedRender
      };
    }
  }

  return {
    start() {
      const readyPromise = getReaderReadyPromise();
      if (readyPromise) {
        return readyPromise.then(() => {
          startNow(() => this.renderNow());
        });
      }

      startNow(() => this.renderNow());
      return Promise.resolve();
    },

    renderNow() {
      if (isRenderingPaused()) {
        logEditLifecycle("renderNow skipped while paused");
        return;
      }

      const diagnosticsEnabled = isPerformanceDiagnosticsEnabled();
      const startedAt = diagnosticsEnabled ? nowRef() : 0;
      const nodes = adapter.findCommentNodes(root);
      const nativeNoteEditorComments = diagnosticsEnabled
        ? adapter.countNativeNoteEditorComments?.(root) ?? 0
        : 0;
      const result = handleCommentNodes(nodes);

      if (diagnosticsEnabled) {
        logRenderDiagnostics("renderNow", nodes, result, startedAt, nativeNoteEditorComments);

        if (nativeNoteEditorComments > 0) {
          logger?.log?.(`[annotation-markdown] skipped native note editor comments: ${nativeNoteEditorComments}`);
        }

        if (nodes.length === 0) {
          logger?.log?.(`[annotation-markdown] zero-node DOM summary: ${summarizeDom(root)}`);
        } else {
          logger?.log?.(`[annotation-markdown] matched nodes: ${summarizeNodes(adapter, nodes)}`);
        }
      }
    },

    refresh() {
      linkedImages?.refresh();
      svgViewer.close(false);
      imageBadgeCache.clear();
      svgBadges.refresh();
      clearEscapeScrollRecovery();
      stopScrollTargetTracking?.();
      stopScrollTargetTracking = undefined;
      clearAnnotationScrollbarInteraction();
      injectStyles();
      syncPopupFeatureState();
      cancelQueuedRendering();
      visibilityObserver?.disconnect?.();
      visibilityObserver = undefined;
      observedComments = new WeakSet();
      visibilityKnownComments = new WeakSet();
      eagerComments = new WeakSet();
      activeRenderStrategy = undefined;
      lazyRenderDiagnosticSamples = [];
      resetOffscreenRenderedNodes();
      cancelAddedCommentScan();
      if (observer) {
        observer.disconnect();
        observer = undefined;
      }
      restoreNativePopupStateWhenDisabled();
      preparePopupPositioning(root, { force: true });
      if (!isAnyRenderingEnabled()) {
        svgViewer.stop();
        svgBadges.stop();
        nativeRowLazyController.refresh();
        outlineController?.stop();
        outlineController = undefined;
        adapter.clearRenderedState?.(root);
        styleElement?.remove();
        styleElement = undefined;
        syncPopupFeatureState();
        return;
      }
      svgViewer.start();
      svgBadges.start();
      registerPasteHandler();
      registerAnnotationScrollbarHandlers();
      registerFastEditorHandlers();
      registerEditingPauseHandlers();
      this.renderNow();
      nativeRowLazyController.refresh();
      registerMutationObserver();
      registerScrollTargetTracking();
      registerOutlineTracking();
      outlineController?.sync();
    },

    stop() {
      shutdownCleanupFailures = [];
      runShutdownStep(() => svgViewer.stop());
      runShutdownStep(() => linkedImages?.stop());
      runShutdownStep(() => svgBadges.stop());
      runShutdownStep(() => nativeRowLazyController.stop());
      runShutdownStep(clearEscapeScrollRecovery);
      runShutdownStep(() => outlineController?.stop());
      outlineController = undefined;
      runShutdownStep(() => stopScrollTargetTracking?.());
      stopScrollTargetTracking = undefined;
      runShutdownStep(() => observer?.disconnect());
      observer = undefined;
      runShutdownStep(stopObservingEditingRemoval);
      runShutdownStep(() => visibilityObserver?.disconnect?.());
      visibilityObserver = undefined;
      runShutdownStep(() => {
        if (safetyTimer && windowRef?.clearTimeout) {
          windowRef.clearTimeout(safetyTimer);
        }
      });
      safetyTimer = undefined;
      runShutdownStep(() => {
        if (pasteHandler) {
          root?.removeEventListener?.("paste", pasteHandler, true);
        }
      });
      pasteHandler = undefined;
      runShutdownStep(() => {
        if (annotationScrollbarHandler) {
          for (const type of ANNOTATION_SCROLLBAR_EVENTS) {
            windowRef?.removeEventListener?.(type, annotationScrollbarHandler, true);
          }
        }
      });
      annotationScrollbarHandler = undefined;
      runShutdownStep(clearAnnotationScrollbarInteraction);
      runShutdownStep(() => {
        if (fastEditorEntryHandler) {
          root?.removeEventListener?.("pointerdown", fastEditorEntryHandler, true);
          root?.removeEventListener?.("mousedown", fastEditorEntryHandler, true);
          root?.removeEventListener?.("click", fastEditorEntryHandler, true);
          root?.removeEventListener?.("focusin", fastEditorEntryHandler, true);
        }
        if (fastEditorClosedHandler) {
          root?.removeEventListener?.(FAST_EDITOR_CLOSED_EVENT, fastEditorClosedHandler);
        }
        if (fastEditorExitHandler) {
          for (const type of FAST_EDITOR_EXIT_EVENTS) {
            windowRef?.removeEventListener?.(type, fastEditorExitHandler, true);
          }
        }
        if (fastEditorContextMenuHandler) {
          root?.removeEventListener?.("contextmenu", fastEditorContextMenuHandler, true);
        }
        if (fastEditorWindowBlurHandler) {
          windowRef?.removeEventListener?.("blur", fastEditorWindowBlurHandler);
        }
        if (fastEditorWindowFocusHandler) {
          windowRef?.removeEventListener?.("focus", fastEditorWindowFocusHandler);
        }
      });
      fastEditorEntryHandler = undefined;
      fastEditorClosedHandler = undefined;
      fastEditorExitHandler = undefined;
      fastEditorContextMenuHandler = undefined;
      fastEditorWindowBlurHandler = undefined;
      fastEditorWindowFocusHandler = undefined;
      skipNextFastEditorWindowBlur = false;
      runShutdownStep(() => {
        if (fastEditorFocusFrame !== undefined) {
          windowRef?.cancelAnimationFrame?.(fastEditorFocusFrame);
        }
      });
      fastEditorFocusFrame = undefined;
      runShutdownStep(() => {
        if (popupRepositionFrame !== undefined) {
          windowRef?.cancelAnimationFrame?.(popupRepositionFrame);
        }
      });
      popupRepositionFrame = undefined;
      runShutdownStep(() => {
        if (focusInHandler) {
          root?.removeEventListener?.("focusin", focusInHandler, true);
        }
      });
      focusInHandler = undefined;
      runShutdownStep(() => {
        if (focusOutHandler) {
          root?.removeEventListener?.("focusout", focusOutHandler, true);
        }
      });
      focusOutHandler = undefined;
      runShutdownStep(() => {
        if (editingResumeTimer && windowRef?.clearTimeout) {
          windowRef.clearTimeout(editingResumeTimer);
        }
      });
      editingResumeTimer = undefined;
      runShutdownStep(() => {
        if (pausedMutationDiagnosticsTimer && windowRef?.clearTimeout) {
          windowRef.clearTimeout(pausedMutationDiagnosticsTimer);
        }
      });
      pausedMutationDiagnosticsTimer = undefined;
      pausedMutationDiagnostics = undefined;
      pausedComment = undefined;
      renderingPausedGlobally = false;
      runShutdownStep(clearPopupPositioning);
      runShutdownStep(() => documentRef?.documentElement?.removeAttribute(POPUP_ENABLED_ATTRIBUTE));
      runShutdownStep(cancelQueuedRendering);
      runShutdownStep(cancelAddedCommentScan);
      lazyRenderDiagnosticSamples = [];
      renderCache.clear();
      renderCacheBytes = 0;
      resetOffscreenRenderedNodes();
      const cleanupRoots = collectShutdownRoots();
      logShutdownCleanup("before", cleanupRoots);
      for (const cleanupRoot of cleanupRoots) {
        runShutdownStep(() => adapter.clearRenderedState?.(cleanupRoot));
      }
      logShutdownCleanup("after", cleanupRoots);
      runShutdownStep(() => styleElement?.remove());
      styleElement = undefined;
      logShutdownCleanupFailures();
    }
  };

  function runShutdownStep(callback: () => void): void {
    try {
      callback();
    } catch (error) {
      shutdownCleanupFailures.push(getShutdownFailureReason(error));
    }
  }

  function getShutdownFailureReason(error: unknown): string {
    try {
      return String(error instanceof Error ? error.message : error ?? "unknown error");
    } catch {
      return "unavailable error";
    }
  }

  function logShutdownCleanupFailures(): void {
    if (shutdownCleanupFailures.length === 0 || !logger?.warn) {
      return;
    }

    const reasons = Array.from(new Set(shutdownCleanupFailures)).join(" | ");
    const summary = `skippedSteps=${shutdownCleanupFailures.length} reasons=${reasons}`;
    try {
      logger.warn("Could not fully clean a Zotero Annotation Markdown reader", new Error(summary));
    } catch {
      // Diagnostics must never break reader shutdown.
    }
  }

  function collectShutdownRoots(): Set<ReaderRoot> {
    const cleanupRoots = new Set<ReaderRoot>();
    const addRoot = (
      getRoot: () => ReaderRoot | null | undefined
    ): void => runShutdownStep(() => {
      const cleanupRoot = getRoot();
      if (cleanupRoot) {
        cleanupRoots.add(cleanupRoot);
      }
    });

    addRoot(() => root);
    addRoot(() => getReaderRoot(reader));
    addRoot(() => documentRef?.body);
    addRoot(() => reader?.document?.body);
    addRoot(() => reader?.window?.document?.body);
    addRoot(() => reader?._iframeWindow?.document?.body);
    return cleanupRoots;
  }

  function injectStyles(): void {
    if (!styleText || !documentRef?.head) {
      return;
    }

    let activeStyleElement = styleElement;
    if (!activeStyleElement) {
      activeStyleElement = documentRef.createElement("style");
      activeStyleElement.setAttribute("data-annotation-markdown-style", "true");
      documentRef.head.append(activeStyleElement);
      styleElement = activeStyleElement;
    }

    activeStyleElement.textContent =
      `${styleText}\n${createFontScaleStyle(settings.getFontScale?.() ?? 1)}`;
  }

  function startNow(renderNow: () => void): void {
    adapter.clearRenderedState?.(root);
    if (!isAnyRenderingEnabled()) {
      syncPopupFeatureState();
      styleElement?.remove();
      styleElement = undefined;
      return;
    }
    injectStyles();
    svgViewer.start();
    svgBadges.start();
    syncPopupFeatureState();
    registerPasteHandler();
    registerAnnotationScrollbarHandlers();
    registerFastEditorHandlers();
    registerEditingPauseHandlers();
    preparePopupPositioning(root);
    renderNow();
    nativeRowLazyController.refresh();
    registerMutationObserver();
    registerScrollTargetTracking();
    registerOutlineTracking();
  }

  function registerOutlineTracking(): void {
    if (outlineController) return;
    outlineController = trackAnnotationOutline({
      document: documentRef,
      MutationObserver: MutationObserverRef,
      ResizeObserver: windowRef?.ResizeObserver,
      isEnabled: () => isAnyRenderingEnabled() && (settings.isOutlineEnabled?.() ?? true),
      isNumberingEnabled: () => settings.isOutlineNumberingEnabled?.() ?? false,
      isSmartNumberingEnabled: () => settings.isOutlineSmartNumberingEnabled?.() ?? true,
      isExpanded: () => settings.isOutlineExpanded?.() ?? false,
      setExpanded: expanded => settings.setOutlineExpanded?.(expanded),
      getFontScale: () => settings.getOutlineFontScale?.() ?? 1,
      getLocale
    });
  }

  function registerScrollTargetTracking(): void {
    if (stopScrollTargetTracking) return;
    stopScrollTargetTracking = trackAnnotationScrollTarget({
      document: documentRef,
      MutationObserver: MutationObserverRef,
      ResizeObserver: windowRef?.ResizeObserver,
      isEnabled: () => settings.isEnabled(),
      prepareRow(row) {
        if (isRenderingPaused()) return;
        for (const node of adapter.findCommentNodes(row)) {
          if (!adapter.isRendered(node) || node.querySelector("[data-annotation-markdown-placeholder='true']")) {
            pendingRenderNodes.delete(node);
            eagerComments.delete(node);
            removeOffscreenRenderedNode(node);
            renderNode(node);
          }
        }
      }
    });
  }

  function registerMutationObserver(): void {
    if (isRenderingPaused()) {
      return;
    }

    if (root && MutationObserverRef && !observer) {
      observer = new MutationObserverRef((mutations) => {
        preparePopupPositioningFromMutations(mutations);
        recoverDetachedPopupEditing();
        restoreSidebarSvgBadgesFromMutations(mutations);
        if (isRenderingPaused()) {
          recordPausedMutations(mutations);
          return;
        }

        if (mutations.length > 0 && mutations.every((mutation) => isMutationInsideActiveCommentEditor(mutation, documentRef))) {
          return;
        }

        renderChangedCommentSourcesFromMutations(mutations);
        if (queueAddedCommentScans(mutations)) {
          return;
        }

        if (mutationNeedsSafetyScan(mutations, documentRef)) {
          scheduleSafetyScan(80);
        }
      });
      observer.observe(root, {
        childList: true,
        subtree: true,
        characterData: false,
        ...getLightweightMutationObserverOptions()
      });
      if (pendingAddedCommentRoots.size > 0) {
        scheduleAddedCommentScan();
      }
    }
  }

  function restoreSidebarSvgBadgesFromMutations(mutations: MutationRecord[]): void {
    const rows = new Set<HTMLElement>();
    for (const mutation of mutations) {
      if (mutation.type !== "childList") continue;
      const target = mutation.target.nodeType === 1
        ? mutation.target as Element : mutation.target.parentElement;
      const row = target?.closest<HTMLElement>("[data-sidebar-annotation-id]");
      if (!row?.isConnected || (target !== row &&
          !target?.matches("header, .end, .custom-sections, .preview") &&
          !target?.closest("header"))) continue;
      let removedBadge = false;
      for (const node of mutation.removedNodes ?? []) {
        if (node.nodeType !== 1) continue;
        const element = node as Element;
        if (element.matches("[data-annotation-markdown-svg-badge='sidebar']") ||
            element.querySelector("[data-annotation-markdown-svg-badge='sidebar']")) {
          removedBadge = true;
          break;
        }
      }
      if (!removedBadge) continue;
      rows.add(row);
    }
    for (const row of rows) {
      adapter.syncImageBadge(row.querySelector<HTMLElement>(":scope > .preview > .comment"));
    }
  }

  function renderChangedCommentSourcesFromMutations(mutations: MutationRecord[]): void {
    const comments = new Set<HTMLElement>();
    for (const mutation of mutations) {
      // Zotero updates a reused Content editor in a passive React effect.
      // Text-only child-list changes are deliberately ignored by the generic
      // plugin-mutation filter, but this native source change cannot wait for
      // the sidebar safety scan. A restored sidebar can also receive its new
      // native source after the old preview has already been shown.
      if (mutation.type !== "childList") continue;
      const target = getElementTarget(mutation.target);
      if (!target || target.closest(
        "[data-annotation-markdown-preview='true'], [data-annotation-markdown-fast-editor='true'], [data-annotation-markdown-outline='true']"
      )) continue;
      const comment = adapter.getCommentNodeForTarget?.(target);
      if (!comment || !isCommentRenderingEnabled(comment)) continue;
      if (!adapter.isPopupComment?.(comment) && (
        !target.closest(".content") || !adapter.hasPreview?.(comment) || hasCurrentRenderedOutput(comment)
      )) continue;
      if (!adapter.isEditable(comment) && !adapter.isSuppressed?.(comment)) {
        comments.add(comment);
      }
    }
    renderNodes(Array.from(comments));
  }

  function queueAddedCommentScans(mutations: MutationRecord[]): boolean {
    const immediateNodes: HTMLElement[] = [];
    const immediateSeen = new Set<HTMLElement>();
    let found = false;

    for (const mutation of mutations) {
      for (const addedNode of Array.from(mutation.addedNodes ?? [])) {
        if (!addedNode || !isPotentialAddedCommentRoot(addedNode)) {
          continue;
        }
        found = true;
        const element = getElementTarget(addedNode);
        const containsPopup = Boolean(
          element?.closest(".annotation-popup") ||
          element?.matches(".annotation-popup") ||
          element?.querySelector(".annotation-popup")
        );
        if (containsPopup) {
          for (const node of adapter.findCommentNodes(addedNode)) {
            if (adapter.isPopupComment?.(node) && !immediateSeen.has(node)) {
              immediateSeen.add(node);
              immediateNodes.push(node);
            }
          }
        }

        const scanRoot = getAddedCommentScanRoot(addedNode, mutation.target ?? addedNode);
        if (scanRoot && !containsPopup) {
          pendingAddedCommentRoots.add(scanRoot);
        }
      }
    }

    if (immediateNodes.length > 0) {
      handleCommentNodes(immediateNodes);
    }
    if (pendingAddedCommentRoots.size > 0) {
      scheduleAddedCommentScan();
    }
    return found;
  }

  function getAddedCommentScanRoot(
    addedNode: Node,
    mutationTarget: Node
  ): HTMLElement | null {
    const addedElement = getElementTarget(addedNode);
    const targetElement = getElementTarget(mutationTarget);
    return (
      addedElement?.closest<HTMLElement>(".annotations") ??
      (addedElement?.matches(".annotations") ? addedElement as HTMLElement : null) ??
      addedElement?.querySelector<HTMLElement>(".annotations") ??
      targetElement?.closest<HTMLElement>(".annotations") ??
      addedElement as HTMLElement | null
    );
  }

  function scheduleAddedCommentScan(): void {
    if (addedCommentScanTimer !== undefined) {
      windowRef?.clearTimeout?.(addedCommentScanTimer);
    }
    if (typeof windowRef?.setTimeout !== "function") {
      flushAddedCommentScan();
      return;
    }
    addedCommentScanTimer = windowRef.setTimeout(() => {
      addedCommentScanTimer = undefined;
      flushAddedCommentScan();
    }, ADDED_COMMENT_SCAN_DELAY_MS);
  }

  function flushAddedCommentScan(): void {
    if (!isAnyRenderingEnabled()) {
      pendingAddedCommentRoots.clear();
      return;
    }
    if (isRenderingPaused()) {
      return;
    }
    const roots = Array.from(pendingAddedCommentRoots).filter(candidate => candidate.isConnected);
    pendingAddedCommentRoots.clear();
    const minimalRoots = roots.filter(candidate => (
      !roots.some(other => other !== candidate && other.contains(candidate))
    ));
    const nodes: HTMLElement[] = [];
    const seen = new Set<HTMLElement>();
    for (const scanRoot of minimalRoots) {
      for (const node of adapter.findCommentNodes(scanRoot)) {
        if (!seen.has(node)) {
          seen.add(node);
          nodes.push(node);
        }
      }
    }
    if (nodes.length > 0) {
      handleCommentNodes(nodes);
    }
  }

  function cancelAddedCommentScan(): void {
    if (addedCommentScanTimer !== undefined) {
      windowRef?.clearTimeout?.(addedCommentScanTimer);
    }
    addedCommentScanTimer = undefined;
    pendingAddedCommentRoots.clear();
  }

  function preparePopupPositioning(
    searchRoot: Node | null | undefined,
    { force = false }: { force?: boolean } = {}
  ): void {
    if (!isPopupRenderingEnabled()) {
      return;
    }
    for (const popup of findAnnotationPopups(searchRoot)) {
      schedulePopupReveal(popup, force);
    }
  }

  function preparePopupPositioningFromMutations(
    mutations: MutationRecord[] = []
  ): void {
    if (!isPopupRenderingEnabled()) {
      return;
    }
    for (const mutation of mutations) {
      if (mutation.type === "childList" && !isPluginOwnedMutation(mutation)) {
        const target = getElementTarget(mutation.target);
        const popup = target?.closest(".annotation-popup");
        if (
          popup &&
          isHTMLElement(popup) &&
          !popup.querySelector(".annotation-markdown-editing")
        ) {
          if (popup.hasAttribute(POPUP_READY_ATTRIBUTE)) {
            // React/editor child-list commits can continue indefinitely after
            // the popup is visible. Rendering is handled synchronously later
            // in this observer callback; never revoke READY for the same popup
            // instance or it becomes a hide/reveal feedback loop.
          } else {
            schedulePopupReveal(popup, true);
          }
        }
      }
      if (mutation.type === "attributes" && mutation.attributeName === "id") {
        const target = getElementTarget(mutation.target);
        const popup = target?.closest(".annotation-popup");
        if (popup && isHTMLElement(popup)) {
          schedulePopupReveal(popup, true);
        }
      }
      if (mutation.type === "attributes" && mutation.attributeName === "style") {
        const target = getElementTarget(mutation.target);
        if (
          target?.matches(".annotation-popup") &&
          isHTMLElement(target) &&
          !target.querySelector(".annotation-markdown-editing")
        ) {
          if (target.hasAttribute(POPUP_READY_ATTRIBUTE)) {
            // This popup instance has already completed its hidden render and
            // reveal lifecycle. Zotero may continue refining its transform an
            // arbitrary number of times; allow it to move without ever
            // toggling opacity again. New subtree/ID mutations still start a
            // fresh hidden lifecycle through the branches above.
            continue;
          }
          const layoutSignature = getPopupLayoutSignature(target);
          const activeTask = popupRevealTasks.get(target);
          if (activeTask?.layoutSignature === layoutSignature) {
            // React may commit the same inline transform repeatedly while the
            // popup is positioning. Keep the existing quiet-frame progress;
            // restarting here can prevent the popup from ever settling.
            continue;
          }
          if (activeTask?.renderComplete) {
            // Once Markdown has changed the popup's dimensions, a subsequent
            // host style write is the positioning signal we were waiting for.
            // Begin the quiet-frame gate unless geometry changes again first.
            schedulePopupRevealAfterHostPosition(target);
            continue;
          }
          // A reused popup can still carry the previous ready marker when
          // Zotero starts positioning it for another click. Hide it again and
          // restart stabilization when the host-owned layout actually changes.
          schedulePopupReveal(target, true);
        }
      }

      for (const addedNode of Array.from(mutation.addedNodes ?? [])) {
        const addedElement = getElementTarget(addedNode);
        const containingPopup = addedElement?.closest(".annotation-popup");
        if (containingPopup && isHTMLElement(containingPopup)) {
          schedulePopupReveal(containingPopup, false);
        }

        // A newly mounted popup (or subtree containing one) represents a new
        // host positioning pass even if Zotero recycled the element object.
        preparePopupPositioning(addedNode, { force: true });
      }
    }
  }

  function schedulePopupReveal(
    popup: HTMLElement,
    force: boolean
  ): void {
    if (!force && preparedPopups.has(popup)) {
      return;
    }

    const previousTask = popupRevealTasks.get(popup);
    const repositionAfterRender = previousTask?.repositionAfterRender ?? true;
    const clampBeforeReveal = previousTask?.clampBeforeReveal ||
      (force && preparedPopups.has(popup) && popup.hasAttribute(POPUP_READY_ATTRIBUTE));
    cancelPopupRevealTask(popup, { keepDeadline: true });
    preparedPopups.add(popup);
    popup.removeAttribute(POPUP_READY_ATTRIBUTE);
    popup.setAttribute(POPUP_POSITIONING_ATTRIBUTE, "true");
    outlineController?.sync();
    const task: PopupRevealTask = {
      stableFrames: 0,
      repositionAfterRender,
      clampBeforeReveal,
      awaitingEmptyEditor: previousTask?.awaitingEmptyEditor,
      renderSettlingDeadline: previousTask?.renderSettlingDeadline
    };
    popupRevealTasks.set(popup, task);
    ensurePopupRevealDeadline(popup);

    if (typeof windowRef?.setTimeout === "function") {
      task.timeout = windowRef.setTimeout(() => {
        task.timeout = undefined;
        schedulePopupStabilityFrame(popup, task);
      }, 0);
      return;
    }

    schedulePopupStabilityFrame(popup, task);
  }

  function schedulePopupRevealAfterHostPosition(popup: HTMLElement): void {
    const previousTask = popupRevealTasks.get(popup);
    const clampBeforeReveal = previousTask?.clampBeforeReveal;
    cancelPopupRevealTask(popup, { keepDeadline: true });
    preparedPopups.add(popup);
    popup.removeAttribute(POPUP_READY_ATTRIBUTE);
    popup.setAttribute(POPUP_POSITIONING_ATTRIBUTE, "true");
    outlineController?.sync();
    const task: PopupRevealTask = {
      stableFrames: 0,
      renderComplete: true,
      clampBeforeReveal,
      repositionAfterRender: false,
      renderSettlingDeadline: previousTask?.renderSettlingDeadline,
      layoutSignature: getPopupLayoutSignature(popup)
    };
    popupRevealTasks.set(popup, task);
    ensurePopupRevealDeadline(popup);
    // A host style write is not necessarily the final position. Zotero can
    // commit several transforms over consecutive frames, so require the same
    // quiet-frame gate as the initial popup mount before revealing anything.
    schedulePopupStabilityFrame(popup, task);
  }

  function markPopupRenderComplete(node: HTMLElement): void {
    if (!adapter.isPopupComment?.(node)) {
      return;
    }
    const popup = node.closest(".annotation-popup");
    if (!popup || !isHTMLElement(popup)) {
      return;
    }
    const task = popupRevealTasks.get(popup);
    if (task && !task.renderComplete && !adapter.isEditable(node)) {
      const hasRenderedContent = Boolean(adapter.getSourceText(node).trim());
      const internalReader = reader._internalReader as InternalReaderLike | undefined;
      if (!hasRenderedContent && settings.isFastEditorEnabled?.() &&
        internalReader?._annotationSelectionTriggeredFromView &&
        internalReader?._enableAnnotationDeletionFromComment) {
        // Zotero schedules empty page-origin comment focus after 50 ms. Its
        // editor and our textarea have different heights; finish that handoff
        // while hidden instead of revealing the temporary native shell.
        task.awaitingEmptyEditor = true;
        return;
      }
      task.awaitingEmptyEditor = false;
      task.renderComplete = true;
      task.stableFrames = 0;
      task.layoutSignature = undefined;
      if (!task.renderSettlingDeadline) {
        // Formula rendering can occupy the main thread past the mount timeout.
        // Give the rendered popup its own bounded host-positioning interval;
        // an overdue mount timer must not reveal the pre-render transform.
        task.renderSettlingDeadline = true;
        clearPopupRevealDeadline(popup);
        ensurePopupRevealDeadline(popup);
      }
      if (hasRenderedContent) task.clampBeforeReveal = true;
      if (task.repositionAfterRender && hasRenderedContent) {
        // Both a first mount and a reused popup can have a native transform
        // measured before Markdown. Ask Zotero to measure the rendered size.
        task.repositionAfterRender = false;
        repositionReaderPopups(reader);
      }
      if (task.frame === undefined && task.timeout === undefined) {
        schedulePopupStabilityFrame(popup, task);
      }
    }
  }

  function schedulePopupStabilityFrame(
    popup: HTMLElement,
    task: PopupRevealTask
  ): void {
    if (popupRevealTasks.get(popup) !== task) {
      return;
    }

    if (typeof windowRef?.requestAnimationFrame !== "function") {
      if (task.renderComplete) revealPopup(popup);
      return;
    }

    task.frame = windowRef.requestAnimationFrame(() => {
      task.frame = undefined;
      if (popupRevealTasks.get(popup) !== task) {
        return;
      }
      if (!popup.isConnected) {
        cancelPopupRevealTask(popup);
        return;
      }

      // An old preview in a reused popup can have perfectly stable geometry.
      // Wait for this positioning lifecycle's render, then start fresh frames.
      if (!task.renderComplete) return;

      const layoutSignature = getPopupLayoutSignature(popup);
      if (task.layoutSignature === layoutSignature) {
        task.stableFrames += 1;
      } else {
        task.layoutSignature = layoutSignature;
        task.stableFrames = 1;
      }

      if (task.stableFrames >= POPUP_STABLE_LAYOUT_FRAMES) {
        revealPopup(popup);
        return;
      }
      schedulePopupStabilityFrame(popup, task);
    });
  }

  function revealPopup(popup: HTMLElement): void {
    // A max-wait reveal can run while a quiet-frame callback is still queued.
    // Cancel every remaining callback before making READY permanent for this
    // popup instance.
    const clampBeforeReveal = popupRevealTasks.get(popup)?.clampBeforeReveal;
    cancelPopupRevealTask(popup);
    if (clampBeforeReveal) {
      positionPopupFromNativeAnchor(reader, popup);
      clampPopupToViewport(popup);
    }
    // Mount the outline only after Zotero's popup geometry is stable. It stays
    // hidden until READY is applied below, so popup and outline become visible
    // atomically without inserting DOM during the host positioning lifecycle.
    outlineController?.preparePopup(popup);
    popup.removeAttribute(POPUP_POSITIONING_ATTRIBUTE);
    popup.setAttribute(POPUP_READY_ATTRIBUTE, "true");
    outlineController?.sync();
  }

  function ensurePopupRevealDeadline(popup: HTMLElement): void {
    if (
      popupRevealDeadlines.has(popup) ||
      typeof windowRef?.setTimeout !== "function"
    ) {
      return;
    }

    const deadline = windowRef.setTimeout(() => {
      popupRevealDeadlines.delete(popup);
      if (
        !popup.isConnected ||
        popup.hasAttribute(POPUP_READY_ATTRIBUTE) ||
        !popupRevealTasks.has(popup)
      ) {
        return;
      }
      if (!popupRevealTasks.get(popup)?.renderComplete) {
        renderNodes(adapter.findCommentNodes(popup));
        if (!popupRevealTasks.get(popup)?.renderComplete) {
          // Active native/fast editors may prevent rendering. The bounded
          // fallback can show that editor, but must never expose an old preview.
          adapter.clearRenderedState?.(popup);
        }
      }
      revealPopup(popup);
    }, POPUP_MAX_HIDDEN_MS);
    popupRevealDeadlines.set(popup, deadline);
  }

  function clearPopupRevealDeadline(popup: HTMLElement): void {
    const deadline = popupRevealDeadlines.get(popup);
    if (deadline !== undefined) {
      windowRef?.clearTimeout?.(deadline);
      popupRevealDeadlines.delete(popup);
    }
  }

  function getPopupLayoutSignature(popup: HTMLElement): string {
    return [
      popup.style.transform,
      popup.className,
      popup.offsetWidth,
      popup.offsetHeight
    ].join("|");
  }

  function cancelPopupRevealTask(
    popup: HTMLElement,
    { keepDeadline = false }: { keepDeadline?: boolean } = {}
  ): void {
    const task = popupRevealTasks.get(popup);
    if (task) {
      if (task.frame !== undefined) {
        windowRef?.cancelAnimationFrame?.(task.frame);
      }
      if (task.timeout !== undefined) {
        windowRef?.clearTimeout?.(task.timeout);
      }
      popupRevealTasks.delete(popup);
    }
    if (!keepDeadline) {
      clearPopupRevealDeadline(popup);
    }
  }

  function clearPopupPositioning(): void {
    for (const popup of popupRevealTasks.keys()) {
      cancelPopupRevealTask(popup);
      popup.removeAttribute(POPUP_POSITIONING_ATTRIBUTE);
      popup.removeAttribute(POPUP_READY_ATTRIBUTE);
    }
    for (const popup of popupRevealDeadlines.keys()) {
      clearPopupRevealDeadline(popup);
    }
    for (const cleanupRoot of collectShutdownRoots()) {
      for (const popup of cleanupRoot.querySelectorAll?.(
        `[${POPUP_POSITIONING_ATTRIBUTE}], [${POPUP_READY_ATTRIBUTE}]`
      ) ?? []) {
        popup.removeAttribute(POPUP_POSITIONING_ATTRIBUTE);
        popup.removeAttribute(POPUP_READY_ATTRIBUTE);
      }
    }
    preparedPopups = new WeakSet<HTMLElement>();
  }

  function isPopupRenderingEnabled(): boolean {
    return settings.isPopupEnabled?.() ?? settings.isEnabled();
  }

  function isAnyRenderingEnabled(): boolean {
    return settings.isEnabled() || isPopupRenderingEnabled();
  }

  function isCommentRenderingEnabled(node: HTMLElement): boolean {
    return adapter.isPopupComment?.(node) ? isPopupRenderingEnabled() : settings.isEnabled();
  }

  function syncPopupFeatureState(): void {
    const documentElement = documentRef?.documentElement;
    if (!documentElement) {
      return;
    }
    if (isPopupRenderingEnabled()) {
      documentElement.setAttribute(POPUP_ENABLED_ATTRIBUTE, "true");
      return;
    }
    documentElement.removeAttribute(POPUP_ENABLED_ATTRIBUTE);
    clearPopupPositioning();
  }

  function restoreNativePopupStateWhenDisabled(): void {
    if (isPopupRenderingEnabled()) {
      return;
    }
    const popups = findAnnotationPopups(root);
    for (const popup of popups) {
      // Popup rendering and fast editing are separate preferences. Do not tear
      // down an active textarea merely because Markdown popup rendering is off.
      if (popup.querySelector("[data-annotation-markdown-fast-editor='true']")) {
        continue;
      }
      adapter.clearRenderedState?.(popup);
    }
  }

  function getReaderReadyPromise(): PromiseLike<void> | null {
    if (readerReady) {
      return null;
    }
    if (typeof reader?._waitForReader === "function") {
      return reader._waitForReader();
    }

    if (reader?._initPromise) {
      return reader._initPromise;
    }

    return null;
  }

  function scheduleSafetyScan(delay: number): void {
    if (isRenderingPaused()) {
      return;
    }

    if (!windowRef?.setTimeout) {
      renderNowInternal();
      return;
    }

    if (safetyTimer) {
      windowRef.clearTimeout(safetyTimer);
    }

    safetyTimer = windowRef.setTimeout(() => {
      safetyTimer = undefined;
      renderNowInternal();
    }, delay);
  }

  function renderNowInternal(): void {
    if (isRenderingPaused()) {
      return;
    }

    const nodes = adapter.findCommentNodes(root);
    handleCommentNodes(nodes);
  }

  function handleCommentNodes(
    nodes: HTMLElement[],
    { force = false }: { force?: boolean } = {}
  ): HandleCommentResult {
    refreshMountedLinkedImagePreviews();
    // Popups are short-lived and Zotero can reuse the same DOM node for a new
    // annotation. Render them immediately instead of waiting for a visibility
    // callback that may never fire again for an already-observed node.
    const discoveredPopupNodes = adapter.isPopupComment
      ? nodes.filter((node) => adapter.isPopupComment?.(node))
      : [];
    const popupNodes = isPopupRenderingEnabled() ? discoveredPopupNodes : [];
    const popupFiltered = discoveredPopupNodes.length - popupNodes.length;
    const regularNodes = discoveredPopupNodes.length > 0
      ? nodes.filter((node) => !adapter.isPopupComment?.(node))
      : nodes;
    const popupHandled = renderNodes(popupNodes);
    if (!settings.isEnabled()) {
      // Restore any former sidebar previews, without scheduling sidebar work.
      renderNodes(regularNodes);
      return { mode: "sync", handled: popupHandled, filtered: popupFiltered + regularNodes.length };
    }
    if (regularNodes.length === 0) {
      return { mode: "sync", handled: popupHandled, filtered: popupFiltered };
    }

    if (force || !canLazyRender()) {
      const targetNodes = filterLightweightNodes(regularNodes, { force });
      return {
        mode: "sync",
        handled: popupHandled + renderNodes(targetNodes),
        filtered: popupFiltered + regularNodes.length - targetNodes.length
      };
    }

    if (getActiveRenderStrategy(regularNodes) === "eager") {
      return {
        mode: "eager",
        handled: popupHandled + observeAndQueueEagerNodes(regularNodes),
        filtered: popupFiltered
      };
    }

    return {
      mode: "lazy",
      handled: popupHandled + observeCommentNodes(regularNodes),
      filtered: popupFiltered
    };
  }

  function renderNodes(nodes: HTMLElement[]): number {
    let handled = 0;
    for (const node of nodes) {
      renderNode(node);
      markPopupRenderComplete(node);
      handled += 1;
    }
    return handled;
  }

  function refreshMountedLinkedImagePreviews(): void {
    const enabled = settings.isLinkedImagePreviewEnabled?.() ?? true;
    if (mountedLinkedImagePreviewEnabled === enabled) return;
    mountedLinkedImagePreviewEnabled = enabled;
    // Existing offscreen previews and their retained IMG counts must follow a
    // setting change without waiting for another intersection callback. Keep
    // released previews as placeholders after recalculating their counts.
    for (const node of adapter.findCommentNodes(root)) {
      if (!adapter.hasPreview?.(node) || adapter.isEditable(node)) continue;
      const wasPlaceholder = Boolean(node.querySelector("[data-annotation-markdown-placeholder='true']"));
      renderNode(node);
      if (wasPlaceholder) adapter.releaseRenderedHtml?.(node);
    }
    linkedImages?.refresh();
  }

  function canLazyRender(): boolean {
    return Boolean(root && IntersectionObserverCtor && settings.isEnabled());
  }

  function observeCommentNodes(nodes: HTMLElement[]): number {
    const visibilityObserverRef = getVisibilityObserver();
    if (!visibilityObserverRef) {
      return renderNodes(nodes);
    }

    let handled = 0;
    for (const node of nodes) {
      if (!observedComments.has(node)) {
        observedComments.add(node);
        visibilityObserverRef.observe(node);
        handled += 1;
      } else if (visibleComments.has(node) && !hasCurrentRenderedOutput(node)) {
        // Restoring a cached sidebar row need not cross an intersection
        // threshold, so its changed source cannot rely on another callback.
        if (requestIdleCallbackRef) {
          pendingRenderNodes.add(node);
          scheduleQueuedRendering();
        } else {
          renderNode(node);
        }
        handled += 1;
      }
    }
    return handled;
  }

  function observeAndQueueEagerNodes(nodes: HTMLElement[]): number {
    const handled = observeCommentNodes(nodes);
    if (!requestIdleCallbackRef) {
      renderNodes(nodes.filter((node) => !hasCurrentRenderedOutput(node)));
      return handled;
    }

    for (const node of nodes) {
      if (hasCurrentRenderedOutput(node)) {
        continue;
      }
      eagerComments.add(node);
      pendingRenderNodes.add(node);
    }
    scheduleQueuedRendering();
    return handled;
  }

  function getVisibilityObserver(): IntersectionObserver | undefined {
    if (visibilityObserver || !IntersectionObserverCtor) {
      return visibilityObserver;
    }

    visibilityObserver = new IntersectionObserverCtor((entries: IntersectionObserverEntry[]) => {
      const diagnosticSamples: RenderDiagnosticSample[] = [];
      for (const entry of entries ?? []) {
        const node = entry.target as HTMLElement;
        visibilityKnownComments.add(node);
        if (!entry.isIntersecting) {
          visibleComments.delete(node);
          if (!eagerComments.has(node)) {
            pendingRenderNodes.delete(node);
          }
          if (!isRenderingPaused()) {
            retainOffscreenRenderedNode(node);
          }
          continue;
        }

        removeOffscreenRenderedNode(node);
        visibleComments.add(node);

        if (isRenderingPaused()) {
          logEditLifecycle("lazy render skipped while paused");
          continue;
        }

        if (hasCurrentRenderedOutput(node)) {
          pendingRenderNodes.delete(node);
          eagerComments.delete(node);
          continue;
        }

        if (requestIdleCallbackRef) {
          pendingRenderNodes.add(node);
          scheduleQueuedRendering();
        } else {
          const diagnosticSample = renderNode(node);
          if (diagnosticSample) {
            diagnosticSamples.push(diagnosticSample);
          }
        }
      }

      if (diagnosticSamples.length > 0) {
        logLazyRenderDiagnostics(diagnosticSamples);
      } else if (!isPerformanceDiagnosticsEnabled()) {
        lazyRenderDiagnosticSamples = [];
      }
    }, {
      root: null,
      rootMargin: getLazyRenderRootMargin(),
      threshold: 0
    });

    return visibilityObserver;
  }

  function scheduleQueuedRendering(): void {
    if (
      idleRenderHandle !== undefined ||
      pendingRenderNodes.size === 0 ||
      isRenderingPaused() ||
      !requestIdleCallbackRef
    ) {
      return;
    }

    // Idle work is intentionally bounded so one large sidebar cannot monopolize a frame.
    idleRenderHandle = requestIdleCallbackRef((deadline: IdleDeadlineLike) => {
      idleRenderHandle = undefined;
      if (isRenderingPaused()) {
        return;
      }

      const diagnosticSamples: RenderDiagnosticSample[] = [];
      let rendered = 0;
      while (rendered < MAX_IDLE_RENDER_BATCH) {
        const node = getNextPendingRenderNode();
        if (!node) {
          break;
        }

        pendingRenderNodes.delete(node);
        const wasEager = eagerComments.has(node);
        eagerComments.delete(node);
        const diagnosticSample = renderNode(node);
        if (diagnosticSample) {
          diagnosticSamples.push(diagnosticSample);
        }
        if (wasEager && visibilityKnownComments.has(node) && !visibleComments.has(node)) {
          retainOffscreenRenderedNode(node);
        }
        rendered += 1;
        if (!hasIdleTimeForAnotherRender(deadline)) {
          break;
        }
      }

      if (diagnosticSamples.length > 0) {
        logLazyRenderDiagnostics(diagnosticSamples);
      }

      scheduleQueuedRendering();
    }, { timeout: 1000 });
  }

  function cancelQueuedRendering(): void {
    if (idleRenderHandle !== undefined) {
      cancelIdleCallbackRef?.(idleRenderHandle);
      idleRenderHandle = undefined;
    }
    pendingRenderNodes.clear();
    visibleComments = new WeakSet<HTMLElement>();
    visibilityKnownComments = new WeakSet<HTMLElement>();
    eagerComments = new WeakSet<HTMLElement>();
  }

  function getNextPendingRenderNode(): HTMLElement | undefined {
    const eligible = Array.from(pendingRenderNodes)
      .filter((candidate) => visibleComments.has(candidate) || eagerComments.has(candidate));
    return eligible.find(isSelectedComment) ??
      eligible.find((candidate) => visibleComments.has(candidate)) ??
      eligible[0];
  }

  function hasIdleTimeForAnotherRender(deadline: IdleDeadlineLike): boolean {
    return typeof deadline?.timeRemaining === "function" &&
      deadline.timeRemaining() >= MIN_IDLE_TIME_REMAINING_MS;
  }

  function registerPasteHandler(): void {
    if (!root?.addEventListener || pasteHandler) {
      return;
    }

    pasteHandler = (event: Event) => {
      handlePlainTextPaste(event as ClipboardEvent, adapter, settings, documentRef);
    };
    root.addEventListener("paste", pasteHandler, true);
  }

  function clearAnnotationScrollbarInteraction(): void {
    if (annotationScrollbarReleaseTimer !== undefined) {
      windowRef?.clearTimeout(annotationScrollbarReleaseTimer);
      annotationScrollbarReleaseTimer = undefined;
    }
    selectedAnnotationScroller = null;
    previewScrollbarInteraction = false;
  }

  function registerAnnotationScrollbarHandlers(): void {
    if (!windowRef?.addEventListener || annotationScrollbarHandler) {
      return;
    }
    annotationScrollbarHandler = (event: Event) => {
      if (!isAnyRenderingEnabled()) {
        clearAnnotationScrollbarInteraction();
        return;
      }
      if (event.type === "pointerdown") {
        clearAnnotationScrollbarInteraction();
        const previewScroller = adapter.getPreviewScrollbar?.(event) ??
          adapter.getPreviewMathScrollbar?.(event) ?? null;
        selectedAnnotationScroller = previewScroller ?? adapter.getSelectedAnnotationScrollbar?.(event as PointerEvent) ?? null;
        previewScrollbarInteraction = Boolean(previewScroller);
        // Keep the preview/native editing handlers from consuming the scrollbar
        // gesture, but never prevent its default native scrolling action.
        if (previewScroller) event.stopImmediatePropagation();
        return;
      }
      if (event.type === "mousedown" || event.type === "click") {
        const target = getElementTarget(event.target);
        if (
          (previewScrollbarInteraction && selectedAnnotationScroller?.isConnected &&
            target && (selectedAnnotationScroller.contains(target) || target.contains(selectedAnnotationScroller))) ||
          (adapter.getPreviewScrollbar?.(event) ?? adapter.getPreviewMathScrollbar?.(event))
        ) {
          // Includes the click after releasing a drag over the formula body.
          event.stopImmediatePropagation();
        }
        return;
      }
      const focusedPreviewScroller = event.type === "focusin"
        ? adapter.getPreviewScrollbar?.(event) ?? adapter.getPreviewMathScrollbar?.(event)
        : null;
      if (focusedPreviewScroller) {
        if (selectedAnnotationScroller !== focusedPreviewScroller) clearAnnotationScrollbarInteraction();
        event.stopImmediatePropagation();
        return;
      }
      if (!selectedAnnotationScroller) {
        return;
      }
      if (event.type === "focusin") {
        const target = getElementTarget(event.target);
        if (selectedAnnotationScroller.isConnected && target?.contains(selectedAnnotationScroller)) {
          // Zotero's bubbling FocusManager focusin handler deselects rows when
          // focus moves to the scroller. Keep its selection/expansion untouched
          // without restoring DOM focus or calling selection/scroll APIs.
          event.stopImmediatePropagation();
          return;
        }
        // A real control or another row must remain free to receive focus.
        clearAnnotationScrollbarInteraction();
      } else if (event.type === "pointerup") {
        // Cover focus transitions triggered by release, then discard the guard.
        if (annotationScrollbarReleaseTimer === undefined) {
          annotationScrollbarReleaseTimer = windowRef.setTimeout(clearAnnotationScrollbarInteraction, 0);
        }
      } else {
        clearAnnotationScrollbarInteraction();
      }
    };
    for (const type of ANNOTATION_SCROLLBAR_EVENTS) {
      windowRef.addEventListener(type, annotationScrollbarHandler, true);
    }
  }

  function registerFastEditorHandlers(): void {
    if (
      !root?.addEventListener ||
      fastEditorEntryHandler ||
      fastEditorClosedHandler ||
      fastEditorExitHandler ||
      fastEditorContextMenuHandler ||
      fastEditorWindowBlurHandler ||
      fastEditorWindowFocusHandler
    ) {
      return;
    }

    fastEditorExitHandler = (event: Event) => {
      if (isSvgPreviewControl(event.target) || isSvgViewerTarget(event.target)) return;
      if (
        adapter.isOutlineTarget?.(event.target) &&
        (event.type === "pointerdown" || event.type === "mousedown" || event.type === "focusin")
      ) {
        // The outline's plugin-owned host scope makes Zotero's earlier capture
        // handlers treat it as annotation UI. Let the event reach the actual
        // button; the outline stops bubbling at its own boundary.
        return;
      }
      if (adapter.preserveActiveFastEditorForScrollbar?.(event)) {
        if (event.type === "focusin") {
          // Keep Zotero's focus manager from deselecting/rebuilding the row.
          // The scrollbar retains actual focus; no textarea refocus is needed.
          event.stopImmediatePropagation();
        }
        return;
      }
      if (event.type !== "pointerdown" && event.type !== "focusin") {
        return;
      }
      if (adapter.isFastEditorTarget?.(event.target) || adapter.isOutlineTarget?.(event.target)) {
        const mouseEvent = event as MouseEvent;
        if (event.type === "pointerdown" && mouseEvent.button === 2) {
          // Arm before Gecko transfers focus to its native context menu. The
          // later contextmenu event can arrive after the Reader blur.
          skipNextFastEditorWindowBlur = true;
        }
        return;
      }
      if (!adapter.closeActiveFastEditor?.()) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    fastEditorWindowBlurHandler = (event: Event) => {
      if (adapter.preserveActiveFastEditorForScrollbar?.(event)) {
        return;
      }
      if (skipNextFastEditorWindowBlur) {
        skipNextFastEditorWindowBlur = false;
        return;
      }
      adapter.closeActiveFastEditor?.();
    };
    fastEditorWindowFocusHandler = () => {
      skipNextFastEditorWindowBlur = false;
    };
    fastEditorContextMenuHandler = (event: Event) => {
      if (adapter.isFastEditorTarget?.(event.target)) {
        // Opening Gecko's native context menu briefly blurs the Reader window.
        // That is not an editing exit: keep the textarea mounted so the menu's
        // cut/copy/paste commands still target it.
        skipNextFastEditorWindowBlur = true;
      }
    };

    fastEditorEntryHandler = (event: Event) => {
      if (isSvgPreviewControl(event.target) || isSvgViewerTarget(event.target)) return;
      if (adapter.isFastEditorTarget?.(event.target) || adapter.isOutlineTarget?.(event.target)) {
        return;
      }

      if (event.type === "focusin") {
        const comment = adapter.getCommentNodeForTarget?.(event.target);
        if (comment && adapter.isPopupComment?.(comment)) {
          const annotationID = adapter.getAnnotationIDForTarget?.(event.target);
          if (annotationID && !adapter.getSourceText(comment).trim()) {
            scheduleFastEditorAfterEmptyPopupFocus(annotationID);
          }
          return;
        }
        if (fastEditorFocusFrame !== undefined) {
          windowRef?.cancelAnimationFrame?.(fastEditorFocusFrame);
          fastEditorFocusFrame = undefined;
        }
        const annotationID = adapter.getAnnotationIDForTarget?.(event.target);
        if (annotationID) {
          scheduleFastEditorAfterNativeFocus(annotationID);
        }
        // Zotero must finish its focus-driven state update before we add DOM.
        return;
      }

      const mouseEvent = event as MouseEvent;
      if (mouseEvent.button !== 0) {
        return;
      }

      const comment = adapter.getCommentNodeForTarget?.(event.target);
      const fastEditorOpen = Boolean(
        comment?.querySelector?.("[data-annotation-markdown-fast-editor='true']")
      );
      if (!fastEditorOpen && !adapter.tryShowFastEditorForTarget?.(event.target)) {
        return;
      }

      event.preventDefault();
      event.stopImmediatePropagation();
    };
    fastEditorClosedHandler = (event: Event) => {
      clearEscapeScrollRecovery();
      const detail = getFastEditorClosedDetail(event);
      const eventComment = adapter.getCommentNodeForTarget?.(event.target);
      const currentComment = detail?.committed
        ? adapter.getCommentNodeForAnnotationID?.(detail.annotationID)
        : null;
      // Prefer the live node that actually owned the editor. One annotation can
      // have both sidebar and popup representations, and the generic ID lookup
      // intentionally prefers the sidebar copy.
      const comment = (eventComment?.isConnected ? eventComment : null) ??
        currentComment ??
        pausedComment;
      if (comment) {
        const committedEdit = detail?.committed
          ? { annotationID: detail.annotationID, source: detail.source }
          : undefined;
        if (detail?.committed) {
          for (const representation of adapter.getCommentNodesForAnnotationID?.(
            detail.annotationID
          ) ?? [comment]) {
            adapter.setCommittedSource?.(representation, detail.source);
          }
          // A newly saved empty comment can be replaced by Zotero before this
          // close event bubbles. Resume against the live node, not the detached
          // editor node captured when rendering was paused.
          pausedComment = comment;
        }
        if (adapter.isPopupComment?.(comment) && !isPopupRenderingEnabled()) {
          // The popup renderer may be disabled while fast editing remains
          // enabled. Reveal Zotero's source shell after the textarea closes.
          adapter.restoreSourceDomForEditing?.(comment);
        }
        if (detail?.reason === "escape") {
          escapeScrollRecovery = {
            comment,
            recovery: createAnnotationEscapeRecovery({
              document: documentRef,
              getComment: () => adapter.getCommentNodeForAnnotationID?.(detail.annotationID) ?? comment,
              isEnabled: () => isCommentRenderingEnabled(comment)
            })
          };
        }
        scheduleEditingResume(comment, Boolean(
          detail?.committed &&
          detail.startedEmpty &&
          detail.source.trim() &&
          adapter.isPopupComment?.(comment)
        ), committedEdit);
      }
    };

    root.addEventListener("pointerdown", fastEditorEntryHandler, true);
    root.addEventListener("mousedown", fastEditorEntryHandler, true);
    root.addEventListener("click", fastEditorEntryHandler, true);
    root.addEventListener("focusin", fastEditorEntryHandler, true);
    root.addEventListener("contextmenu", fastEditorContextMenuHandler, true);
    root.addEventListener(FAST_EDITOR_CLOSED_EVENT, fastEditorClosedHandler);
    for (const type of FAST_EDITOR_EXIT_EVENTS) {
      windowRef?.addEventListener?.(type, fastEditorExitHandler, true);
    }
    windowRef?.addEventListener?.("blur", fastEditorWindowBlurHandler);
    windowRef?.addEventListener?.("focus", fastEditorWindowFocusHandler);
  }

  function scheduleFastEditorAfterNativeFocus(annotationID: string): void {
    if (!adapter.tryShowFastEditorForAnnotationID) {
      return;
    }

    if (fastEditorFocusFrame !== undefined) {
      windowRef?.cancelAnimationFrame?.(fastEditorFocusFrame);
    }

    const openCurrentEditor = () => {
      fastEditorFocusFrame = undefined;
      adapter.tryShowFastEditorForAnnotationID?.(annotationID);
    };
    if (typeof windowRef?.requestAnimationFrame === "function") {
      fastEditorFocusFrame = windowRef.requestAnimationFrame(openCurrentEditor);
      return;
    }

    Promise.resolve().then(openCurrentEditor);
  }

  function scheduleFastEditorAfterEmptyPopupFocus(annotationID: string): void {
    if (!adapter.tryShowFastEditorForEmptyPopupAnnotationID) {
      return;
    }

    if (fastEditorFocusFrame !== undefined) {
      windowRef?.cancelAnimationFrame?.(fastEditorFocusFrame);
    }

    let framesRemaining = EMPTY_POPUP_EDITOR_SETTLE_FRAMES;
    const openStablePopupEditor = () => {
      fastEditorFocusFrame = undefined;
      framesRemaining -= 1;
      if (framesRemaining > 0 && typeof windowRef?.requestAnimationFrame === "function") {
        fastEditorFocusFrame = windowRef.requestAnimationFrame(openStablePopupEditor);
        return;
      }

      if (adapter.tryShowFastEditorForEmptyPopupAnnotationID?.(annotationID)) {
        settleEmptyPopupEditorBeforeReveal(annotationID);
      }
    };

    if (typeof windowRef?.requestAnimationFrame === "function") {
      fastEditorFocusFrame = windowRef.requestAnimationFrame(openStablePopupEditor);
      return;
    }

    Promise.resolve().then(() => Promise.resolve().then(openStablePopupEditor));
  }

  function settleEmptyPopupEditorBeforeReveal(annotationID: string): void {
    const comment = adapter.getCommentNodesForAnnotationID?.(annotationID)
      .find(node => adapter.isPopupComment?.(node));
    const popup = comment?.closest(".annotation-popup");
    if (!popup || !isHTMLElement(popup)) return;
    const task = popupRevealTasks.get(popup);
    if (!task?.awaitingEmptyEditor || popup.hasAttribute(POPUP_READY_ATTRIBUTE)) return;
    task.awaitingEmptyEditor = false;
    task.renderComplete = true;
    task.stableFrames = 0;
    task.layoutSignature = undefined;
    task.repositionAfterRender = false;
    task.clampBeforeReveal = true;
    if (task.frame !== undefined) windowRef?.cancelAnimationFrame?.(task.frame);
    const afterEditorLayout = () => {
      task.frame = undefined;
      if (popupRevealTasks.get(popup) !== task || !popup.isConnected) return;
      repositionReaderPopups(reader);
      schedulePopupStabilityFrame(popup, task);
    };
    // showFastEditor queued textarea sizing/focus first. Measure after that
    // callback, then apply the same quiet-frame gate as a rendered comment.
    if (typeof windowRef?.requestAnimationFrame === "function") {
      task.frame = windowRef.requestAnimationFrame(afterEditorLayout);
    } else {
      afterEditorLayout();
    }
  }

  function registerEditingPauseHandlers(): void {
    if (!root?.addEventListener || focusInHandler || focusOutHandler) {
      return;
    }

    focusInHandler = (event: Event) => {
      const comment = adapter.getCommentNodeForTarget?.(event.target);
      if (comment && adapter.isCommentEditorTarget?.(event.target)) {
        pauseRenderingForEditing(comment);
      }
    };

    focusOutHandler = (event: Event) => {
      const target = getElementTarget(event.target);
      if (!pausedComment || !target || !pausedComment.contains(target)) {
        return;
      }

      scheduleEditingResume(pausedComment);
    };

    root.addEventListener("focusin", focusInHandler, true);
    root.addEventListener("focusout", focusOutHandler, true);

    const activeComment = adapter.getCommentNodeForTarget?.(documentRef?.activeElement);
    if (activeComment && root?.contains?.(activeComment) && adapter.isCommentEditorTarget?.(documentRef.activeElement)) {
      pauseRenderingForEditing(activeComment);
    }
  }

  function pauseRenderingForEditing(comment: HTMLElement): void {
    clearEscapeScrollRecovery();
    if (pausedComment === comment) {
      return;
    }

    const wasRenderingPausedGlobally = renderingPausedGlobally;
    stopObservingEditingRemoval();
    pausedComment = comment;
    renderingPausedGlobally = !adapter.isPopupComment?.(comment);
    removeOffscreenRenderedNode(comment);
    editPauseStartedAt = nowRef();

    if (safetyTimer && windowRef?.clearTimeout) {
      windowRef.clearTimeout(safetyTimer);
      safetyTimer = undefined;
    }

    if (editingResumeTimer && windowRef?.clearTimeout) {
      windowRef.clearTimeout(editingResumeTimer);
      editingResumeTimer = undefined;
    }

    // Sidebar editors can make high-frequency host mutations, so they pause
    // both discovery paths globally. Popup editors stay locally isolated: the
    // mutation observer must remain connected so a popup removed without a
    // focusout cannot strand all future rendering.
    if (renderingPausedGlobally) {
      disconnectMutationObserverForEditing();
      disconnectVisibilityObserverForEditing();
      observeEditingRemoval(comment);
    } else if (wasRenderingPausedGlobally) {
      restoreLazyObservationAfterEditing();
      registerMutationObserver();
    }
    if (!adapter.isFastEditorTarget?.(documentRef.activeElement)) {
      if (adapter.restoreSourceDomForEditing) {
        adapter.restoreSourceDomForEditing(comment);
      } else {
        adapter.restoreSourceText?.(comment);
      }
    }
    logEditLifecycle("pause");
  }

  function observeEditingRemoval(comment: HTMLElement): void {
    if (!MutationObserverRef) return;

    // Watch the path out of the editor without observing edits in its subtree.
    editingRemovalObserver = new MutationObserverRef(() => {
      if (pausedComment === comment && !comment.isConnected && editingResumeTimer === undefined) {
        scheduleEditingResume(comment);
      }
    });
    for (let parent = comment.parentNode; parent; parent = parent.parentNode) {
      editingRemovalObserver.observe(parent, { childList: true });
    }
  }

  function stopObservingEditingRemoval(): void {
    editingRemovalObserver?.disconnect();
    editingRemovalObserver = undefined;
  }

  function scheduleEditingResume(
    comment: HTMLElement,
    repositionPopupAfterRender = false,
    committedEdit?: CommittedAnnotationEdit
  ): void {
    if (!windowRef?.setTimeout) {
      resumeRenderingAfterEditing(comment, repositionPopupAfterRender, committedEdit);
      return;
    }

    if (editingResumeTimer) {
      windowRef.clearTimeout(editingResumeTimer);
    }

    editingResumeTimer = windowRef.setTimeout(() => {
      editingResumeTimer = undefined;
      resumeRenderingAfterEditing(comment, repositionPopupAfterRender, committedEdit);
    }, 0);
  }

  function resumeRenderingAfterEditing(
    comment: HTMLElement,
    repositionPopupAfterRender = false,
    committedEdit?: CommittedAnnotationEdit
  ): void {
    if (adapter.hasActiveFastEditor?.()) {
      clearEscapeScrollRecovery();
      return;
    }
    const activeComment = adapter.getCommentNodeForTarget?.(documentRef?.activeElement);
    if (activeComment && adapter.isCommentEditorTarget?.(documentRef.activeElement)) {
      pauseRenderingForEditing(activeComment);
      return;
    }

    if (pausedComment !== comment) {
      clearEscapeScrollRecovery();
      return;
    }

    flushPausedMutationDiagnostics();
    const pausedForMs = Math.max(0, nowRef() - editPauseStartedAt).toFixed(1);
    const detachedSidebarComment = renderingPausedGlobally && !comment.isConnected;
    stopObservingEditingRemoval();
    pausedComment = undefined;
    renderingPausedGlobally = false;
    adapter.finishEditing?.(comment);
    const renderTargets = committedEdit
      ? adapter.getCommentNodesForAnnotationID?.(committedEdit.annotationID) ?? [comment]
      : comment.isConnected ? [comment] : [];
    if (committedEdit) {
      for (const representation of renderTargets) {
        adapter.setCommittedSource?.(representation, committedEdit.source);
      }
      // Sidebar and popup representations intentionally share this cache key.
      // Drop the previous source before rendering every connected copy.
      deleteCachedRender(comment);
    }
    const startedAt = isPerformanceDiagnosticsEnabled() ? nowRef() : 0;
    const result = renderTargets.length > 0 ? handleCommentNodes(renderTargets, { force: true }) : undefined;
    svgBadges.refresh();
    if (repositionPopupAfterRender) schedulePopupRepositionAfterRender(comment);
    if (escapeScrollRecovery?.comment === comment) escapeScrollRecovery.recovery.afterRender();
    if (isPerformanceDiagnosticsEnabled()) {
      logger?.log?.(
        `[annotation-markdown] edit resume pausedForMs=${pausedForMs} ` +
        `handled=${result?.handled ?? 0} durationMs=${Math.max(0, nowRef() - startedAt).toFixed(1)}`
      );
    }
    if (detachedSidebarComment) {
      renderNowInternal();
    } else {
      restoreLazyObservationAfterEditing();
    }
    registerMutationObserver();
  }

  function schedulePopupRepositionAfterRender(comment: HTMLElement): void {
    const reposition = () => {
      popupRepositionFrame = undefined;
      if (!comment.isConnected || !adapter.isPopupComment?.(comment)) {
        return;
      }
      const popup = comment.closest(".annotation-popup");
      if (!popup || !isHTMLElement(popup)) {
        return;
      }
      repositionReaderPopups(reader);
      schedulePopupViewportClamp(popup);
    };

    if (typeof windowRef?.requestAnimationFrame === "function") {
      if (popupRepositionFrame !== undefined) {
        windowRef.cancelAnimationFrame?.(popupRepositionFrame);
      }
      popupRepositionFrame = windowRef.requestAnimationFrame(reposition);
      return;
    }

    reposition();
  }

  function schedulePopupViewportClamp(popup: HTMLElement): void {
    const clamp = () => {
      popupRepositionFrame = undefined;
      const livePopup = popup.isConnected
        ? popup
        : findAnnotationPopups(root)[0];
      if (livePopup) clampPopupToViewport(livePopup);
    };

    if (typeof windowRef?.requestAnimationFrame === "function") {
      popupRepositionFrame = windowRef.requestAnimationFrame(clamp);
      return;
    }

    clamp();
  }

  function isRenderingPaused(): boolean {
    return renderingPausedGlobally;
  }

  function recoverDetachedPopupEditing(): void {
    if (
      !pausedComment ||
      pausedComment.isConnected ||
      !adapter.isPopupComment?.(pausedComment)
    ) {
      return;
    }

    if (editingResumeTimer && windowRef?.clearTimeout) {
      windowRef.clearTimeout(editingResumeTimer);
      editingResumeTimer = undefined;
    }
    adapter.finishEditing?.(pausedComment);
    pausedComment = undefined;
    renderingPausedGlobally = false;
    logEditLifecycle("detached popup recovered");
  }

  function clearEscapeScrollRecovery(): void {
    escapeScrollRecovery?.recovery.stop();
    escapeScrollRecovery = undefined;
  }

  function filterLightweightNodes(
    nodes: HTMLElement[],
    { force = false }: { force?: boolean } = {}
  ): HTMLElement[] {
    if (force || !isLightweightModeEnabled()) {
      return nodes;
    }

    const targetNodes = nodes.filter((node) => isLightweightRenderTarget(node, documentRef));
    const targetSet = new Set(targetNodes);
    for (const node of nodes) {
      if (!targetSet.has(node) && adapter.isRendered(node)) {
        adapter.restoreSourceText(node);
        deleteCachedRender(node);
      }
    }

    return targetNodes;
  }

  function isPerformanceDiagnosticsEnabled(): boolean {
    return Boolean(settings.isPerformanceDiagnosticsEnabled?.());
  }

  function isLightweightModeEnabled(): boolean {
    return Boolean(settings.isLightweightModeEnabled?.());
  }

  function getActiveRenderStrategy(nodes: HTMLElement[]): ActiveRenderStrategy {
    if (activeRenderStrategy) {
      return activeRenderStrategy;
    }

    const configured = settings.getRenderStrategy?.() ?? "lazy";
    if (configured === "eager" || configured === "lazy") {
      activeRenderStrategy = configured;
      return activeRenderStrategy;
    }

    let sourceChars = 0;
    for (const node of nodes) {
      sourceChars += adapter.getSourceText(node).length;
      if (sourceChars > AUTO_EAGER_MAX_SOURCE_CHARS) {
        break;
      }
    }
    activeRenderStrategy = nodes.length <= AUTO_EAGER_MAX_ANNOTATIONS &&
      sourceChars <= AUTO_EAGER_MAX_SOURCE_CHARS
      ? "eager"
      : "lazy";
    return activeRenderStrategy;
  }

  function getLightweightMutationObserverOptions(): MutationObserverInit {
    if (!isLightweightModeEnabled()) {
      return {
        attributes: true,
        attributeFilter: ["id", "style"]
      };
    }

    return {
      attributes: true,
      attributeFilter: ["class", "aria-selected", "id", "style"]
    };
  }

  function logRenderDiagnostics(
    label: string,
    nodes: HTMLElement[],
    result: HandleCommentResult,
    startedAt: number,
    nativeNoteEditorComments: number
  ): void {
    const durationMs = Math.max(0, nowRef() - startedAt).toFixed(1);
    logger?.log?.(
      `[annotation-markdown] perf ${label} nodes=${nodes.length} handled=${result?.handled ?? 0} ` +
      `mode=${result?.mode ?? "unknown"} filtered=${result?.filtered ?? 0} ` +
      `nativeNoteEditorComments=${nativeNoteEditorComments} durationMs=${durationMs}`
    );
  }

  function logLazyRenderDiagnostics(samples: RenderDiagnosticSample[]): void {
    lazyRenderDiagnosticSamples.push(...samples);
    const totals = lazyRenderDiagnosticSamples.map((sample) => sample.totalDurationMs);
    const markdownMs = sumDiagnosticMetric(lazyRenderDiagnosticSamples, "markdownDurationMs");
    const domMs = sumDiagnosticMetric(lazyRenderDiagnosticSamples, "domDurationMs");
    const cachedNodes = lazyRenderDiagnosticSamples.filter((sample) => sample.cached).length;
    const slowNodes = totals.filter((durationMs) => durationMs >= 16).length;
    const sourceChars = sumDiagnosticMetric(lazyRenderDiagnosticSamples, "sourceChars");

    logger?.log?.(
      `[annotation-markdown] perf lazyRender batchNodes=${samples.length} ` +
      `totalNodes=${lazyRenderDiagnosticSamples.length} cachedNodes=${cachedNodes} ` +
      `markdownMs=${markdownMs.toFixed(1)} domMs=${domMs.toFixed(1)} ` +
      `p50Ms=${percentile(totals, 0.5).toFixed(1)} ` +
      `p95Ms=${percentile(totals, 0.95).toFixed(1)} ` +
      `maxMs=${Math.max(...totals).toFixed(1)} slowNodes=${slowNodes} sourceChars=${sourceChars} ` +
      `mountedPreviews=${countNodes("[data-annotation-markdown-rendered='true']")} ` +
      `placeholders=${countNodes("[data-annotation-markdown-placeholder='true']")} ` +
      `cacheEntries=${renderCache.size} cacheBytes=${renderCacheBytes} ` +
      `offscreenEntries=${offscreenRenderedNodes.size} offscreenBytes=${offscreenRenderedBytes}`
    );
  }

  function hasCurrentRenderedOutput(node: HTMLElement): boolean {
    if (!adapter.isRendered(node)) return false;
    // Mounted previews can outlive both the HTML cache and a sidebar tab.
    // Source changes must invalidate the scheduling shortcut as settings do.
    const rendered = renderedState.get(node);
    return rendered?.source === adapter.getSourceText(node) &&
      rendered.mathEnabled === Boolean(settings.isMathEnabled?.() ?? true) &&
      rendered.mathOutput === (settings.getMathOutput?.() ?? "htmlAndMathml") &&
      rendered.svgEnabled === Boolean(settings.isSvgEnabled?.()) &&
      rendered.mermaidEnabled === Boolean(settings.isMermaidEnabled?.()) &&
      rendered.linkedImagePreviewEnabled === (settings.isLinkedImagePreviewEnabled?.() ?? true);
  }

  function getCachedRender(node: HTMLElement): CachedRender | undefined {
    const key = getRenderCacheKey(node);
    const cached = renderCache.get(key);
    if (!cached) {
      return undefined;
    }

    renderCache.delete(key);
    renderCache.set(key, cached);
    return cached;
  }

  function setCachedRender(node: HTMLElement, cached: CachedRender): void {
    const key = getRenderCacheKey(node);
    removeCachedRender(key);

    const sizeBytes = estimateRenderCacheBytes(cached);
    renderedNodeWeights.set(node, sizeBytes);
    if (sizeBytes > renderCacheMaxBytes) {
      return;
    }

    renderCache.set(key, { ...cached, sizeBytes });
    renderCacheBytes += sizeBytes;
    while (renderCacheBytes > renderCacheMaxBytes && renderCache.size > 0) {
      const oldestKey = renderCache.keys().next().value;
      if (oldestKey === undefined) {
        break;
      }
      removeCachedRender(oldestKey);
    }
  }

  function deleteCachedRender(node: HTMLElement): void {
    removeCachedRender(getRenderCacheKey(node));
  }

  function removeCachedRender(key: RenderCacheKey): void {
    const cached = renderCache.get(key);
    if (!cached) {
      return;
    }

    renderCacheBytes = Math.max(
      0,
      renderCacheBytes - (cached.sizeBytes ?? estimateRenderCacheBytes(cached))
    );
    renderCache.delete(key);
  }

  function getRenderCacheKey(node: HTMLElement): RenderCacheKey {
    const annotationId = node.closest("[data-annotation-id]")
      ?.getAttribute("data-annotation-id") ??
      adapter.getAnnotationIDForTarget?.(node);
    return annotationId ? `annotation:${annotationId}` : node;
  }

  function estimateRenderCacheBytes(cached: CachedRender): number {
    return RENDER_CACHE_ENTRY_OVERHEAD_BYTES +
      (String(cached?.source ?? "").length + String(cached?.html ?? "").length) * 2;
  }

  function getLazyRenderRootMargin(): string {
    const viewportHeight = Number(windowRef?.innerHeight) || 600;
    return `${Math.max(1200, viewportHeight * 2)}px 0px`;
  }

  function isSelectedComment(node: HTMLElement): boolean {
    return Boolean(node.closest(
      ".annotation.selected,.annotation-row.selected,[data-annotation-id].selected,[aria-selected='true']"
    ));
  }

  function retainOffscreenRenderedNode(node: HTMLElement): void {
    removeOffscreenRenderedNode(node);
    if (!node || !adapter.isRendered(node) || isSelectedComment(node)) {
      return;
    }

    const sizeBytes = renderedNodeWeights.get(node) ?? 0;
    offscreenRenderedNodes.set(node, sizeBytes);
    offscreenRenderedBytes += sizeBytes;

    while (offscreenRenderedBytes > offscreenRenderMaxBytes && offscreenRenderedNodes.size > 0) {
      const oldestNode = offscreenRenderedNodes.keys().next().value;
      if (!oldestNode) {
        break;
      }
      removeOffscreenRenderedNode(oldestNode);
      adapter.releaseRenderedHtml?.(oldestNode);
    }
  }

  function removeOffscreenRenderedNode(
    node: HTMLElement | null | undefined
  ): void {
    if (!node) {
      return;
    }
    const sizeBytes = offscreenRenderedNodes.get(node);
    if (sizeBytes === undefined) {
      return;
    }

    offscreenRenderedBytes = Math.max(0, offscreenRenderedBytes - sizeBytes);
    offscreenRenderedNodes.delete(node);
  }

  function resetOffscreenRenderedNodes(): void {
    offscreenRenderedNodes.clear();
    offscreenRenderedBytes = 0;
  }

  function disconnectMutationObserverForEditing(): void {
    if (!observer) {
      return;
    }

    observer.disconnect();
    observer = undefined;
  }

  function disconnectVisibilityObserverForEditing(): void {
    cancelQueuedRendering();
    if (!visibilityObserver) {
      return;
    }

    visibilityObserver.disconnect?.();
    visibilityObserver = undefined;
    observedComments = new WeakSet<HTMLElement>();
  }

  function restoreLazyObservationAfterEditing(): void {
    if (!canLazyRender()) {
      return;
    }

    handleCommentNodes(adapter.findCommentNodes(root));
  }

  function logEditLifecycle(action: string): void {
    if (!isPerformanceDiagnosticsEnabled()) {
      return;
    }

    logger?.log?.(
      `[annotation-markdown] edit ${action} ` +
      `commentNodes=${countCommentNodesForDiagnostics()} ` +
      `renderedPreviews=${countNodes("[data-annotation-markdown-rendered='true']")} ` +
      `placeholders=${countNodes("[data-annotation-markdown-placeholder='true']")} ` +
      `cacheEntries=${renderCache.size} ` +
      `sourceNodes=${countNodes("[data-annotation-markdown-source-node='true']")}`
    );
  }

  function recordPausedMutations(mutations: MutationRecord[] = []): void {
    if (!isPerformanceDiagnosticsEnabled()) {
      return;
    }

    if (!pausedMutationDiagnostics) {
      pausedMutationDiagnostics = {
        batches: 0,
        mutations: 0,
        childList: 0,
        attributes: 0,
        characterData: 0,
        addedNodes: 0,
        removedNodes: 0,
        activeEditorMutations: 0,
        pluginOwnedMutations: 0
      };
    }

    pausedMutationDiagnostics.batches += 1;
    pausedMutationDiagnostics.mutations += mutations.length;
    for (const mutation of mutations) {
      if (mutation.type === "childList") {
        pausedMutationDiagnostics.childList += 1;
      } else if (mutation.type === "attributes") {
        pausedMutationDiagnostics.attributes += 1;
      } else if (mutation.type === "characterData") {
        pausedMutationDiagnostics.characterData += 1;
      }

      pausedMutationDiagnostics.addedNodes += mutation.addedNodes?.length ?? 0;
      pausedMutationDiagnostics.removedNodes += mutation.removedNodes?.length ?? 0;
      if (isMutationInsideActiveCommentEditor(mutation, documentRef)) {
        pausedMutationDiagnostics.activeEditorMutations += 1;
      }
      if (isPluginOwnedMutation(mutation)) {
        pausedMutationDiagnostics.pluginOwnedMutations += 1;
      }
    }

    schedulePausedMutationDiagnosticsFlush();
  }

  function schedulePausedMutationDiagnosticsFlush(): void {
    if (pausedMutationDiagnosticsTimer) {
      return;
    }

    if (!windowRef?.setTimeout) {
      flushPausedMutationDiagnostics();
      return;
    }

    pausedMutationDiagnosticsTimer = windowRef.setTimeout(() => {
      pausedMutationDiagnosticsTimer = undefined;
      flushPausedMutationDiagnostics();
    }, 250);
  }

  function flushPausedMutationDiagnostics(): void {
    if (!pausedMutationDiagnostics) {
      return;
    }

    const stats = pausedMutationDiagnostics;
    pausedMutationDiagnostics = undefined;
    logger?.log?.(
      `[annotation-markdown] edit paused mutations batches=${stats.batches} mutations=${stats.mutations} ` +
      `childList=${stats.childList} attributes=${stats.attributes} characterData=${stats.characterData} ` +
      `addedNodes=${stats.addedNodes} removedNodes=${stats.removedNodes} ` +
      `activeEditorMutations=${stats.activeEditorMutations} pluginOwnedMutations=${stats.pluginOwnedMutations}`
    );
  }

  function countCommentNodesForDiagnostics(): number {
    try {
      return adapter.findCommentNodes?.(root)?.length ?? 0;
    } catch {
      return 0;
    }
  }

  function countNodes(selector: string): number {
    try {
      return root?.querySelectorAll?.(selector)?.length ?? 0;
    } catch {
      return 0;
    }
  }

  function logShutdownCleanup(
    phase: string,
    cleanupRoots: Set<ReaderRoot>
  ): void {
    if (!isPerformanceDiagnosticsEnabled() || !logger?.log) {
      return;
    }

    const previews = collectCleanupNodes(cleanupRoots, "[data-annotation-markdown-preview='true'], .annotation-markdown-rendered");
    const renderedMarkers = collectCleanupNodes(cleanupRoots, "[data-annotation-markdown-rendered]");
    const sourceMarkers = collectCleanupNodes(cleanupRoots, "[data-annotation-markdown-source]");
    const hiddenSources = collectCleanupNodes(cleanupRoots, "[data-annotation-markdown-source-hidden='true'], [data-annotation-markdown-source-node='true'][hidden]");
    const editingComments = collectCleanupNodes(cleanupRoots, ".annotation-markdown-editing");
    const selectedPreviews = Array.from(previews).filter((preview) =>
      preview.closest?.("[data-annotation-id].selected, .annotation.selected, .annotation-row.selected, [aria-selected='true']")
    );

    logger.log(
      "[annotation-markdown] shutdown cleanup " + phase + " roots=" + cleanupRoots.size +
      " previews=" + previews.size + " renderedMarkers=" + renderedMarkers.size +
      " sourceMarkers=" + sourceMarkers.size + " hiddenSources=" + hiddenSources.size +
      " editingComments=" + editingComments.size + " selectedPreviews=" + selectedPreviews.length
    );
  }

  function collectCleanupNodes(
    cleanupRoots: Set<ReaderRoot>,
    selector: string
  ): Set<Element> {
    const nodes = new Set<Element>();
    for (const cleanupRoot of cleanupRoots) {
      runShutdownStep(() => {
        for (const node of cleanupRoot?.querySelectorAll?.(selector) ?? []) {
          nodes.add(node);
        }
      });
    }
    return nodes;
  }
}

function createFontScaleStyle(fontScale: number): string {
  return `.annotation-markdown-rendered { --annotation-markdown-font-scale: ${fontScale}em; }`;
}

function handlePlainTextPaste(
  event: ClipboardEvent,
  adapter: AnnotationSidebarAdapter,
  settings: Settings,
  documentRef: Document
): void {
  if (!settings.isPlainTextPasteEnabled?.()) {
    return;
  }

  if (!adapter.isCommentEditorTarget?.(event.target)) {
    return;
  }

  if (adapter.isFastEditorTarget?.(event.target)) {
    // A textarea already accepts plain text only. Keep its native paste so
    // Gecko records the operation in the textarea undo history.
    return;
  }

  const text = event.clipboardData?.getData("text/plain");
  if (typeof text !== "string" || text.length === 0) {
    return;
  }

  if (insertPlainText(event.target, text, documentRef)) {
    event.preventDefault();
  }
}

function insertPlainText(
  target: EventTarget | null,
  text: string,
  documentRef: Document
): boolean {
  const targetElement = getElementTarget(target);
  const editor = targetElement?.closest(
    "textarea,input,[contenteditable='true'],[tabindex]"
  );
  if (!editor) {
    return false;
  }

  if (isTextControl(editor)) {
    insertIntoTextControl(editor, text, documentRef);
    return true;
  }

  if (!isHTMLElement(editor)) {
    return false;
  }
  insertIntoEditableElement(editor, text, documentRef);
  return true;
}

function insertIntoTextControl(
  control: HTMLInputElement | HTMLTextAreaElement,
  text: string,
  documentRef: Document
): void {
  const start = typeof control.selectionStart === "number"
    ? control.selectionStart
    : String(control.value ?? "").length;
  const end = typeof control.selectionEnd === "number"
    ? control.selectionEnd
    : start;

  if (typeof control.setRangeText === "function") {
    control.setRangeText(text, start, end, "end");
  } else {
    const value = String(control.value ?? "");
    control.value = `${value.slice(0, start)}${text}${value.slice(end)}`;
  }

  dispatchInputEvent(control, text, documentRef);
}

function insertIntoEditableElement(
  editor: HTMLElement,
  text: string,
  documentRef: Document
): void {
  const doc = editor.ownerDocument ?? documentRef;
  if (typeof doc.execCommand === "function" && doc.execCommand("insertText", false, text)) {
    dispatchInputEvent(editor, text, doc);
    return;
  }

  const selection = doc?.defaultView?.getSelection?.();
  const range = selection?.rangeCount ? selection.getRangeAt(0) : null;

  if (selection && range && editor.contains(range.commonAncestorContainer)) {
    range.deleteContents();
    range.insertNode(doc.createTextNode(text));
    range.collapse(false);
    selection.removeAllRanges();
    selection.addRange(range);
  } else {
    editor.append(doc.createTextNode(text));
  }

  dispatchInputEvent(editor, text, doc);
}

function dispatchInputEvent(
  target: EventTarget,
  text: string,
  documentRef: Document
): void {
  const InputEventRef = documentRef.defaultView?.InputEvent ?? globalThis.InputEvent;
  const EventRef = documentRef.defaultView?.Event ?? globalThis.Event;
  const event = typeof InputEventRef === "function"
    ? new InputEventRef("input", { bubbles: true, inputType: "insertFromPaste", data: text })
    : new EventRef("input", { bubbles: true });
  target.dispatchEvent(event);
}

function getElementTarget(target: EventTarget | null | undefined): Element | null {
  if (
    !target ||
    typeof target !== "object" ||
    !("nodeType" in target)
  ) {
    return null;
  }

  const node = target as Node;
  return node.nodeType === 1 ? node as Element : node.parentElement;
}

function findAnnotationPopups(searchRoot: Node | null | undefined): HTMLElement[] {
  if (!searchRoot) {
    return [];
  }

  const popups = new Set<HTMLElement>();
  const element = getElementTarget(searchRoot);
  if (element?.matches?.(".annotation-popup") && isHTMLElement(element)) {
    popups.add(element);
  }

  const queryRoot = searchRoot as ParentNode;
  for (const popup of queryRoot.querySelectorAll?.(".annotation-popup") ?? []) {
    if (isHTMLElement(popup)) {
      popups.add(popup);
    }
  }
  return Array.from(popups);
}

function getFastEditorClosedDetail(event: Event): FastEditorClosedDetail | null {
  const detail = (event as CustomEvent<unknown>).detail;
  if (!detail || typeof detail !== "object") {
    return null;
  }

  const candidate = detail as Partial<FastEditorClosedDetail>;
  if (
    typeof candidate.annotationID !== "string" ||
    typeof candidate.source !== "string" ||
    typeof candidate.committed !== "boolean" ||
    typeof candidate.startedEmpty !== "boolean"
  ) {
    return null;
  }
  return candidate as FastEditorClosedDetail;
}

function repositionReaderPopups(reader: ReaderLike): void {
  const internalReader = (reader._internalReader ?? reader) as InternalReaderLike;
  const targets = internalReader._views?.length
    ? internalReader._views
    : [internalReader];
  const repositioned = new Set<ReaderViewLike>();

  for (const target of targets) {
    if (repositioned.has(target)) {
      continue;
    }
    repositioned.add(target);
    try {
      if (typeof target?._repositionPopups === "function") {
        target._repositionPopups();
      } else if (target?._annotationPopup && typeof target._openAnnotationPopup === "function") {
        // Zotero 10 PDFView has no _repositionPopups; reopening its already
        // active selection runs ViewPopup's native final-size measurement.
        target._openAnnotationPopup();
      }
    } catch {
      // Zotero's private Reader shape can vary between releases. A failed
      // optional reposition must not break the completed comment save.
    }
  }
}

function positionPopupFromNativeAnchor(reader: ReaderLike, popup: HTMLElement): void {
  const internalReader = reader._internalReader as InternalReaderLike | undefined;
  const annotationID = popup.querySelector(".comment .content[id]")?.id;
  const width = popup.offsetWidth;
  const height = popup.offsetHeight;
  const viewport = popup.parentElement?.getBoundingClientRect();
  if (!annotationID || !width || !height || !viewport?.width || !viewport.height) return;

  for (const target of [reader, internalReader, ...(internalReader?._views ?? [])]) {
    try {
      const active = target?._annotationPopup as {
        annotation?: { id?: string }; rect?: number[];
      } | undefined;
      if (active?.annotation?.id !== annotationID || !Array.isArray(active.rect)) continue;
      // Reader renders the view and popup into separate primary/secondary
      // layers. Match the pane, not DOM containment of the view's container.
      const popupPane = popup.closest(".primary-view, .secondary-view");
      const viewPane = target?._container?.closest(".primary-view, .secondary-view");
      if (popupPane && viewPane && popupPane.matches(".primary-view") !== viewPane.matches(".primary-view")) continue;
      const rect = Array.from(active.rect);
      if (rect.length !== 4 || !rect.every(Number.isFinite)) continue;
      const padding = POPUP_VIEWPORT_PADDING_PX;
      let left = (rect[0] + rect[2] - width) / 2;
      let top: number;
      let side: string;
      // Match Zotero ViewPopup's placement with the final rendered dimensions.
      // A delayed React commit will then write the position already revealed,
      // rather than moving a clamped pre-render transform across the page.
      if (left >= 0 && left + width <= viewport.width && rect[3] + height + padding < viewport.height) {
        top = rect[3] + padding;
        side = "bottom";
      } else if (left >= 0 && left + width <= viewport.width && rect[1] - padding - height > 0) {
        top = rect[1] - padding - height;
        side = "top";
      } else {
        side = left < 0 ? "right" : left + width > viewport.width ? "left" :
          rect[0] < viewport.width / 2 ? "right" : "left";
        left = side === "right" ? rect[2] + padding : rect[0] - width - padding;
        top = (rect[1] + rect[3] - height) / 2;
        if (top < 0) top = rect[1];
        else if (top + height > viewport.height) top = rect[3] - height;
      }
      left = Math.max(padding, Math.min(left, viewport.width - width - padding));
      top = Math.max(padding, Math.min(top, viewport.height - height - padding));
      popup.style.transform = `translate(${left}px, ${top}px)`;
      for (const name of Array.from(popup.classList)) {
        if (name && /^page-popup-(top|bottom|left|right)-center$/.test(name)) popup.classList.remove(name);
      }
      popup.classList.add(`page-popup-${side}-center`);
      return;
    } catch {
      // Older Reader views may not expose a compatible active anchor.
    }
  }
}

function clampPopupToViewport(popup: HTMLElement): void {
  const parent = popup.parentElement;
  if (!parent) {
    return;
  }

  const popupRect = popup.getBoundingClientRect();
  const viewportRect = parent.getBoundingClientRect();
  if (
    popupRect.width <= 0 ||
    popupRect.height <= 0 ||
    viewportRect.width <= 0 ||
    viewportRect.height <= 0
  ) {
    return;
  }

  const minLeft = viewportRect.left + POPUP_VIEWPORT_PADDING_PX;
  const minTop = viewportRect.top + POPUP_VIEWPORT_PADDING_PX;
  const maxRight = viewportRect.right - POPUP_VIEWPORT_PADDING_PX;
  const maxBottom = viewportRect.bottom - POPUP_VIEWPORT_PADDING_PX;
  const targetLeft = clampPopupAxis(popupRect.left, popupRect.width, minLeft, maxRight);
  const targetTop = clampPopupAxis(popupRect.top, popupRect.height, minTop, maxBottom);
  const deltaX = targetLeft - popupRect.left;
  const deltaY = targetTop - popupRect.top;
  if (Math.abs(deltaX) < 0.5 && Math.abs(deltaY) < 0.5) {
    return;
  }

  const numberPattern = "[-+]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)";
  const match = popup.style.transform.match(new RegExp(
    `^translate\\(\\s*(${numberPattern})px\\s*,\\s*(${numberPattern})px\\s*\\)$`,
    "i"
  ));
  if (!match) {
    return;
  }

  const left = Number(match[1]) + deltaX;
  const top = Number(match[2]) + deltaY;
  popup.style.transform = `translate(${formatPopupCoordinate(left)}px, ${formatPopupCoordinate(top)}px)`;
}

function clampPopupAxis(start: number, size: number, min: number, max: number): number {
  if (size >= max - min) {
    return min;
  }
  return Math.min(Math.max(start, min), max - size);
}

function formatPopupCoordinate(value: number): string {
  const rounded = Math.round(value * 1000) / 1000;
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

function isTextControl(
  element: Element
): element is HTMLInputElement | HTMLTextAreaElement {
  return element.tagName === "INPUT" || element.tagName === "TEXTAREA";
}

function isHTMLElement(value: Element): value is HTMLElement {
  return "style" in value && "hidden" in value;
}

function now(): number {
  return globalThis.performance?.now?.() ?? Date.now();
}

type NumericDiagnosticKey = Exclude<keyof RenderDiagnosticSample, "cached">;

function sumDiagnosticMetric(
  samples: RenderDiagnosticSample[],
  key: NumericDiagnosticKey
): number {
  return samples.reduce((sum, sample) => sum + (Number(sample?.[key]) || 0), 0);
}

function percentile(values: number[], ratio: number): number {
  if (values.length === 0) {
    return 0;
  }

  const sorted = [...values].sort((left, right) => left - right);
  const index = Math.max(0, Math.ceil(sorted.length * ratio) - 1);
  return sorted[index];
}

function isPotentialAddedCommentRoot(node: Node | null): boolean {
  const element = getElementTarget(node);
  return Boolean(
    element &&
    (
      element.matches(".annotation-row, .annotation, .comment, .annotation-comment, [data-annotation-id], [data-annotation-comment]") ||
      element.querySelector(".comment, .annotation-comment, [data-annotation-comment]")
    )
  );
}

function mutationNeedsSafetyScan(
  mutations: MutationRecord[] = [],
  documentRef: Document = globalThis.document
): boolean {
  return mutations.some((mutation) => (
    !isPluginOwnedMutation(mutation) &&
    !isMutationInsideActiveCommentEditor(mutation, documentRef) && (
      isAnnotationMutationTarget(mutation.target) ||
      Array.from(mutation.addedNodes ?? []).some(isAnnotationMutationTarget) ||
      Array.from(mutation.removedNodes ?? []).some(isAnnotationMutationTarget)
    )
  ));
}

function isPluginOwnedMutation(mutation: MutationRecord): boolean {
  if (mutation?.type === "attributes" && isPluginOwnedNode(mutation.target)) {
    return true;
  }
  const changedNodes = [
    ...Array.from(mutation?.addedNodes ?? []),
    ...Array.from(mutation?.removedNodes ?? [])
  ];

  return changedNodes.length > 0 && (
    changedNodes.every(
      (node) => node === null || node.nodeType !== 1 || isPluginOwnedNode(node)
    ) ||
    (
      isPluginManagedNode(mutation.target) &&
      changedNodes.every(
        (node) => node === null || node.nodeType !== 1 || isPluginOwnedNode(node)
      )
    )
  );
}

function isPluginOwnedNode(node: Node | null): boolean {
  const element = getElementTarget(node);
  return Boolean(
    element?.getAttribute("data-annotation-markdown-preview") === "true" ||
    element?.getAttribute("data-annotation-markdown-fast-editor") === "true" ||
    element?.getAttribute("data-annotation-markdown-outline") === "true" ||
    element?.getAttribute("data-annotation-markdown-svg-page-tooltip") === "true" ||
    element?.getAttribute("data-annotation-markdown-source-node") === "true" ||
    element?.closest("[data-annotation-markdown-preview='true'], [data-annotation-markdown-fast-editor='true'], [data-annotation-markdown-outline='true'], [data-annotation-markdown-svg-page-tooltip='true'], [data-annotation-markdown-source-node='true']")
  );
}

function isPluginManagedNode(node: Node | null): boolean {
  const element = getElementTarget(node);
  return Boolean(
    element?.getAttribute("data-annotation-markdown-rendered") === "true" ||
    element?.hasAttribute("data-annotation-markdown-source") ||
    element?.closest("[data-annotation-markdown-rendered='true'], [data-annotation-markdown-source]")
  );
}

function isAnnotationMutationTarget(node: Node | null): boolean {
  const element = getElementTarget(node);
  return Boolean(element?.closest("[data-annotation-id], .annotation, .annotation-row, .comment"));
}

function isLightweightRenderTarget(
  node: HTMLElement,
  documentRef: Document
): boolean {
  const activeElement = documentRef.activeElement;
  return Boolean(
    (activeElement && node.contains(activeElement)) ||
    node.classList.contains("annotation-markdown-editing") ||
    node.closest("[data-annotation-id].selected, .annotation.selected, .annotation-row.selected, [aria-selected='true']")
  );
}

function isMutationInsideActiveCommentEditor(
  mutation: MutationRecord,
  documentRef: Document
): boolean {
  const element = getElementTarget(mutation.target);
  const comment = element?.closest(".comment, .annotation-comment, [data-annotation-comment]");
  if (!comment) {
    return false;
  }

  const activeElement = documentRef.activeElement;
  const hasFocusInside = Boolean(activeElement && activeElement !== documentRef.body && comment.contains(activeElement));
  const isEditing = comment.classList.contains("annotation-markdown-editing");
  return hasFocusInside || isEditing;
}

function getReaderRoot(reader: ReaderLike): ReaderRoot | null {
  return (
    reader?.document?.body ??
    reader?.document ??
    reader?.window?.document?.body ??
    reader?._iframeWindow?.document?.body ??
    null
  );
}

function summarizeDom(root: ReaderRoot | null): string {
  if (!root) {
    return "no root";
  }

  return Array.from(root.querySelectorAll("[class], [data-annotation-id], [data-id], [data-key]"))
    .slice(0, 80)
    .map((node) => {
      const tag = node.tagName.toLowerCase();
      const className = node.getAttribute("class");
      const dataAnnotationId = node.getAttribute("data-annotation-id");
      const dataId = node.getAttribute("data-id");
      const dataKey = node.getAttribute("data-key");
      return [
        tag,
        className ? `.${String(className).trim().replace(/\s+/g, ".")}` : "",
        dataAnnotationId ? `[data-annotation-id=${dataAnnotationId}]` : "",
        dataId ? `[data-id=${dataId}]` : "",
        dataKey ? `[data-key=${dataKey}]` : ""
      ].join("");
    })
    .join(" ");
}

function summarizeNodes(
  adapter: AnnotationSidebarAdapter,
  nodes: HTMLElement[]
): string {
  return nodes
    .slice(0, 12)
    .map((node) => {
      const tag = node.tagName.toLowerCase();
      const className = node.getAttribute("class");
      const source = adapter.getSourceText(node)
        .replaceAll("\r", "\\r")
        .replaceAll("\n", "\\n")
        .replace(/\s+/g, " ")
        .slice(0, 300);
      return `${tag}${className ? `.${String(className).trim().replace(/\s+/g, ".")}` : ""}="${source}"`;
    })
    .join(" | ");
}
