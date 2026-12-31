export type QualityTier = 'ultra' | 'smooth' | 'balanced' | 'high';
export type QualityMode = 'auto' | QualityTier;
export type FpsCapValue = 24 | 30 | 45 | 60;
export type FpsCapMode = 'auto' | FpsCapValue;

export interface QualityPreset {
  tier: QualityTier;
  label: string;
  renderScale: number;
  maxPixelRatio: number;
  shadows: boolean;
  shadowMapSize: number;
  useSoftShadows: boolean;
  dustCount: number;
  enableSecondaryLights: boolean;
  enableHeroPointLights: boolean;
  useBumpMaps: boolean;
  usePbrShaders: boolean;
  useToneMapping: boolean;
  hudThrottleMs: number;
  targetFps: FpsCapValue;
}

export const QUALITY_PRESETS: Record<QualityTier, QualityPreset> = {
  ultra: {
    tier: 'ultra',
    label: 'Ultra Low',
    renderScale: 0.50,
    maxPixelRatio: 1.0,
    shadows: false,
    shadowMapSize: 256,
    useSoftShadows: false,
    dustCount: 0,
    enableSecondaryLights: false,
    enableHeroPointLights: false,
    useBumpMaps: false,
    usePbrShaders: false,
    useToneMapping: false,
    hudThrottleMs: 280,
    targetFps: 30,
  },
  smooth: {
    tier: 'smooth',
    label: 'Smooth',
    renderScale: 0.68,
    maxPixelRatio: 1.0,
    shadows: false,
    shadowMapSize: 256,
    useSoftShadows: false,
    dustCount: 40,
    enableSecondaryLights: false,
    enableHeroPointLights: true,
    useBumpMaps: false,
    usePbrShaders: false,
    useToneMapping: true,
    hudThrottleMs: 180,
    targetFps: 45,
  },
  balanced: {
    tier: 'balanced',
    label: 'Balanced',
    renderScale: 0.85,
    maxPixelRatio: 1.0,
    shadows: true,
    shadowMapSize: 512,
    useSoftShadows: false,
    dustCount: 120,
    enableSecondaryLights: true,
    enableHeroPointLights: true,
    useBumpMaps: true,
    usePbrShaders: true,
    useToneMapping: true,
    hudThrottleMs: 100,
    targetFps: 60,
  },
  high: {
    tier: 'high',
    label: 'High',
    renderScale: 1.0,
    maxPixelRatio: 1.5,
    shadows: true,
    shadowMapSize: 1024,
    useSoftShadows: true,
    dustCount: 220,
    enableSecondaryLights: true,
    enableHeroPointLights: true,
    useBumpMaps: true,
    usePbrShaders: true,
    useToneMapping: true,
    hudThrottleMs: 85,
    targetFps: 60,
  },
};

export interface DeviceInfo {
  cores: number;
  memoryGb: number | null;
  gpuRenderer: string;
  isLowEndGpu: boolean;
  isVeryLowEndGpu: boolean;
  isMobile: boolean;
  recommendedTier: QualityTier;
  maxAutoTier: QualityTier;
  recommendedFpsCap: FpsCapValue;
}

const SOFTWARE_GPU_RE = /swiftshader|llvmpipe|software/i;

// Integrated / older laptop GPUs that struggle with PBR + 60 FPS (e.g., Intel HD 200-5xx, Radeon 520/530/R2-R4)
const VERY_LOW_END_GPU_RE =
  /intel.*(hd\s*(graphics)?\s*[2-5]\d{2}|bay\s*trail|cherry\s*trail|apollo\s*lake|celeron|pentium)|radeon(\(tm\))?\s*(520|530|r[2-4]\b|vega\s*3\b|hd\s*[5-7]\d{3})|geforce\s*(gt\s*[2-6]\d{2}|820m|920m)|mali-[4gt]|adreno\s*[2-4]\d{2}/i;

const LOW_END_GPU_RE =
  /intel.*(hd\s*(graphics)?\s*[2-6]\d{2}|uhd\s*6[0-3]\d|iris\s*(plus\s*)?6\d{2}|bay\s*trail|cherry\s*trail|apollo\s*lake)|radeon(\(tm\))?\s*(520|530|535|540|r[2-5]\b|vega\s*[36]\b|hd\s*[5-8]\d{3})|geforce\s*(gt\s*[2-7]\d{2}|mx\s*1[13]0|820m|920m|930m)|swiftshader|llvmpipe|software|mali-[4gt]|adreno\s*[2-5]\d{2}/i;

