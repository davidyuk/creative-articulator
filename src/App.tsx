import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { HistoryDrawer } from './components/HistoryDrawer';
import { ManitouHeader } from './components/ManitouHeader';
import { ManitouSuctionGhost, type SuctionFlight } from './components/ManitouSuctionGhost';
import { type ActiveRayState, RadialAxisStage } from './components/RadialAxisStage';
import { SeedInput } from './components/SeedInput';
import { SettingsModal } from './components/SettingsModal';
import { SplashScreen } from './components/SplashScreen';
import { TextCube } from './components/TextCube';
import { getInitialAxes, INITIAL_SCORE, MAX_FACES_PER_NODE } from './core/constants';
import { MESSAGES } from './core/i18n';
import { ParseError } from './core/parse';
import { computeManitouBoost } from './core/scoring';
import {
  loadEstimatedLatency,
  loadSettings,
  recordLatency,
  saveSettings,
} from './core/storage';
import type {
  AppSettings,
  Axis,
  AxisSide,
  InitProgress,
  LLMProvider,
  Locale,
  PoleHistoryStep,
  ProviderAvailability,
  TrajectoryNode,
} from './core/types';
import { createProvider } from './providers';
import { checkChromeAIAvailability } from './providers/chrome-ai';
import { checkWebGPUAvailability } from './providers/webgpu';

function poleKey(pole: string): string {
  return pole.trim().toLowerCase();
}

function getAncestors(
  nodes: Record<string, TrajectoryNode>,
  startId: string | null
): TrajectoryNode[] {
  const path: TrajectoryNode[] = [];
  let cursor = startId ? nodes[startId] : undefined;
  let guard = 0;
  while (cursor && guard < 100) {
    path.unshift(cursor);
    cursor = cursor.parentId ? nodes[cursor.parentId] : undefined;
    guard += 1;
  }
  return path;
}

function buildPoleHistory(ancestors: TrajectoryNode[]): PoleHistoryStep[] {
  const steps: PoleHistoryStep[] = [];
  for (const node of ancestors) {
    if (node.incomingPole) {
      steps.push({
        pole: node.incomingPole,
        axis: node.incomingAxis ?? undefined,
      });
    }
  }
  return steps;
}

/**
 * Builds the axis rays rendered around the central cube for `node`:
 * - Always prepends the mandatory antonym return axis when `node.parentId` exists,
 *   placing the return pole on the opposite side from the direction we entered.
 * - Marks any pole that already has a cached child node so the user can return to
 *   previously generated branches instantaneously without calling the LLM again.
 */
function buildDisplayAxes(
  node: TrajectoryNode,
  nodes: Record<string, TrajectoryNode>,
  locale: Locale
): Axis[] {
  const result: Axis[] = [];

  const parentNode = node.parentId ? nodes[node.parentId] : undefined;
  if (parentNode && node.returnPole && node.incomingPole && node.incomingSide) {
    const returnSide: AxisSide = node.incomingSide === 'left' ? 'right' : 'left';
    // Returning to the untouched starting phrase uses a neutral label instead of an antonym
    const neutralRootLabel = locale === 'en' ? 'original' : 'исходно';
    const returnLabel = parentNode.parentId === null ? neutralRootLabel : node.returnPole;
    const left = returnSide === 'left' ? returnLabel : node.incomingPole;
    const right = returnSide === 'right' ? returnLabel : node.incomingPole;

    const exploredSides: AxisSide[] = [];
    const forwardChildId = node.childrenByPole[poleKey(node.incomingPole)];
    if (forwardChildId && nodes[forwardChildId]) {
      exploredSides.push(node.incomingSide);
    }

    const returnTargetLabel =
      parentNode.parentId === null
        ? locale === 'en'
          ? 'to start'
          : 'к старту'
        : parentNode.incomingPole
          ? locale === 'en'
            ? `to “${parentNode.incomingPole}”`
            : `к «${parentNode.incomingPole}»`
          : locale === 'en'
            ? 'back'
            : 'назад';

    result.push({
      left,
      right,
      isReturn: true,
      returnSide,
      returnTargetLabel,
      exploredSides: exploredSides.length > 0 ? exploredSides : undefined,
    });
  }

  for (const axis of node.axes) {
    const exploredSides: AxisSide[] = [];
    const leftChild = node.childrenByPole[poleKey(axis.left)];
    const rightChild = node.childrenByPole[poleKey(axis.right)];
    if (leftChild && nodes[leftChild]) exploredSides.push('left');
    if (rightChild && nodes[rightChild]) exploredSides.push('right');

    // Keep contextual axes capped so total (return + contextual) stays clean (max 8)
    if (result.length >= 8) break;

    result.push({
      left: axis.left,
      right: axis.right,
      exploredSides: exploredSides.length > 0 ? exploredSides : undefined,
    });
  }

  return result;
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to execCommand fallback
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

function extractErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim()) return err.message.trim();
  if (typeof err === 'string' && err.trim()) return err.trim();
  if (
    err &&
    typeof err === 'object' &&
    'message' in err &&
    typeof (err as { message?: unknown }).message === 'string'
  ) {
    const msg = (err as { message: string }).message.trim();
    if (msg) return msg;
  }
  return fallback;
}

