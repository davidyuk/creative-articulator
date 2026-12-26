export interface Axis {
  left: string;
  right: string;
  /** When true, marks the mandatory return axis pointing back to the parent state */
  isReturn?: boolean;
  /** Which pole of this axis jumps back to the parent state */
  returnSide?: AxisSide;
  /** Human-readable destination label for the return ray (e.g. "к старту" or "к «злее»") */
  returnTargetLabel?: string;
  /** Optional pole side that already has a cached child state in history */
  exploredSide?: AxisSide;
  exploredSides?: AxisSide[];
}

export type AxisSide = 'left' | 'right';

export type ProviderKind = 'webllm' | 'chrome-ai' | 'openai' | 'mock';

export type Locale = 'ru' | 'en';

export interface PoleHistoryStep {
  pole: string;
  axis?: Axis;
}

export interface TrajectoryNode {
  id: string;
  parentId: string | null;
  /** Axis/pole used to move from parent into this node */
  incomingAxis: Axis | null;
  incomingSide: AxisSide | null;
  incomingPole: string | null;
  /** Antonym pole that returns immediately to parentId */
  returnPole: string | null;
  /** 1..5 generated faces at this node */
  faces: string[];
  activeFace: number;
  /** Contextual semantic axes generated for this node (without synthetic return axis) */
  axes: Axis[];
  /** Cached transitions from this node keyed by normalized pole name */
  childrenByPole: Record<string, string>;
  score: number;
  createdAt: number;
}

export interface GenerateInitialResult {
  face: string;
  axes: Axis[];
  score: number;
  tokens?: number;
  warning?: string;
}

export interface GenerateNextFaceParams {
  seedText: string;
  existingFaces: string[];
  poleHistory: PoleHistoryStep[];
  stepIndex: number;
  currentScore: number;
}

export interface GenerateNextFaceResult {
  face: string;
  score: number;
  tokens?: number;
  warning?: string;
}

export interface ShiftAxisParams {
  seedText: string;
  currentText: string;
  chosenAxis: Axis;
  chosenSide: AxisSide;
  chosenPole: string;
  /** Full pole path from root up to (and NOT including) chosenPole */
  poleHistory: PoleHistoryStep[];
  stepIndex: number;
  currentScore: number;
}

export interface ShiftAxisResult {
  face: string;
  nextAxes: Axis[];
  score: number;
  tokens?: number;
  warning?: string;
}

export interface ProviderAvailability {
  available: boolean;
  reason?: string;
  hint?: string;
}

export interface InitProgress {
  progress: number; // 0..1
  text: string;
}

export interface LLMProvider {
  readonly kind: ProviderKind;
  checkAvailability(): Promise<ProviderAvailability>;
  init(onProgress?: (progress: InitProgress) => void, signal?: AbortSignal): Promise<void>;
  generateInitial(seedText: string, signal?: AbortSignal): Promise<GenerateInitialResult>;
  generateNextFace(
    params: GenerateNextFaceParams,
    signal?: AbortSignal
  ): Promise<GenerateNextFaceResult>;
  shiftAxis(params: ShiftAxisParams, signal?: AbortSignal): Promise<ShiftAxisResult>;
  dispose(): Promise<void> | void;
}

export interface OpenAISettings {
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface WebLLMSettings {
  modelId: string;
}

export interface AppSettings {
  locale: Locale;
  provider: ProviderKind;
  openai: OpenAISettings;
  webllm: WebLLMSettings;
}

export interface WebLLMModelOption {
  id: string;
  label: string;
  sizeTag: string;
  vramMB?: number;
  priority: number;
}
