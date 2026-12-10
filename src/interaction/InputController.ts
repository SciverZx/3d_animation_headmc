export interface InputState {
  isTracking: boolean;
  pointerNdcX: number;
  pointerNdcY: number;
  parallaxEnabled: boolean;
}

export class InputController {
  private readonly canvas: HTMLCanvasElement;
  private readonly indicatorEl: HTMLElement | null;
  private readonly hintTextEl: HTMLElement | null;

  private isTracking = false;
  private activePointerId: number | null = null;
  private pointerNdcX = 0;
  private pointerNdcY = 0;
  private parallaxEnabled = true;
  private onTrackingChange?: (active: boolean) => void;

  constructor(
    canvas: HTMLCanvasElement,
    indicatorEl: HTMLElement | null,
    hintTextEl: HTMLElement | null,
    onTrackingChange?: (active: boolean) => void
  ) {
    this.canvas = canvas;
    this.indicatorEl = indicatorEl;
    this.hintTextEl = hintTextEl;
    this.onTrackingChange = onTrackingChange;

    this.bindEvents();
  }

  public getState(): InputState {
    return {
      isTracking: this.isTracking,
      pointerNdcX: this.pointerNdcX,
      pointerNdcY: this.pointerNdcY,
      parallaxEnabled: this.parallaxEnabled,
    };
  }

  public setParallaxEnabled(enabled: boolean): void {
    this.parallaxEnabled = enabled;
  }

  public resetPointer(): void {
    this.pointerNdcX = 0;
    this.pointerNdcY = 0;
    this.endTracking();
  }

  private bindEvents(): void {
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    window.addEventListener('blur', this.handleWindowBlur);
    // Prevent right-click context menu interference if desired, keep left button primary
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private updateNdcFromEvent(e: PointerEvent): void {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
    this.pointerNdcX = Math.max(-1, Math.min(1, nx));
    this.pointerNdcY = Math.max(-1, Math.min(1, ny));
  }

  private handlePointerDown = (e: PointerEvent): void => {
    // Only activate eye tracking on primary pointer / left mouse button (button === 0) or touch
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    this.activePointerId = e.pointerId;
    this.updateNdcFromEvent(e);
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unavailable
    }
    this.startTracking();
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (this.isTracking && this.activePointerId !== null && e.pointerId !== this.activePointerId) {
      return;
    }
    this.updateNdcFromEvent(e);
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (this.activePointerId !== null && e.pointerId !== this.activePointerId) return;
    this.activePointerId = null;
    this.endTracking();
  };

  private handleWindowBlur = (): void => {
    this.activePointerId = null;
    this.endTracking();
  };

  private startTracking(): void {
    if (this.isTracking) return;
    this.isTracking = true;
    this.canvas.classList.add('is-tracking');
    this.indicatorEl?.classList.add('is-active');
    if (this.hintTextEl) {
      this.hintTextEl.textContent = 'Tracking mata aktif — lepaskan klik untuk kembali ke tengah';
    }
    this.onTrackingChange?.(true);
  }

  private endTracking(): void {
    if (!this.isTracking) return;
    this.isTracking = false;
    this.canvas.classList.remove('is-tracking');
    this.indicatorEl?.classList.remove('is-active');
    if (this.hintTextEl) {
      this.hintTextEl.textContent = 'Tahan klik kiri untuk membuat mata mengikuti kursor';
    }
    this.onTrackingChange?.(false);
  }

  public dispose(): void {
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    window.removeEventListener('blur', this.handleWindowBlur);
  }
}
