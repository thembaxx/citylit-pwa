// Use the observed cadence so an intentional frame cap isn't treated as a stall.
export class BackgroundBudget {
  remaining = 0;
  private cadence = 16.67;
  private lastDraw = 0;
  private steadySince = 0;
  // A burst of callbacks between expensive draws doesn't mean the GPU is free.
  rendered(now: number, active: boolean) {
    const gap = now - this.lastDraw;
    this.lastDraw = now;
    if (active || gap > 38 || gap <= 0) this.steadySince = now;
  }
  // A linked shader can still stall the next draw on the driver. Require
  // several stable draws after a hitch before submitting another batch.
  get canWarmShaders() {
    return this.remaining > 0 && this.lastDraw - this.steadySince >= 250;
  }
  // Avoid speculative offscreen draws on already saturated renderers.
  get canStageNeighbor() {
    return this.cadence < 28 && this.lastDraw - this.steadySince >= 1800;
  }
  // WebGPU thumbnails need their own offscreen pipelines and readback.
  // A spare millisecond on one frame cannot pay for that work.
  canCaptureThumbnail(webgpu: boolean, paused: boolean, idleSeconds: number) {
    if (webgpu && paused) return true;
    return idleSeconds > 18 && this.remaining > 0 && (!webgpu || this.canStageNeighbor);
  }
  begin(frameMs: number, idle: boolean) {
    const stalled = frameMs > this.cadence * 1.6;
    this.cadence += 0.12 * (Math.min(100, frameMs) - this.cadence);
    this.remaining = stalled ? 0 : frameMs > 35 ? 1 : idle ? 3 : 1.5;
  }
  charge(start: number, end: number) {
    this.remaining = Math.max(0, this.remaining - (end - start));
  }
}
