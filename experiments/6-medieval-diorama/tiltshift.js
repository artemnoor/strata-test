// Tilt-shift pass: a miniature-photography blur that grows away from a horizontal focus band,
// plus a soft vignette. Runs after bloom and before the tone-mapping OutputPass.
import * as THREE from "three";
import { Pass, FullScreenQuad } from "three/addons/postprocessing/Pass.js";

const VERT = /* glsl */`
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const FRAG = /* glsl */`
uniform sampler2D tDiffuse;
uniform vec2 uResolution;
uniform float uFocus, uBand, uAmount, uVignette;
varying vec2 vUv;
void main(){
  float d = abs(vUv.y - uFocus) - uBand;
  float k = smoothstep(0.0, 0.33, d);
  // a touch of defocus toward the side edges keeps the tilt-shift lens feel
  k = max(k, smoothstep(0.37, 0.64, abs(vUv.x - 0.5)) * 0.28);
  float radius = k * uAmount * (uResolution.y / 600.0);
  vec2 px = radius / uResolution;
  vec3 col = vec3(0.0);
  float wsum = 0.0;
  for (int i = 0; i < 12; i++) {
    float fi = float(i);
    float a = fi * 2.399963 + 0.7;
    float r = sqrt((fi + 0.5) / 12.0);
    vec2 off = vec2(cos(a), sin(a)) * r * px;
    col += texture2D(tDiffuse, vUv + off).rgb;
    wsum += 1.0;
  }
  col /= wsum;
  vec2 q = vUv - 0.5;
  float asp = uResolution.x / uResolution.y;
  q.x *= (asp > 1.0 ? 0.82 : 1.15);
  float vig = smoothstep(0.36, 0.96, length(q));
  col *= 1.0 - uVignette * vig;
  gl_FragColor = vec4(col, 1.0);
}`;

export class TiltShiftPass extends Pass {
  constructor() {
    super();
    this.uniforms = {
      tDiffuse: { value: null },
      uResolution: { value: new THREE.Vector2(1, 1) },
      uFocus: { value: 0.5 },
      uBand: { value: 0.135 },
      uAmount: { value: 7.0 },
      uVignette: { value: 0.34 },
    };
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false,
    });
    this.fsQuad = new FullScreenQuad(this.material);
  }
  setSize(width, height) {
    this.uniforms.uResolution.value.set(width, height);
  }
  render(renderer, writeBuffer, readBuffer) {
    this.uniforms.tDiffuse.value = readBuffer.texture;
    if (this.renderToScreen) {
      renderer.setRenderTarget(null);
    } else {
      renderer.setRenderTarget(writeBuffer);
      if (this.clear) renderer.clear();
    }
    this.fsQuad.render(renderer);
  }
  dispose() {
    this.material.dispose();
    this.fsQuad.dispose();
  }
}