const HIGH_END_GPU_RE =
  /rtx\s*[2-5]\d{3}|gtx\s*(10[78]0|1660|1650\s*super)|radeon\s*rx\s*[5-9]\d{3}|apple\s*m[1-9]|arc\s*a[57]/i;

export function detectDeviceInfo(canvas?: HTMLCanvasElement): DeviceInfo {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const cores = typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : 4;
  const memoryGb = typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null;
  const isMobile =
    window.matchMedia?.('(pointer: coarse)').matches || /android|iphone|ipad|ipod/i.test(nav.userAgent);

  let gpuRenderer = '';
  try {
    const probeCanvas = canvas ?? document.createElement('canvas');
    const gl =
      (probeCanvas.getContext('webgl2') ||
        probeCanvas.getContext('webgl') ||
        probeCanvas.getContext('experimental-webgl')) as WebGLRenderingContext | null;
    if (gl) {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      if (ext) {
        gpuRenderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
      }
      if (!gpuRenderer) {
        gpuRenderer = String(gl.getParameter(gl.RENDERER) || '');
      }
    }
  } catch {
    gpuRenderer = '';
  }

  const isSoftwareGpu = Boolean(gpuRenderer && SOFTWARE_GPU_RE.test(gpuRenderer));
  const isVeryLowEndGpu = Boolean(gpuRenderer && VERY_LOW_END_GPU_RE.test(gpuRenderer));
  const isLowEndGpu = Boolean(gpuRenderer && LOW_END_GPU_RE.test(gpuRenderer));
  const isHighEndGpu = Boolean(gpuRenderer && HIGH_END_GPU_RE.test(gpuRenderer));
  const prefersReducedMotion = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

  let recommendedTier: QualityTier = 'balanced';
  let maxAutoTier: QualityTier = 'high';
  let recommendedFpsCap: FpsCapValue = 60;

  if (
    isSoftwareGpu ||
    isVeryLowEndGpu ||
    cores <= 2 ||
    (memoryGb !== null && memoryGb <= 2)
  ) {
    recommendedTier = 'ultra';
    maxAutoTier = 'smooth';
    recommendedFpsCap = 30;
  } else if (
    prefersReducedMotion ||
    isLowEndGpu ||
    cores <= 4 ||
    (memoryGb !== null && memoryGb <= 4) ||
    isMobile
  ) {
    recommendedTier = 'smooth';
    maxAutoTier = 'balanced';
    recommendedFpsCap = 45;
  } else if (
    isHighEndGpu &&
    cores >= 6 &&
    (memoryGb === null || memoryGb >= 8)
  ) {
    recommendedTier = 'high';
    maxAutoTier = 'high';
    recommendedFpsCap = 60;
  }

  return {
    cores,
    memoryGb,
    gpuRenderer,
    isLowEndGpu,
    isVeryLowEndGpu,
    isMobile,
    recommendedTier,
    maxAutoTier,
    recommendedFpsCap,
  };
}

export function applyCssPerfTier(tier: QualityTier): void {
  document.documentElement.dataset.perf = tier;
}

const TIER_ORDER: readonly QualityTier[] = ['ultra', 'smooth', 'balanced', 'high'];
const FPS_STEPS: readonly FpsCapValue[] = [24, 30, 45, 60];

export interface GovernorCallbacks {
  onTierChange: (next: QualityTier, reason: 'down' | 'up') => void;
  onFpsCapChange: (nextCap: FpsCapValue, reason: 'down' | 'up') => void;
  onScaleChange: (multiplier: number) => void;
}

/**
 * Rolling frame-time & render-cost governor for Auto mode.
 * Watches both achieved FPS AND actual JS/WebGL frame work time (renderMs),
 * automatically stepping quality down AND lowering the FPS cap (60 -> 45 -> 30 -> 24)
 * so low-spec laptops stay cool, smooth, and responsive instead of stuttering.
 */
export class FrameGovernor {
  private sampleCount = 0;
  private sampleTimeMs = 0;
  private renderTimeSumMs = 0;
  private lowWindows = 0;
  private highWindows = 0;
  public currentFps = 60;
  public avgRenderMs = 4;
  public dynamicScaleMultiplier = 1.0;

  public reset(): void {
    this.sampleCount = 0;
    this.sampleTimeMs = 0;
    this.renderTimeSumMs = 0;
    this.lowWindows = 0;
    this.highWindows = 0;
    this.dynamicScaleMultiplier = 1.0;
  }

