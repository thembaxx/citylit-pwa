import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

// The default framebuffer is transient. Copy it before the browser presents
// it, then blend the display-referred pixels after grading the incoming view.
export class FrameHandoff {
  private frame: THREE.FramebufferTexture | null = null;
  private start: number | null = null;
  private readonly material = new THREE.ShaderMaterial({
    uniforms: { previous: { value: null }, weight: { value: 1 } },
    transparent: true,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
    vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:
      'uniform sampler2D previous; uniform float weight; void main(){gl_FragColor=vec4(texelFetch(previous,ivec2(gl_FragCoord.xy),0).rgb,weight);}',
  });
  private readonly quad = new FullScreenQuad(this.material);
  private state: 'off' | 'capture' | 'ready' | 'blend' = 'off';

  // Compile the display variant with no lights or fog during startup.
  warm(compile: (scene: THREE.Scene) => Promise<void>) {
    const scene = new THREE.Scene();
    // Three includes hasPositionAttribute in the program key, even for a
    // compile-only mesh. Match FullScreenQuad's position and UV layout.
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3)
    );
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 2, 0, 0, 2, 0], 2));
    const mesh = new THREE.Mesh(geometry, this.material);
    scene.add(mesh);
    return compile(scene).finally(() => mesh.geometry.dispose());
  }

  arm() {
    this.state = 'capture';
    this.start = null;
  }
  cancel() {
    this.state = 'off';
    this.start = null;
  }
  get active() {
    return this.state !== 'off';
  }
  get ready() {
    return this.state === 'ready';
  }
  begin() {
    if (this.ready) this.state = 'blend';
  }

  present(renderer: THREE.WebGLRenderer, now: number) {
    if (!this.active || this.ready) return;
    const { width, height } = renderer.domElement;
    if (!width || !height || renderer.getRenderTarget() !== null) {
      this.cancel();
      return;
    }
    if (this.state === 'capture') {
      if (!this.frame || this.frame.image.width !== width || this.frame.image.height !== height) {
        this.frame?.dispose();
        this.frame = new THREE.FramebufferTexture(width, height);
        this.material.uniforms.previous.value = this.frame;
      }
      renderer.copyFramebufferToTexture(this.frame);
      this.state = 'ready';
      return;
    }
    if (!this.frame || this.frame.image.width !== width || this.frame.image.height !== height) {
      this.cancel();
      return;
    }
    // The first incoming draw is already visible. Start the clock here so
    // time spent on a cold driver link never consumes the whole fade.
    this.start ??= now;
    const t = Math.min(1, Math.max(0, (now - this.start) / 320));
    if (t === 1) {
      this.cancel();
      return;
    }
    this.material.uniforms.weight.value = 0.9 * (1 - t * t * (3 - 2 * t));
    const clear = renderer.autoClear;
    try {
      renderer.autoClear = false;
      this.quad.render(renderer);
    } finally {
      renderer.autoClear = clear;
    }
  }
  dispose() {
    this.cancel();
    this.frame?.dispose();
    this.frame = null;
    this.material.dispose();
    this.quad.dispose();
  }
}
