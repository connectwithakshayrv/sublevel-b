import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uFear: { value: 0 },
    uGlitch: { value: 0 },
    uRed: { value: 0 },
    uFade: { value: 0 },
    uWhite: { value: 0 },
    uCalm: { value: 0 },
    uRes: { value: new THREE.Vector2(1280, 720) },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform float uTime, uFear, uGlitch, uRed, uFade, uWhite, uCalm;
    uniform vec2 uRes;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
    void main() {
      // Reduced-flashing mode attenuates every temporal/strobing term.
      float calm = clamp(uCalm, 0.0, 1.0);
      float fear = uFear * (1.0 - 0.4 * calm);
      float glitch = uGlitch * (1.0 - 0.9 * calm);
      float red = uRed * (1.0 - 0.65 * calm);
      float strobe = 1.0 - 0.85 * calm;
      vec2 uv = vUv;
      if (glitch > 0.001) {
        float band = floor(uv.y * 34.0 + uTime * 47.0);
        float h = hash(vec2(band, floor(uTime * 26.0)));
        if (h > 0.7) uv.x += (hash(vec2(band, 7.0)) - 0.5) * 0.16 * glitch;
      }
      vec2 c = uv - 0.5;
      float r2 = dot(c, c);
      float warp = 1.0 + fear * (0.035 * sin(uTime * 1.7 * strobe) - 0.05 * r2) + glitch * 0.025 * sin(uTime * 53.0 * strobe);
      vec2 wuv = 0.5 + c * warp;
      float ca = (0.0011 + fear * 0.0075 + glitch * 0.014) * (0.35 + r2 * 3.2);
      vec3 col;
      col.r = texture2D(tDiffuse, 0.5 + (wuv - 0.5) * (1.0 + ca)).r;
      col.g = texture2D(tDiffuse, wuv).g;
      col.b = texture2D(tDiffuse, 0.5 + (wuv - 0.5) * (1.0 - ca)).b;
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(col, vec3(l) * vec3(1.04, 0.94, 0.9), 0.16 + fear * 0.42);
      // red dread pulse: slow breathing in calm mode instead of a strobe
      float pulse = mix(0.5 + 0.5 * sin(uTime * 9.5), 0.65 + 0.35 * sin(uTime * 1.6), calm);
      col += vec3(0.42, 0.025, 0.012) * red * (0.35 + 0.65 * pulse) * (0.6 + 0.9 * r2);
      float vig = smoothstep(0.92, 0.22, length(c * vec2(1.0, 1.12)));
      float v2 = mix(vig, pow(vig, 1.7), 0.5 + fear * 0.35);
      col *= mix(0.28, 1.0, v2);
      // Fine grain: subtle at rest, builds with fear and glitch, suppressed in calm mode.
      float g = hash(wuv * uRes + fract(uTime) * 113.7) - 0.5;
      float grainAmt = (0.016 + fear * 0.055 + glitch * 0.11) * (1.0 - 0.7 * calm);
      col += g * grainAmt;
      col *= 1.0 - 0.018 * sin(vUv.y * uRes.y * 1.4) * strobe;
      col *= 1.0 - 0.028 * hash(vec2(floor(uTime * 22.0), 3.7)) * (0.25 + fear * 1.1) * strobe;
      col = mix(col, vec3(1.6, 1.55, 1.45), uWhite * (1.0 - 0.6 * calm));
      col *= 1.0 - clamp(uFade, 0.0, 1.0);
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

export function createPostFX(renderer, scene, camera) {
  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(window.innerWidth, window.innerHeight);
  // Order matters: grade runs on the linear HDR image; OutputPass performs
  // tone mapping + colour-space conversion and must stay last.
  const renderPass = new RenderPass(scene, camera);
  const grade = new ShaderPass(GradeShader);
  const outputPass = new OutputPass();
  composer.addPass(renderPass);
  composer.addPass(grade);
  composer.addPass(outputPass);
  grade.uniforms.uRes.value.set(window.innerWidth * renderer.getPixelRatio(), window.innerHeight * renderer.getPixelRatio());

  const fx = {
    composer, grade, renderPass, outputPass,
    enabled: true,
    calm: false,
    setCalm(v) { fx.calm = !!v; grade.uniforms.uCalm.value = fx.calm ? 1 : 0; },
    setSize(w, h) {
      composer.setSize(w, h);
      grade.uniforms.uRes.value.set(w * renderer.getPixelRatio(), h * renderer.getPixelRatio());
    },
    render(time, { fear = 0, glitch = 0, red = 0, fade = 0, white = 0 } = {}) {
      if (!fx.enabled) { renderer.render(scene, camera); return; }
      const u = grade.uniforms;
      u.uTime.value = time; u.uFear.value = fear; u.uGlitch.value = glitch; u.uRed.value = red; u.uFade.value = fade; u.uWhite.value = white;
      composer.render();
    },
    passOrder() { return composer.passes.map(p => p.constructor.name); },
  };
  return fx;
}