  public recordFrame(
    dtMs: number,
    renderMs: number,
    options: {
      autoQuality: boolean;
      autoFpsCap: boolean;
      currentTier: QualityTier;
      maxAutoTier: QualityTier;
      currentFpsCap: FpsCapValue;
    },
    cb: GovernorCallbacks,
  ): void {
    // Ignore huge pauses (tab switched, modal drag, initial load)
    if (dtMs <= 0 || dtMs > 500) return;

    this.sampleCount += 1;
    this.sampleTimeMs += dtMs;
    this.renderTimeSumMs += Math.max(0, renderMs);

    if (this.sampleTimeMs < 1500) return;

    const avgFps = (this.sampleCount * 1000) / this.sampleTimeMs;
    const avgRenderMs = this.renderTimeSumMs / this.sampleCount;
    this.currentFps = Math.round(avgFps);
    this.avgRenderMs = Math.round(avgRenderMs * 10) / 10;
    this.sampleCount = 0;
    this.sampleTimeMs = 0;
    this.renderTimeSumMs = 0;

    if (!options.autoQuality && !options.autoFpsCap) {
      this.lowWindows = 0;
      this.highWindows = 0;
      return;
    }

    const tierIdx = TIER_ORDER.indexOf(options.currentTier);
    const maxTierIdx = TIER_ORDER.indexOf(options.maxAutoTier);
    const fpsIdx = FPS_STEPS.indexOf(options.currentFpsCap);
    const frameBudgetMs = 1000 / options.currentFpsCap;

    // Under stress if achieved FPS drops below 82% of cap OR CPU/WebGL work eats >72% of budget
    const isStruggling =
      avgFps < options.currentFpsCap * 0.82 ||
      avgRenderMs > frameBudgetMs * 0.72;

    // Comfortable headroom only when hitting cap AND work takes <35% of frame budget
    const hasHeadroom =
      avgFps >= options.currentFpsCap - 2 &&
      avgRenderMs < frameBudgetMs * 0.35;

    if (isStruggling) {
      this.lowWindows += 1;
      this.highWindows = 0;
      if (this.lowWindows >= 2) {
        this.lowWindows = 0;

        // First: drop quality tier down (big GPU/shader win)
        if (options.autoQuality && tierIdx > 0) {
          const nextTier = TIER_ORDER[tierIdx - 1];
          this.dynamicScaleMultiplier = 1.0;
          cb.onScaleChange(1.0);
          cb.onTierChange(nextTier, 'down');
          if (options.autoFpsCap && QUALITY_PRESETS[nextTier].targetFps < options.currentFpsCap) {
            cb.onFpsCapChange(QUALITY_PRESETS[nextTier].targetFps, 'down');
          }
          return;
        }

        // Second: lower FPS cap automatically (60 -> 45 -> 30 -> 24) to stop overheating & stutter
        if (options.autoFpsCap && fpsIdx > 0) {
          cb.onFpsCapChange(FPS_STEPS[fpsIdx - 1], 'down');
          return;
        }

        // Third: gently lower dynamic render scale down to 0.84x of ultra (effective ~0.42x)
        if (options.autoQuality && this.dynamicScaleMultiplier > 0.84) {
          this.dynamicScaleMultiplier = Math.max(0.84, +(this.dynamicScaleMultiplier - 0.06).toFixed(2));
          cb.onScaleChange(this.dynamicScaleMultiplier);
        }
      }
    } else if (hasHeadroom) {
      this.highWindows += 1;
      this.lowWindows = 0;
      if (this.highWindows >= 8) {
        this.highWindows = 0;
        if (options.autoQuality && this.dynamicScaleMultiplier < 0.99) {
          this.dynamicScaleMultiplier = Math.min(1.0, +(this.dynamicScaleMultiplier + 0.06).toFixed(2));
          cb.onScaleChange(this.dynamicScaleMultiplier);
        } else if (options.autoQuality && tierIdx < maxTierIdx) {
          const nextTier = TIER_ORDER[tierIdx + 1];
          cb.onTierChange(nextTier, 'up');
        } else if (
          options.autoFpsCap &&
          fpsIdx < FPS_STEPS.length - 1 &&
          FPS_STEPS[fpsIdx + 1] <= QUALITY_PRESETS[TIER_ORDER[Math.min(tierIdx, maxTierIdx)]].targetFps
        ) {
          cb.onFpsCapChange(FPS_STEPS[fpsIdx + 1], 'up');
        }
      }
    } else {
      this.lowWindows = 0;
      this.highWindows = 0;
    }
  }
}
