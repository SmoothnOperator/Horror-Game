export type QualityTier = 'smooth' | 'balanced' | 'high';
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
}

export const QUALITY_PRESETS: Record<QualityTier, QualityPreset> = {
  smooth: {
    tier: 'smooth',
    label: 'Smooth',
    renderScale: 0.72,
    maxPixelRatio: 1.0,
    shadows: false,
    shadowMapSize: 256,
    useSoftShadows: false,
    dustCount: 85,
    enableSecondaryLights: false,
  },
  balanced: {
    tier: 'balanced',
    label: 'Balanced',
    renderScale: 0.85,
    maxPixelRatio: 1.25,
    shadows: true,
    shadowMapSize: 512,
    useSoftShadows: false,
    dustCount: 150,
    enableSecondaryLights: true,
  },
  high: {
    tier: 'high',
    label: 'High',
    renderScale: 1.0,
    maxPixelRatio: 1.75,
    shadows: true,
    shadowMapSize: 1024,
    useSoftShadows: true,
    dustCount: 260,
    enableSecondaryLights: true,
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

  const isLowEndGpu = Boolean(gpuRenderer && LOW_END_GPU_RE.test(gpuRenderer));
  const isHighEndGpu = Boolean(gpuRenderer && HIGH_END_GPU_RE.test(gpuRenderer));
  const prefersReducedMotion = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

  let recommendedTier: QualityTier = 'balanced';
  if (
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

/**
 * Rolling frame-time governor for Auto mode.
 * Gently adjusts quality down if FPS dips below target so gameplay stays smooth,
 * and steps back up only when headroom is clearly sustained.
 */
export class FrameGovernor {
  private sampleCount = 0;
  private sampleTimeMs = 0;
  private lowWindows = 0;
  private highWindows = 0;
  public currentFps = 60;

  public reset(): void {
    this.sampleCount = 0;
    this.sampleTimeMs = 0;
    this.lowWindows = 0;
    this.highWindows = 0;
  }

  public recordFrame(
    dtMs: number,
    autoEnabled: boolean,
    currentTier: QualityTier,
    onTierChange: (next: QualityTier, reason: 'down' | 'up') => void,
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

    if (avgFps < 36) {
      this.lowWindows += 1;
      this.highWindows = 0;
      if (this.lowWindows >= 2) {
        this.lowWindows = 0;
        if (currentTier === 'high') onTierChange('balanced', 'down');
        else if (currentTier === 'balanced') onTierChange('smooth', 'down');
      }
    } else if (avgFps > 56) {
      this.highWindows += 1;
      this.lowWindows = 0;
      if (this.highWindows >= 6) {
        this.highWindows = 0;
        if (currentTier === 'smooth') onTierChange('balanced', 'up');
        else if (currentTier === 'balanced') onTierChange('high', 'up');
      }
    } else {
      this.lowWindows = 0;
      this.highWindows = 0;
    }
  }
}