function isFatalLocalEngineError(message: string): boolean {
  return /device\s*lost|out\s*of\s*memory|oom|terminated|model\s*not\s*loaded|gpu.*error|context\s*lost|disposed|gpu\s*constraint/i.test(
    message
  );
}

export default function App() {
  const [showSplash, setShowSplash] = useState(true);
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  // State tree & current position
  const [seedDraft, setSeedDraft] = useState('');
  const [seedAnchor, setSeedAnchor] = useState('');
  const [nodes, setNodes] = useState<Record<string, TrajectoryNode>>({});
  const [currentNodeId, setCurrentNodeId] = useState<string | null>(null);
  const [cubeStep, setCubeStep] = useState(0);
  const [score, setScore] = useState<number>(INITIAL_SCORE);
  const [boostSignal, setBoostSignal] = useState(0);

  // Request & UI animation state
  const [isLoadingShift, setIsLoadingShift] = useState(false);
  const [isLoadingFace, setIsLoadingFace] = useState(false);
  const [estimatedMs, setEstimatedMs] = useState(3500);
  const [lastDurationMs, setLastDurationMs] = useState(0);
  const [lastTokens, setLastTokens] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorRaw, setErrorRaw] = useState<string | null>(null);
  const [errorRawOpen, setErrorRawOpen] = useState(false);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);
  const [copiedFlash, setCopiedFlash] = useState(false);
  const [activeRay, setActiveRay] = useState<ActiveRayState | null>(null);
  const [generationKey, setGenerationKey] = useState(0);
  const [suctionFlights, setSuctionFlights] = useState<SuctionFlight[]>([]);
  const [manitouReceiving, setManitouReceiving] = useState(false);

  // Local engine state (shared by WebLLM and Chrome Gemini Nano)
  const [gpuAvailability, setGpuAvailability] = useState<ProviderAvailability | null>(null);
  const [chromeAvailability, setChromeAvailability] = useState<ProviderAvailability | null>(null);
  const [localReady, setLocalReady] = useState(false);
  const [localLoading, setLocalLoading] = useState(false);
  const [localProgress, setLocalProgress] = useState<InitProgress | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const providerRef = useRef<LLMProvider | null>(null);
  const providerKeyRef = useRef<string>('');
  const requestAbortRef = useRef<AbortController | null>(null);
  const initAbortRef = useRef<AbortController | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const manitouTargetRef = useRef<HTMLDivElement | null>(null);
  const cubeRef = useRef<HTMLDivElement | null>(null);
  const suctionIdRef = useRef(0);
  const nodeIdRef = useRef(0);
  const creditedTextsRef = useRef<Set<string>>(new Set());

  const currentNode = currentNodeId ? (nodes[currentNodeId] ?? null) : null;
  const isBusy = isLoadingShift || isLoadingFace;
  const totalNodes = Object.keys(nodes).length;

  const t = MESSAGES[settings.locale];

  const displayAxes = useMemo(
    () => (currentNode ? buildDisplayAxes(currentNode, nodes, settings.locale) : []),
    [currentNode, nodes, settings.locale]
  );

  const clearError = useCallback(() => {
    setErrorMessage(null);
    setErrorRaw(null);
    setErrorRawOpen(false);
  }, []);

  const showError = useCallback((err: unknown, fallback: string) => {
    const msg = extractErrorMessage(err, fallback);
    setErrorMessage(msg);
    if (err instanceof ParseError) {
      setErrorRaw(err.raw);
    } else {
      setErrorRaw(null);
      setErrorRawOpen(false);
    }
    return msg;
  }, []);

  const showNotice = useCallback((msg: string, ms = 2600) => {
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    setNoticeMessage(msg);
    noticeTimerRef.current = window.setTimeout(() => {
      setNoticeMessage(null);
    }, ms);
  }, []);

  useEffect(() => {
    saveSettings(settings);
    document.title = MESSAGES[settings.locale].pageTitle;
    document.documentElement.lang = settings.locale;
  }, [settings]);

  useEffect(() => {
    if (settings.provider === 'webllm') {
      let cancelled = false;
      void checkWebGPUAvailability(settings.locale).then((res) => {
        if (!cancelled) setGpuAvailability(res);
      });
      return () => {
        cancelled = true;
      };
    }
    if (settings.provider === 'chrome-ai') {
      let cancelled = false;
      void checkChromeAIAvailability(settings.locale).then((res) => {
        if (!cancelled) setChromeAvailability(res);
      });
      return () => {
        cancelled = true;
      };
    }
    return undefined;
  }, [settings.provider, settings.locale]);

  const disposeProvider = useCallback(() => {
    requestAbortRef.current?.abort();
    requestAbortRef.current = null;
    initAbortRef.current?.abort();
    initAbortRef.current = null;
    if (providerRef.current) {
      void providerRef.current.dispose();
      providerRef.current = null;
    }
    providerKeyRef.current = '';
    setLocalReady(false);
    setLocalLoading(false);
    setLocalProgress(null);
    setIsLoadingShift(false);
    setIsLoadingFace(false);
    setActiveRay(null);
  }, []);

  useEffect(() => {
    return () => {
      disposeProvider();
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    };
  }, [disposeProvider]);

  const getOrCreateProvider = useCallback(
    (cfg: AppSettings): LLMProvider => {
      const key = JSON.stringify({
        locale: cfg.locale,
        provider: cfg.provider,
        baseUrl: cfg.openai.baseUrl,
        apiKey: cfg.openai.apiKey,
        model: cfg.openai.model,
        webllmModel: cfg.webllm.modelId,
      });

      if (providerRef.current && providerKeyRef.current === key) {
        return providerRef.current;
      }

      disposeProvider();
      const next = createProvider(cfg);
      providerRef.current = next;
      providerKeyRef.current = key;
      return next;
    },
    [disposeProvider]
  );

  const handleSettingsChange = useCallback(
    (next: AppSettings) => {
      const prevKey = JSON.stringify({
        locale: settings.locale,
        provider: settings.provider,
        baseUrl: settings.openai.baseUrl,
        apiKey: settings.openai.apiKey,
        model: settings.openai.model,
        webllmModel: settings.webllm.modelId,
      });
      const nextKey = JSON.stringify({
        locale: next.locale,
        provider: next.provider,
        baseUrl: next.openai.baseUrl,
        apiKey: next.openai.apiKey,
        model: next.openai.model,
        webllmModel: next.webllm.modelId,
      });

      setSettings(next);
      setErrorMessage(null);
      setLocalError(null);
      if (prevKey !== nextKey) {
        disposeProvider();
      }
    },
    [settings, disposeProvider]
  );

  const handleLoadLocal = useCallback(async () => {
    if (settings.provider !== 'webllm' && settings.provider !== 'chrome-ai') return;
    const provider = getOrCreateProvider(settings);
    initAbortRef.current?.abort();
    const controller = new AbortController();
    initAbortRef.current = controller;

    setLocalLoading(true);
    setLocalError(null);
    setLocalProgress({
      progress: 0.02,
      text:
        settings.provider === 'chrome-ai'
          ? t.nanoInitProgress
          : t.webllmInitProgress,
    });

    try {
      await provider.init((p) => setLocalProgress(p), controller.signal);
      if (!controller.signal.aborted) {
        setLocalReady(true);
        setLocalProgress({
          progress: 1,
          text:
            settings.provider === 'chrome-ai'
              ? t.nanoReadyProgress
              : t.webllmReadyProgress,
        });
        showNotice(
          settings.provider === 'chrome-ai'
            ? t.loadedNanoNotice
            : t.loadedWebllmNotice
        );
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setLocalError(null);
        setLocalProgress(null);
        return;
      }
      const message = extractErrorMessage(err, t.errLoadModel);
      setLocalError(message);
      setLocalReady(false);
    } finally {
      if (initAbortRef.current === controller) {
        initAbortRef.current = null;
      }
      setLocalLoading(false);
    }
  }, [getOrCreateProvider, settings, showNotice, t]);

  const handleCancelLocal = useCallback(() => {
    initAbortRef.current?.abort();
    initAbortRef.current = null;
    setLocalLoading(false);
    setLocalProgress(null);
    void providerRef.current?.dispose();
    providerRef.current = null;
    providerKeyRef.current = '';
    setLocalReady(false);
  }, []);

  const handleCancelRequest = useCallback(() => {
    requestAbortRef.current?.abort();
    requestAbortRef.current = null;
    setIsLoadingShift(false);
    setIsLoadingFace(false);
    setActiveRay(null);
  }, []);

  const makeNodeId = useCallback(() => {
    nodeIdRef.current += 1;
    return `node-${nodeIdRef.current}`;
  }, []);

  // Step 0: place the raw seed phrase verbatim onto face #1 immediately (no LLM transform)
  const handleStartSeed = useCallback(() => {
    const trimmed = seedDraft.trim();
    if (!trimmed) return;

    requestAbortRef.current?.abort();
    requestAbortRef.current = null;
    setErrorMessage(null);

    const id = makeNodeId();
    const initialScore = INITIAL_SCORE;
    const rootNode: TrajectoryNode = {
      id,
      parentId: null,
      incomingAxis: null,
      incomingSide: null,
      incomingPole: null,
      returnPole: null,
      faces: [trimmed],
      activeFace: 0,
      axes: getInitialAxes(settings.locale),
      childrenByPole: {},
      score: initialScore,
      createdAt: Date.now(),
    };

    setSeedAnchor(trimmed);
    setNodes({ [id]: rootNode });
    setCurrentNodeId(id);
    setCubeStep(0);
    setScore(initialScore);
    setGenerationKey(1);
    setActiveRay(null);
  }, [makeNodeId, seedDraft, settings.locale]);

  // Turn cube backward to an already-generated face
  const handleTurnPrev = useCallback(() => {
    if (!currentNode || isBusy || currentNode.faces.length <= 1) return;
    const prevIdx = (currentNode.activeFace - 1 + currentNode.faces.length) % currentNode.faces.length;
    setNodes((prev) => ({
      ...prev,
      [currentNode.id]: { ...prev[currentNode.id], activeFace: prevIdx },
    }));
    setCubeStep((s) => s - 1);
  }, [currentNode, isBusy]);

  // Turn cube forward: show next existing face, OR generate a new one (up to 10)
  const handleTurnNext = useCallback(async () => {
    if (!currentNode || isBusy) return;

    // Next face already exists — rotate immediately without calling the LLM
    if (currentNode.activeFace < currentNode.faces.length - 1) {
      const nextIdx = currentNode.activeFace + 1;
      setNodes((prev) => ({
        ...prev,
        [currentNode.id]: { ...prev[currentNode.id], activeFace: nextIdx },
      }));
      setCubeStep((s) => s + 1);
      return;
    }

    // Reached max 10 faces — wrap cleanly back to face 1
    if (currentNode.faces.length >= MAX_FACES_PER_NODE) {
      setNodes((prev) => ({
        ...prev,
        [currentNode.id]: { ...prev[currentNode.id], activeFace: 0 },
      }));
      setCubeStep((s) => s + 1);
      return;
    }

    // Otherwise generate 1 new face for this node and rotate onto it.
    // Resolve the provider BEFORE creating the request AbortController so initializing
    // a new provider (which disposes any previous one) cannot abort this very request.
    const provider = getOrCreateProvider(settings);
    requestAbortRef.current?.abort();
    const controller = new AbortController();
    requestAbortRef.current = controller;

    clearError();
    setEstimatedMs(loadEstimatedLatency(settings.provider, 'variant'));
    setIsLoadingFace(true);

    const nodeId = currentNode.id;
    const ancestors = getAncestors(nodes, nodeId);
    const reqStartedAt = performance.now();

    try {
      const isLocal = settings.provider === 'webllm' || settings.provider === 'chrome-ai';
      if (isLocal && !localReady) {
        setLocalLoading(true);
        setLocalError(null);
        await provider.init((p) => setLocalProgress(p), controller.signal);
        setLocalReady(true);
        setLocalLoading(false);
      }
      const poleHistory = buildPoleHistory(ancestors);
      const result = await provider.generateNextFace(
        {
          seedText: seedAnchor,
          existingFaces: currentNode.faces,
          poleHistory,
          stepIndex: Math.max(0, ancestors.length - 1),
          currentScore: score,
        },
        controller.signal
      );

      if (controller.signal.aborted) return;
      const elapsedMs = Math.round(performance.now() - reqStartedAt);
      recordLatency(settings.provider, 'variant', elapsedMs);
      setLastDurationMs(elapsedMs);
      if (typeof result.tokens === 'number') setLastTokens(result.tokens);

      setNodes((prev) => {
        const target = prev[nodeId];
        if (!target || target.faces.length >= MAX_FACES_PER_NODE) return prev;
        const nextFaces = [...target.faces, result.face];
        return {
          ...prev,
          [nodeId]: {
            ...target,
            faces: nextFaces,
            activeFace: nextFaces.length - 1,
            score: result.score,
          },
        };
      });
      setScore(result.score);
      setCubeStep((s) => s + 1);
      if (result.warning) showNotice(result.warning, 3200);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      const msg = showError(err, t.errVariant);
      if (settings.provider === 'webllm' || settings.provider === 'chrome-ai') {
        setLocalError(msg);
        setLocalLoading(false);
        if (isFatalLocalEngineError(msg)) {
          disposeProvider();
          setLocalReady(false);
        }
      }
    } finally {
      if (requestAbortRef.current === controller) {
        requestAbortRef.current = null;
      }
      setIsLoadingFace(false);
    }
  }, [clearError, currentNode, disposeProvider, getOrCreateProvider, isBusy, localReady, nodes, score, seedAnchor, settings, showError, showNotice, t.errVariant]);

  // Direct jump via dot indicator
  const handleSelectFace = useCallback(
    (targetIndex: number) => {
      if (!currentNode || isBusy) return;
      if (targetIndex === currentNode.activeFace) return;
      if (targetIndex < 0 || targetIndex >= currentNode.faces.length) return;

      const delta = targetIndex > currentNode.activeFace ? 1 : -1;
      setNodes((prev) => ({
        ...prev,
        [currentNode.id]: { ...prev[currentNode.id], activeFace: targetIndex },
      }));
      setCubeStep((s) => s + delta);
    },
    [currentNode, isBusy]
  );

  // Instant non-destructive jump to any existing node (return ray, explored ray, Back, HistoryDrawer)
  const handleJumpToNode = useCallback(
    (targetNodeId: string) => {
      const target = nodes[targetNodeId];
      if (!target || targetNodeId === currentNodeId) return;
      handleCancelRequest();
      clearError();
      setCurrentNodeId(targetNodeId);
      setScore(target.score);
      setCubeStep((s) => s + 1);
      setGenerationKey((k) => k + 1);
    },
    [clearError, currentNodeId, handleCancelRequest, nodes]
  );

  // Clicking a ray pole: return immediately, reuse cached child, OR generate new state node
  const handleChoosePole = useCallback(
    async (axis: Axis, side: AxisSide, pole: string, axisIndex: number) => {
      if (!currentNode || isBusy) return;

      // 1. Mandatory antonym return ray -> jump straight back to parent (no LLM call)
      if (axis.isReturn && axis.returnSide === side && currentNode.parentId) {
        handleJumpToNode(currentNode.parentId);
        return;
      }

      // 2. Pole already explored -> jump straight into the cached node (no LLM call)
      const key = poleKey(pole);
      const cachedChildId = currentNode.childrenByPole[key];
      if (cachedChildId && nodes[cachedChildId]) {
        handleJumpToNode(cachedChildId);
        return;
      }

      // 3. New shift -> resolve provider BEFORE creating the AbortController so
      // lazy provider creation cannot abort the very first click's request.
      const provider = getOrCreateProvider(settings);
      requestAbortRef.current?.abort();
      const controller = new AbortController();
      requestAbortRef.current = controller;

      clearError();
      setEstimatedMs(loadEstimatedLatency(settings.provider, 'shift'));
      setActiveRay({ axisIndex, side, pole });
      setIsLoadingShift(true);

      const parentId = currentNode.id;
      const ancestors = getAncestors(nodes, parentId);
      const poleHistory = buildPoleHistory(ancestors);
      const currentText = currentNode.faces[currentNode.activeFace] ?? currentNode.faces[0];
      // When pushing forward along a synthetic return axis, keep the real underlying
      // axis and antonym instead of copying the neutral "исходно" return label.
      const effectiveAxis: Axis =
        axis.isReturn && currentNode.incomingAxis
          ? { left: currentNode.incomingAxis.left, right: currentNode.incomingAxis.right }
          : { left: axis.left, right: axis.right };
      const returnPole =
        axis.isReturn && currentNode.returnPole
          ? currentNode.returnPole
          : side === 'left'
            ? effectiveAxis.right
            : effectiveAxis.left;
      const reqStartedAt = performance.now();

      try {
        const isLocal = settings.provider === 'webllm' || settings.provider === 'chrome-ai';
        if (isLocal && !localReady) {
          setLocalLoading(true);
          setLocalError(null);
          await provider.init((p) => setLocalProgress(p), controller.signal);
          setLocalReady(true);
          setLocalLoading(false);
        }
        const result = await provider.shiftAxis(
          {
            seedText: seedAnchor,
            currentText,
            chosenAxis: effectiveAxis,
            chosenSide: side,
            chosenPole: pole,
            poleHistory,
            stepIndex: Math.max(0, ancestors.length - 1),
            currentScore: score,
          },
          controller.signal
        );

        if (controller.signal.aborted) return;
        const elapsedMs = Math.round(performance.now() - reqStartedAt);
        recordLatency(settings.provider, 'shift', elapsedMs);
        setLastDurationMs(elapsedMs);
        if (typeof result.tokens === 'number') setLastTokens(result.tokens);

        const newNodeId = makeNodeId();
        const newNode: TrajectoryNode = {
          id: newNodeId,
          parentId,
          incomingAxis: effectiveAxis,
          incomingSide: side,
          incomingPole: pole,
          returnPole,
          faces: [result.face],
          activeFace: 0,
          axes: result.nextAxes,
          childrenByPole: {},
          score: result.score,
          createdAt: Date.now(),
        };

        setNodes((prev) => {
          const parentNode = prev[parentId];
          if (!parentNode) return { ...prev, [newNodeId]: newNode };
          return {
            ...prev,
            [parentId]: {
              ...parentNode,
              childrenByPole: {
                ...parentNode.childrenByPole,
                [key]: newNodeId,
              },
            },
            [newNodeId]: newNode,
          };
        });
        setCurrentNodeId(newNodeId);
        setScore(result.score);
        setCubeStep((s) => s + 1);
        setGenerationKey((k) => k + 1);
        setActiveRay(null);
        if (result.warning) showNotice(result.warning, 3400);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        const msg = showError(err, t.errShift);
        if (settings.provider === 'webllm' || settings.provider === 'chrome-ai') {
          setLocalError(msg);
          setLocalLoading(false);
          if (isFatalLocalEngineError(msg)) {
            disposeProvider();
            setLocalReady(false);
          }
        }
      } finally {
        if (requestAbortRef.current === controller) {
          requestAbortRef.current = null;
        }
        setActiveRay(null);
        setIsLoadingShift(false);
      }
    },
    [
      clearError,
      currentNode,
      disposeProvider,
      getOrCreateProvider,
      handleJumpToNode,
      isBusy,
      localReady,
      makeNodeId,
      nodes,
      score,
      seedAnchor,
      settings,
      showError,
      showNotice,
      t.errShift,
    ]
  );

  const handleBack = useCallback(() => {
    if (!currentNode?.parentId) return;
    handleJumpToNode(currentNode.parentId);
  }, [currentNode, handleJumpToNode]);

  const handleReset = useCallback(() => {
    handleCancelRequest();
    setErrorMessage(null);
    setNodes({});
    setCurrentNodeId(null);
    setSeedAnchor('');
    setSeedDraft('');
    setCubeStep(0);
    setScore(INITIAL_SCORE);
    setLastDurationMs(0);
    setLastTokens(0);
    setGenerationKey(0);
    setActiveRay(null);
    setSuctionFlights([]);
    creditedTextsRef.current.clear();
    setHistoryOpen(false);
    setCopiedFlash(false);
  }, [handleCancelRequest]);

  const handleRequestLocaleChange = useCallback(
    (nextLocale: Locale) => {
      if (nextLocale === settings.locale) return;
      if (currentNode) {
        const confirmed = window.confirm(MESSAGES[settings.locale].confirmLocaleReset(nextLocale));
        if (!confirmed) return;
        handleReset();
      }
      handleSettingsChange({ ...settings, locale: nextLocale });
    },
    [currentNode, handleReset, handleSettingsChange, settings]
  );

  const handleSuctionComplete = useCallback((id: number) => {
    setSuctionFlights((prev) => prev.filter((f) => f.id !== id));
  }, []);

  const handleToManitou = useCallback(async () => {
    if (!currentNode) return;
    const text = currentNode.faces[currentNode.activeFace] ?? currentNode.faces[0];
    const ok = await copyTextToClipboard(text);
    const creditKey = text.trim().toLowerCase();
    const alreadyCredited = creditedTextsRef.current.has(creditKey);

    setCopiedFlash(true);
    window.setTimeout(() => setCopiedFlash(false), 1400);

    if (alreadyCredited) {
      showNotice(ok ? t.alreadyInManitou : t.alreadyInManitouNoClipboard);
      return;
    }

    creditedTextsRef.current.add(creditKey);

    const fromRect = cubeRef.current?.getBoundingClientRect();
    const toRect = manitouTargetRef.current?.getBoundingClientRect();
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (fromRect && toRect && !prefersReduced) {
      const id = suctionIdRef.current + 1;
      suctionIdRef.current = id;
      setSuctionFlights((prev) => [...prev, { id, text, from: fromRect, to: toRect }]);
    }

    const boostDelay = fromRect && toRect && !prefersReduced ? 360 : 0;
    const boosted = computeManitouBoost(score, seedAnchor, text);
    const nodeId = currentNode.id;

    setNodes((prev) => {
      const target = prev[nodeId];
      if (!target) return prev;
      return {
        ...prev,
        [nodeId]: { ...target, score: boosted },
      };
    });

    window.setTimeout(() => {
      setScore(boosted);
      setBoostSignal((n) => n + 1);
      setManitouReceiving(true);
      window.setTimeout(() => setManitouReceiving(false), 720);
    }, boostDelay);

    showNotice(ok ? t.copiedAndManitou : t.manitouNoClipboard);
  }, [currentNode, score, seedAnchor, showNotice, t.alreadyInManitou, t.alreadyInManitouNoClipboard, t.copiedAndManitou, t.manitouNoClipboard]);

  const webllmUnavailable =
    settings.provider === 'webllm' && gpuAvailability !== null && !gpuAvailability.available;
  const chromeUnavailable =
    settings.provider === 'chrome-ai' && chromeAvailability !== null && !chromeAvailability.available;
  const localUnavailable = webllmUnavailable || chromeUnavailable;
  const unavailableInfo = webllmUnavailable ? gpuAvailability : chromeUnavailable ? chromeAvailability : null;
  const isLocalEngine = settings.provider === 'webllm' || settings.provider === 'chrome-ai';

  return (
    <div className="min-h-screen flex flex-col bg-[#0c0d10] studio-backdrop text-[#efede7]">
      {showSplash ? <SplashScreen onDone={() => setShowSplash(false)} /> : null}

      <ManitouHeader
        locale={settings.locale}
        onChangeLocale={handleRequestLocaleChange}
        score={score}
        lastDurationMs={lastDurationMs}
        lastTokens={lastTokens}
        boostSignal={boostSignal}
        provider={settings.provider}
        onOpenSettings={() => setSettingsOpen(true)}
        showResetBrand={Boolean(currentNode)}
        onBrandClick={handleReset}
        targetRef={manitouTargetRef}
        receiving={manitouReceiving}
        historyCount={totalNodes}
        onOpenHistory={() => setHistoryOpen(true)}
        isLoading={isBusy}
        estimatedMs={estimatedMs}
      />

      {suctionFlights.map((flight) => (
        <ManitouSuctionGhost
          key={flight.id}
          flight={flight}
          onComplete={handleSuctionComplete}
        />
      ))}

      <main className="flex-1 w-full max-w-[1340px] mx-auto px-4 sm:px-8 py-4 sm:py-6 flex flex-col justify-center gap-5 sm:gap-6">
        {!currentNode ? (
          <div className="flex flex-col items-center gap-6">
            {localUnavailable && unavailableInfo ? (
              <div className="w-full max-w-[640px] rounded-2xl border border-[#d6c39c]/25 bg-[#d6c39c]/[0.05] px-5 py-4 flex flex-col gap-3">
                <div className="text-xs font-medium text-[#eedbb2]">
                  {unavailableInfo.reason ?? t.localUnavailableFallbackTitle}
                </div>
                <p className="text-xs leading-relaxed text-[#bab3a2]">
                  {unavailableInfo.hint ?? t.localUnavailableFallbackHint}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleSettingsChange({ ...settings, provider: 'mock' })}
                    className="rounded-full bg-[#efede7] px-4 py-1.5 text-xs font-medium text-[#0c0d10] hover:bg-white cursor-pointer"
                  >
                    {t.enableMock}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleSettingsChange({ ...settings, provider: 'openai' });
                      setSettingsOpen(true);
                    }}
                    className="rounded-full border border-white/[0.16] px-4 py-1.5 text-xs text-[#e5e2d9] hover:bg-white/[0.06] cursor-pointer"
                  >
                    {t.configureApi}
                  </button>
                </div>
              </div>
            ) : isLocalEngine && !localReady ? (
              <div className="w-full max-w-[640px] rounded-2xl border border-white/[0.09] bg-white/[0.025] px-5 py-3.5 flex flex-col gap-2.5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs text-[#b5b2a9]">
                    {localLoading
                      ? localProgress?.text || t.localLoadingDefault
                      : settings.provider === 'chrome-ai'
                        ? t.nanoReadyHint
                        : t.webllmReadyHint}
                  </span>
                  <div className="flex items-center gap-2">
                    {localLoading ? (
                      <button
                        type="button"
                        onClick={handleCancelLocal}
                        className="rounded-full border border-white/[0.16] px-3 py-1 text-[11px] text-[#e5e2d9] hover:bg-white/[0.07] cursor-pointer"
                      >
                        {t.cancel}
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={handleLoadLocal}
                          className="rounded-full border border-[#d6c39c]/35 bg-[#d6c39c]/[0.08] px-3 py-1 text-[11px] text-[#ecd9b1] hover:bg-[#d6c39c]/[0.15] cursor-pointer"
                        >
                          {settings.provider === 'chrome-ai' ? t.prepareButton : t.loadButton}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSettingsChange({ ...settings, provider: 'mock' })}
                          className="rounded-full border border-white/[0.12] px-3 py-1 text-[11px] text-[#c7c4bb] hover:bg-white/[0.06] cursor-pointer"
                        >
                          {t.tryMock}
                        </button>
                      </>
                    )}
                  </div>
                </div>
                {localLoading && localProgress ? (
                  <div className="h-1 w-full overflow-hidden rounded-full bg-white/[0.08]">
                    <div
                      className="h-full rounded-full bg-[#d6c39c] transition-all duration-200"
                      style={{ width: `${Math.round(localProgress.progress * 100)}%` }}
                    />
                  </div>
                ) : null}
              </div>
            ) : null}

            <SeedInput
              locale={settings.locale}
              value={seedDraft}
              onChange={setSeedDraft}
              onSubmit={handleStartSeed}
              onCancel={handleCancelRequest}
              isLoading={isBusy}
              disabled={false}
              statusNote={
                settings.provider === 'mock'
                  ? t.statusMockActive
                  : settings.provider === 'chrome-ai'
                    ? localReady
                      ? t.statusNanoActive
                      : null
                    : settings.provider === 'openai'
                      ? `API: ${settings.openai.model} (${settings.openai.baseUrl})`
                      : null
              }
            />
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2 sm:gap-3">
            <RadialAxisStage
              locale={settings.locale}
              axes={displayAxes}
              generationKey={generationKey}
              isLoading={isBusy}
              activeRay={activeRay}
              onChoosePole={handleChoosePole}
              onCancel={handleCancelRequest}
              cubeSlot={
                <TextCube
                  locale={settings.locale}
                  cubeRef={cubeRef}
                  faces={currentNode.faces}
                  activeFace={currentNode.activeFace}
                  cubeStep={cubeStep}
                  maxFaces={MAX_FACES_PER_NODE}
                  contextLabel={currentNode.incomingPole}
                  isLoadingFace={isLoadingFace}
                  isLoadingShift={isLoadingShift}
                  onTurnPrev={handleTurnPrev}
                  onTurnNext={handleTurnNext}
                  onSelectFace={handleSelectFace}
                />
              }
            />

            <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3 pt-1">
              <button
                type="button"
                onClick={handleBack}
                disabled={!currentNode.parentId}
                className="rounded-full border border-white/[0.12] bg-white/[0.025] px-4 py-2 text-xs text-[#cfccc3] transition-colors hover:border-white/[0.24] hover:bg-white/[0.06] hover:text-[#efede7] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
              >
                {t.back}
              </button>

              <button
                type="button"
                onClick={handleToManitou}
                className={`rounded-full px-6 py-2 text-xs font-medium tracking-wide transition-all cursor-pointer ${
                  copiedFlash
                    ? 'bg-[#d6c39c] text-[#0c0d10]'
                    : 'bg-[#efede7] text-[#0c0d10] hover:bg-[#f8f5ef] active:scale-[0.98]'
                }`}
              >
                {copiedFlash ? t.toManitouDone : t.toManitou}
              </button>

              <button
                type="button"
                onClick={handleReset}
                className="rounded-full border border-white/[0.12] bg-white/[0.025] px-4 py-2 text-xs text-[#9c9990] transition-colors hover:border-white/[0.24] hover:bg-white/[0.06] hover:text-[#efede7] cursor-pointer"
              >
                {t.reset}
              </button>
            </div>
          </div>
        )}

        {errorMessage ? (
          <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 w-[min(92vw,640px)] rounded-xl border border-red-400/30 bg-[#1a1314]/96 px-4 py-3 text-xs leading-relaxed text-red-200 shadow-[0_14px_45px_rgba(0,0,0,0.62)] backdrop-blur-md flex flex-col gap-2.5">
            <div className="flex items-start justify-between gap-3">
              <span>{errorMessage}</span>
              <div className="flex items-center gap-2 shrink-0">
                {errorRaw !== null ? (
                  <button
                    type="button"
                    onClick={() => setErrorRawOpen((v) => !v)}
                    className="rounded-full border border-red-300/30 bg-red-400/[0.1] px-2.5 py-0.5 text-[10px] text-red-100 hover:bg-red-400/[0.2] cursor-pointer"
                  >
                    {errorRawOpen ? t.hideRawResponse : t.showRawResponse}
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={clearError}
                  className="text-red-200/70 hover:text-red-100 cursor-pointer"
                  aria-label={t.dismissError}
                >
                  ✕
                </button>
              </div>
            </div>

            {errorRaw !== null && errorRawOpen ? (
              <div className="flex flex-col gap-1.5">
                <pre className="cube-scroll max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-red-300/15 bg-black/45 p-3 font-mono text-[11px] leading-relaxed text-red-100/90 select-text">
                  {errorRaw.trim() ? errorRaw : t.emptyResponse}
                </pre>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      void copyTextToClipboard(errorRaw).then((ok) => {
                        showNotice(ok ? t.rawCopied : t.copyFailed);
                      });
                    }}
                    className="rounded-full border border-red-300/20 px-2.5 py-0.5 text-[10px] text-red-200/85 hover:bg-red-400/[0.12] cursor-pointer"
                  >
                    {t.copyRawResponse}
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {noticeMessage && !errorMessage ? (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 pointer-events-none max-w-[90vw] rounded-full border border-[#d6c39c]/25 bg-[#15171d]/92 px-4 py-2 text-center text-[11px] text-[#dcd6c6] shadow-[0_10px_30px_rgba(0,0,0,0.45)] backdrop-blur-md"
          >
            {noticeMessage}
          </div>
        ) : null}
      </main>

      <HistoryDrawer
        locale={settings.locale}
        open={historyOpen}
        nodes={nodes}
        currentNodeId={currentNodeId}
        onSelectNode={handleJumpToNode}
        onClose={() => setHistoryOpen(false)}
      />

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        localReady={localReady}
        localLoading={localLoading}
        localProgress={localProgress}
        localError={localError}
        onClose={() => setSettingsOpen(false)}
        onChangeSettings={handleSettingsChange}
        onRequestLocaleChange={handleRequestLocaleChange}
        onLoadLocal={handleLoadLocal}
        onCancelLocal={handleCancelLocal}
      />
    </div>
  );
}
