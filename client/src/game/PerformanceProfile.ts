export type QualityTier = 'ultra' | 'smooth' | 'balanced' | 'high';
export type QualityMode = 'auto' | QualityTier;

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
  useBumpMaps: boolean;
}

export const QUALITY_PRESETS: Record<QualityTier, QualityPreset> = {
  ultra: {
    tier: 'ultra',
    label: 'Ultra Smooth',
    renderScale: 0.60,
    maxPixelRatio: 1.0,
    shadows: false,
    shadowMapSize: 256,
    useSoftShadows: false,
    dustCount: 35,
    enableSecondaryLights: false,
    useBumpMaps: false,
  },
  smooth: {
    tier: 'smooth',
    label: 'Smooth',
    renderScale: 0.78,
    maxPixelRatio: 1.0,
    shadows: false,
    shadowMapSize: 256,
    useSoftShadows: false,
    dustCount: 80,
    enableSecondaryLights: false,
    useBumpMaps: true,
  },
  balanced: {
    tier: 'balanced',
    label: 'Balanced',
    renderScale: 0.90,
    maxPixelRatio: 1.25,
    shadows: true,
    shadowMapSize: 512,
    useSoftShadows: false,
    dustCount: 150,
    enableSecondaryLights: true,
    useBumpMaps: true,
  },
  high: {
    tier: 'high',
    label: 'High',
    renderScale: 1.0,
    maxPixelRatio: 1.75,
    shadows: true,
    shadowMapSize: 1024,
    useSoftShadows: true,
    dustCount: 240,
    enableSecondaryLights: true,
    useBumpMaps: true,
  },
};

export interface DeviceInfo {
  cores: number;
  memoryGb: number | null;
  gpuRenderer: string;
  isLowEndGpu: boolean;
  isMobile: boolean;
  recommendedTier: QualityTier;
}

const SOFTWARE_GPU_RE = /swiftshader|llvmpipe|software/i;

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
  const isLowEndGpu = Boolean(gpuRenderer && LOW_END_GPU_RE.test(gpuRenderer));
  const isHighEndGpu = Boolean(gpuRenderer && HIGH_END_GPU_RE.test(gpuRenderer));
  const prefersReducedMotion = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

  let recommendedTier: QualityTier = 'balanced';
  if (
    isSoftwareGpu ||
    cores <= 2 ||
    (memoryGb !== null && memoryGb <= 2)
  ) {
    recommendedTier = 'ultra';
  } else if (
    prefersReducedMotion ||
    isLowEndGpu ||
    cores <= 4 ||
    (memoryGb !== null && memoryGb <= 4) ||
    isMobile
  ) {
    recommendedTier = 'smooth';
  } else if (
    isHighEndGpu &&
    cores >= 6 &&
    (memoryGb === null || memoryGb >= 8)
  ) {
    recommendedTier = 'high';
  }

  return {
    cores,
    memoryGb,
    gpuRenderer,
    isLowEndGpu,
    isMobile,
    recommendedTier,
  };
}

export function applyCssPerfTier(tier: QualityTier): void {
  document.documentElement.dataset.perf = tier;
}

const TIER_ORDER: readonly QualityTier[] = ['ultra', 'smooth', 'balanced', 'high'];

/**
 * Rolling frame-time governor for Auto mode.
 * Gently steps quality tier down (and micro-scales resolution on Ultra if needed)
 * so even low-end laptops/phones stay responsive without stuttering,
 * and steps back up only when headroom is clearly sustained.
 */
export class FrameGovernor {
  private sampleCount = 0;
  private sampleTimeMs = 0;
  private lowWindows = 0;
  private highWindows = 0;
  public currentFps = 60;
  public dynamicScaleMultiplier = 1.0;

  public reset(): void {
    this.sampleCount = 0;
    this.sampleTimeMs = 0;
    this.lowWindows = 0;
    this.highWindows = 0;
    this.dynamicScaleMultiplier = 1.0;
  }

  public recordFrame(
    dtMs: number,
    autoEnabled: boolean,
    currentTier: QualityTier,
    onTierChange: (next: QualityTier, reason: 'down' | 'up') => void,
    onScaleChange?: (multiplier: number) => void,
  ): void {
    // Ignore huge pauses (tab switched, modal drag, initial load)
    if (dtMs <= 0 || dtMs > 500) return;

    this.sampleCount += 1;
    this.sampleTimeMs += dtMs;

    if (this.sampleTimeMs < 1500) return;

    const avgFps = (this.sampleCount * 1000) / this.sampleTimeMs;
    this.currentFps = Math.round(avgFps);
    this.sampleCount = 0;
    this.sampleTimeMs = 0;

    if (!autoEnabled) {
      this.lowWindows = 0;
      this.highWindows = 0;
      return;
    }

    const tierIdx = TIER_ORDER.indexOf(currentTier);

    if (avgFps < 34) {
      this.lowWindows += 1;
      this.highWindows = 0;
      if (this.lowWindows >= 2) {
        this.lowWindows = 0;
        if (tierIdx > 0) {
          this.dynamicScaleMultiplier = 1.0;
          onScaleChange?.(1.0);
          onTierChange(TIER_ORDER[tierIdx - 1], 'down');
        } else if (this.dynamicScaleMultiplier > 0.84) {
          // On Ultra (0.60 base scale), allow gentle dynamic scale down to ~0.50 effective scale
          this.dynamicScaleMultiplier = Math.max(0.84, +(this.dynamicScaleMultiplier - 0.06).toFixed(2));
          onScaleChange?.(this.dynamicScaleMultiplier);
        }
      }
    } else if (avgFps > 56) {
      this.highWindows += 1;
      this.lowWindows = 0;
      if (this.highWindows >= 6) {
        this.highWindows = 0;
        if (this.dynamicScaleMultiplier < 0.99) {
          this.dynamicScaleMultiplier = Math.min(1.0, +(this.dynamicScaleMultiplier + 0.06).toFixed(2));
          onScaleChange?.(this.dynamicScaleMultiplier);
        } else if (tierIdx < TIER_ORDER.length - 1) {
          onTierChange(TIER_ORDER[tierIdx + 1], 'up');
        }
      }
    } else {
      this.lowWindows = 0;
      this.highWindows = 0;
    }
  }
}
