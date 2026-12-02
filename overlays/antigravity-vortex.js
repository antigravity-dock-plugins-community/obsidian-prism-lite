// Obsidian Prism Lite — Antigravity Particle Vortex Renderer (Arc-Gather Edition)

(function (root) {
  'use strict';
  const G = root || (typeof globalThis !== 'undefined' ? globalThis : window);
  if (!G) return;

  const OFFICIAL_CFG = Object.freeze({
    ringWidth: 0.011,
    ringWidth2: 0.107,
    ringDisplacement: 0.53,
    particlesScale: 0.59,
  });

  const DENSITY_PRESETS = Object.freeze({
    sparse: 155,
    normal: 188,
    official: 230,
  });

  const RUSH_PRESETS = Object.freeze({
    soft: Object.freeze({ dur: 1.55, bend: 0.70, gather: 0.071, drag: 0.18, springOmega: 4.8, springZeta: 0.74 }),
    normal: Object.freeze({ dur: 1.44, bend: 0.88, gather: 0.104, drag: 0.28, springOmega: 5.4, springZeta: 0.65 }),
    strong: Object.freeze({ dur: 1.48, bend: 1.05, gather: 0.120, drag: 0.38, springOmega: 6.0, springZeta: 0.56 }),
  });

  const RIPPLE_PRESETS = Object.freeze({
    off: Object.freeze({ amp: 0.0, lift: 0.0, maxR: 0.16, life: 1.55, width: 0.022 }),
    gentle: Object.freeze({ amp: 0.032, lift: 0.30, maxR: 0.12, life: 1.45, width: 0.019 }),
    normal: Object.freeze({ amp: 0.055, lift: 0.48, maxR: 0.16, life: 1.65, width: 0.022 }),
    strong: Object.freeze({ amp: 0.090, lift: 0.75, maxR: 0.21, life: 1.80, width: 0.026 }),
  });

  const THEME_PRESETS = Object.freeze({
    light: Object.freeze({
      colorScheme: 1,
      color1: '#2c64ed',
      color2: '#f84242',
      color3: '#ffcf03',
    }),
    dark: Object.freeze({
      colorScheme: 0,
      color1: '#5b8cff',
      color2: '#f85a5a',
      color3: '#ffd22b',
    }),
    'light-mono': Object.freeze({
      colorScheme: 1,
      color1: '#475569',
      color2: '#64748b',
      color3: '#94a3b8',
    }),
    'dark-mono': Object.freeze({
      colorScheme: 0,
      color1: '#cbd5e1',
      color2: '#94a3b8',
      color3: '#64748b',
    }),
  });

  const TEX_SIZE = 128;
  const TEX_LEN = TEX_SIZE * TEX_SIZE;
  const WORLD_HALF_H = 3.1 * Math.tan((20 * Math.PI) / 180);
  const LOCAL_HALF_H = WORLD_HALF_H / 5.0;

  function resolveVortexTheme(isDark, accentTone) {
    const mono = String(accentTone || '').trim() === 'mono';
    if (isDark) return mono ? THEME_PRESETS['dark-mono'] : THEME_PRESETS.dark;
    return mono ? THEME_PRESETS['light-mono'] : THEME_PRESETS.light;
  }

  function breathingRadius(time) {
    return 0.175 + Math.sin(time) * 0.03 + Math.cos(time * 3.0) * 0.02;
  }

  function smootherstep(t) {
    const c = Math.max(0, Math.min(1, Number(t) || 0));
    return c * c * c * (c * (c * 6 - 15) + 10);
  }

  function mapRange(v, a1, b1, a2, b2) {
    return ((v - a1) * (b2 - a2)) / (b1 - a1) + a2;
  }

  function hexToRgb(hex) {
    const clean = String(hex || '#000000').replace('#', '');
    return [
      parseInt(clean.slice(0, 2), 16) / 255,
      parseInt(clean.slice(2, 4), 16) / 255,
      parseInt(clean.slice(4, 6), 16) / 255,
    ];
  }

  class Noise1D {
    constructor() {
      this.MAX_VERTICES = 256;
      this.MASK = this.MAX_VERTICES - 1;
      this.r = new Array(this.MAX_VERTICES);
      for (let i = 0; i < this.MAX_VERTICES; i++) {
        this.r[i] = Math.random();
      }
    }
    getVal(x) {
      const n = Math.floor(x);
      const f = x - n;
      const s = f * f * (3 - 2 * f);
      const a = ((n % this.MASK) + this.MASK) % this.MASK;
      const b = (a + 1) % this.MASK;
      return this.r[a] * (1 - s) + this.r[b] * s;
    }
  }

  function samplePoissonPoints(size, minDist, maxDist, tries) {
    const cellSize = minDist / Math.SQRT2;
    const cols = Math.ceil(size / cellSize);
    const rows = Math.ceil(size / cellSize);
    const grid = new Int32Array(cols * rows).fill(-1);
    const points = [];
    const active = [];
    const delta = maxDist - minDist;

    function addPoint(x, y) {
      const idx = points.length;
      points.push([x, y]);
      active.push(idx);
      const gx = Math.floor(x / cellSize);
      const gy = Math.floor(y / cellSize);
      grid[gy * cols + gx] = idx;
    }

    function inNeighbourhood(x, y) {
      const gx = Math.floor(x / cellSize);
      const gy = Math.floor(y / cellSize);
      const minX = Math.max(0, gx - 2);
      const maxX = Math.min(cols - 1, gx + 2);
      const minY = Math.max(0, gy - 2);
      const maxY = Math.min(rows - 1, gy + 2);
      const minSq = minDist * minDist;
      for (let yy = minY; yy <= maxY; yy++) {
        const rowOff = yy * cols;
        for (let xx = minX; xx <= maxX; xx++) {
          const pIdx = grid[rowOff + xx];
          if (pIdx !== -1) {
            const dx = x - points[pIdx][0];
            const dy = y - points[pIdx][1];
            if (dx * dx + dy * dy < minSq) return true;
          }
        }
      }
      return false;
    }

    addPoint(size * 0.5, size * 0.5);

    while (active.length > 0) {
      const qIdx = active[0];
      const base = points[qIdx];
      let found = false;
      for (let k = 0; k < tries; k++) {
        const angle = Math.random() * Math.PI * 2;
        const dist = minDist + 0.0001 + Math.random() * delta;
        const nx = base[0] + Math.cos(angle) * dist;
        const ny = base[1] + Math.sin(angle) * dist;
        if (nx >= 0 && nx < size && ny >= 0 && ny < size && !inNeighbourhood(nx, ny)) {
          addPoint(nx, ny);
          found = true;
          break;
        }
      }
      if (!found) active.shift();
    }
    return points;
  }

  const SNOISE_GLSL = `
    vec4 permute(vec4 x){return mod(((x*34.0)+1.0)*x, 289.0);}
    vec4 taylorInvSqrt(vec4 r){return 1.79284291400159 - 0.85373472095314 * r;}

    float snoise(vec3 v){
      const vec2  C = vec2(1.0/6.0, 1.0/3.0);
      const vec4  D = vec4(0.0, 0.5, 1.0, 2.0);

      vec3 i  = floor(v + dot(v, C.yyy));
      vec3 x0 = v - i + dot(i, C.xxx);

      vec3 g = step(x0.yzx, x0.xyz);
      vec3 l = 1.0 - g;
      vec3 i1 = min(g.xyz, l.zxy);
      vec3 i2 = max(g.xyz, l.zxy);

      vec3 x1 = x0 - i1 + 1.0 * C.xxx;
      vec3 x2 = x0 - i2 + 2.0 * C.xxx;
      vec3 x3 = x0 - 1.0 + 3.0 * C.xxx;

      i = mod(i, 289.0);
      vec4 p = permute(permute(permute(
                i.z + vec4(0.0, i1.z, i2.z, 1.0))
              + i.y + vec4(0.0, i1.y, i2.y, 1.0))
              + i.x + vec4(0.0, i1.x, i2.x, 1.0));

      float n_ = 1.0/7.0;
      vec3  ns = n_ * D.wyz - D.xzx;

      vec4 j = p - 49.0 * floor(p * ns.z * ns.z);

      vec4 x_ = floor(j * ns.z);
      vec4 y_ = floor(j - 7.0 * x_);

      vec4 x = x_ * ns.x + ns.yyyy;
      vec4 y = y_ * ns.x + ns.yyyy;
      vec4 h = 1.0 - abs(x) - abs(y);

      vec4 b0 = vec4(x.xy, y.xy);
      vec4 b1 = vec4(x.zw, y.zw);

      vec4 s0 = floor(b0) * 2.0 + 1.0;
      vec4 s1 = floor(b1) * 2.0 + 1.0;
      vec4 sh = -step(h, vec4(0.0));

      vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
      vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;

      vec3 p0 = vec3(a0.xy, h.x);
      vec3 p1 = vec3(a0.zw, h.y);
      vec3 p2 = vec3(a1.xy, h.z);
      vec3 p3 = vec3(a1.zw, h.w);

      vec4 norm = taylorInvSqrt(vec4(dot(p0,p0), dot(p1,p1), dot(p2,p2), dot(p3,p3)));
      p0 *= norm.x;
      p1 *= norm.y;
      p2 *= norm.z;
      p3 *= norm.w;

      vec4 m = max(0.6 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0);
      m = m * m;
      return 42.0 * dot(m * m, vec4(dot(p0,x0), dot(p1,x1), dot(p2,x2), dot(p3,x3)));
    }
  `;

  const SIM_VERT = `#version 300 es
    in vec2 aPosition;
    void main() {
      gl_Position = vec4(aPosition, 0.0, 1.0);
    }
  `;

  const SIM_FRAG = `#version 300 es
    precision highp float;

    uniform sampler2D uPrevPos;
    uniform sampler2D uPrevVis;
    uniform sampler2D uRefs;

    uniform vec2 uRingPos;
    uniform float uTime;
    uniform float uDt;
    uniform float uRingRadius;
    uniform float uRingVelR;
    uniform float uRingDrag;
    uniform float uRingWidth;
    uniform float uRingWidth2;
    uniform float uRingDisplacement;
    uniform float uPresence;

    uniform vec4 uRipples[6];
    uniform float uRippleAmp;
    uniform float uRippleLift;
    uniform float uRippleMaxR;
    uniform float uRippleLife;
    uniform float uRippleWidth;

    layout(location = 0) out vec4 outPos;
    layout(location = 1) out vec4 outVis;

    ${SNOISE_GLSL}

    void main() {
      vec2 uv = gl_FragCoord.xy / vec2(${TEX_SIZE}.0, ${TEX_SIZE}.0);
      vec4 prevPos = texture(uPrevPos, uv);
      vec4 prevVis = texture(uPrevVis, uv);
      vec4 ref = texture(uRefs, uv);

      vec2 prevOfficial = prevPos.xy;
      vec2 extraDisp = prevPos.zw;
      float scale = prevVis.x;
      float lumVel = prevVis.y;
      vec2 extraVel = prevVis.zw;

      vec2 refPos = ref.xy;
      float time = uTime * 0.5;
      vec2 curentPos = refPos;

      float dist = distance(curentPos, uRingPos);
      float noise0 = snoise(vec3(curentPos * 0.2 + vec2(18.4924, 72.9744), time * 0.5));
      float dist1 = distance(curentPos + (noise0 * 0.005), uRingPos);

      float t = smoothstep(uRingRadius - (uRingWidth * 2.0), uRingRadius, dist)
              - smoothstep(uRingRadius, uRingRadius + uRingWidth, dist1);
      float t2 = smoothstep(uRingRadius - (uRingWidth2 * 2.0), uRingRadius, dist)
               - smoothstep(uRingRadius, uRingRadius + uRingWidth2, dist1);
      float t3 = smoothstep(uRingRadius + uRingWidth2, uRingRadius, dist);

      t = pow(t, 2.0);
      t2 = pow(t2, 3.0);

      t += t2 * 3.0;
      t += t3 * 0.4;
      t += snoise(vec3(curentPos * 30.0 + vec2(11.4924, 12.9744), time * 0.5)) * t3 * 0.5;

      float nS = snoise(vec3(curentPos * 2.0 + vec2(18.4924, 72.9744), time * 0.5));
      t += pow((nS + 1.5) * 0.5, 2.0) * 0.6;
      float tRing = t;

      float noise1 = snoise(vec3(curentPos * 4.0 + vec2(88.494, 32.4397), time * 0.35));
      float noise2 = snoise(vec3(curentPos * 4.0 + vec2(50.904, 120.947), time * 0.35));
      float noise3 = snoise(vec3(curentPos * 20.0 + vec2(18.4924, 72.9744), time * 0.5));
      float noise4 = snoise(vec3(curentPos * 20.0 + vec2(50.904, 120.947), time * 0.5));

      vec2 disp = vec2(noise1, noise2) * 0.03;
      disp += vec2(noise3, noise4) * 0.005;
      disp.x += sin((refPos.x * 20.0) + (time * 4.0)) * 0.02 * clamp(dist, 0.0, 1.0);
      disp.y += cos((refPos.y * 20.0) + (time * 3.0)) * 0.02 * clamp(dist, 0.0, 1.0);

      vec2 pos = prevOfficial * 0.8;
      pos -= (uRingPos - (curentPos + disp)) * pow(t2, 0.75) * uRingDisplacement * uPresence;

      vec2 toMouse = uRingPos - curentPos;
      vec2 dirToMouse = toMouse / max(dist, 0.0001);
      float ringDragBand = exp(-pow((dist - uRingRadius) / 0.10, 2.0));
      float dragImpulse = clamp(-uRingVelR * uRingDrag, -0.35, 0.45);
      pos += dirToMouse * dragImpulse * ringDragBand;

      vec2 officialPos = curentPos + disp + (pos * 0.25);

      float stepDt = min(uDt, 0.04);
      vec2 curWorld = officialPos + extraDisp;
      float rippleScaleBoost = 0.0;
      for (int i = 0; i < 6; i++) {
        vec4 rp = uRipples[i];
        if (rp.w > 0.001) {
          float age = rp.z;
          float prog = clamp(age / max(uRippleLife, 0.01), 0.0, 1.0);
          if (prog < 1.0) {
            float waveR = uRippleMaxR * (1.0 - pow(1.0 - prog, 2.2));
            vec2 rVec = curWorld - rp.xy;
            float rDist = length(rVec);
            float diff = rDist - waveR;
            float rw = uRippleWidth;
            if (abs(diff) < rw * 2.5) {
              float env = exp(-(diff * diff) / (2.0 * rw * rw));
              float decay = pow(1.0 - prog, 1.5);
              float str = env * decay * rp.w;
              float wave = sin((diff / rw) * 2.2);
              float crest = cos((diff / rw) * 1.4) * 0.5 + 0.5;
              vec2 rDir = rVec / max(rDist, 0.0001);
              extraVel += rDir * wave * (uRippleAmp * 16.0) * str * stepDt;
              rippleScaleBoost += crest * uRippleLift * str;
            }
          }
        }
      }

      float hdt = stepDt * 0.5;
      for (int s = 0; s < 2; s++) {
        vec2 acc = -extraDisp * 24.0 - extraVel * 7.8;
        extraVel += acc * hdt;
        extraDisp += extraVel * hdt;
      }

      float tIdle = 1.95 + 0.60 * ((nS + 1.0) * 0.5);
      float targetScale = mix(tIdle, tRing, uPresence) + rippleScaleBoost;

      float scaleRate = 1.0 - exp(-min(uDt, 0.05) * 10.0);
      scale += (targetScale - scale) * scaleRate;

      float targetLum = mix(0.95, scale * 0.5, uPresence);
      lumVel += (targetLum - lumVel) * (1.0 - exp(-min(uDt, 0.05) * 10.0));

      outPos = vec4(officialPos, extraDisp);
      outVis = vec4(scale, lumVel, extraVel);
    }
  `;

  const RENDER_VERT = `#version 300 es
    precision highp float;

    in vec2 aUv;

    uniform sampler2D uPosTex;
    uniform sampler2D uVisTex;
    uniform float uParticleScale;
    uniform float uPixelRatio;
    uniform float uAspect;
    uniform float uEntryProgress;
    uniform float uEntryBend;
    uniform float uGatherStrength;
    uniform float uGatherEdge;
    uniform vec2 uRingPos;

    out vec2 vLocalPos;
    out float vScale;
    out float vVelocity;
    out vec2 vColorPos;

    vec2 cubic(vec2 a, vec2 b, vec2 c, vec2 d, float t) {
      float s = 1.0 - t;
      return s*s*s*a + 3.0*s*s*t*b + 3.0*s*t*t*c + t*t*t*d;
    }

    float easeFromRest(float t) {
      return t*t*t * (7.0 + t * (4.0*t - 10.0));
    }

    vec2 gatherOffset(vec2 position) {
      vec2 radial = position - uRingPos * 1.25;
      float radius = length(radial);
      float gap = radius - uGatherEdge;
      if (gap <= 0.0 || gap >= 0.45) return vec2(0.0);

      float depth = uGatherStrength * smoothstep(0.0, 0.205, gap)
                  * (1.0 - smoothstep(0.185, 0.45, gap));
      float bend = depth * uEntryBend;
      vec2 tip = vec2(-depth, 0.82 * bend);
      vec2 atTurn = vec2(radius, 0.0) + tip;
      vec2 tangentAtTurn = normalize(vec2(-atTurn.y, atTurn.x)) * (0.19 * bend);
      const float INHALE = 3.0 / 7.0;
      vec2 travel;
      if (uEntryProgress <= INHALE) {
        float t = easeFromRest(uEntryProgress / INHALE);
        travel = cubic(vec2(0.0), vec2(-0.32 * depth, 0.78 * bend), tip - tangentAtTurn, tip, t);
      } else {
        float t = 1.0 - easeFromRest((1.0 - uEntryProgress) / (1.0 - INHALE));
        travel = cubic(tip, tip + tangentAtTurn * ((1.0 - INHALE) / INHALE), vec2(-0.29 * depth, 0.12 * bend), vec2(0.0), t);
      }
      vec2 direction = radial / radius;
      return travel.x * direction + travel.y * vec2(-direction.y, direction.x);
    }

    void main() {
      vec4 p = texture(uPosTex, aUv);
      vec4 vis = texture(uVisTex, aUv);
      vec2 renderPos = p.xy + p.zw;
      vColorPos = renderPos;
      vScale = vis.x;
      vVelocity = vis.y;
      if (uGatherStrength > 0.0) renderPos += gatherOffset(renderPos);
      vLocalPos = renderPos;
      const float F_SCALE = 4.431415192668746;
      gl_Position = vec4(renderPos.x * (F_SCALE / uAspect), renderPos.y * F_SCALE, 0.0, 1.0);
      gl_PointSize = (vScale * 7.0) * (uPixelRatio * 0.5) * uParticleScale;
    }
  `;

  const RENDER_FRAG = `#version 300 es
    precision highp float;

    in vec2 vLocalPos;
    in float vScale;
    in float vVelocity;
    in vec2 vColorPos;

    uniform vec3 uColor1;
    uniform vec3 uColor2;
    uniform vec3 uColor3;
    uniform vec2 uRingPos;
    uniform float uAlpha;
    uniform float uTime;
    uniform highp int uColorScheme;
    uniform float uPresence;

    out vec4 fragColor;

    ${SNOISE_GLSL}

    float sdRoundBox(in vec2 p, in vec2 b, in vec4 r) {
      r.xy = (p.x > 0.0) ? r.xy : r.zw;
      r.x  = (p.y > 0.0) ? r.x  : r.y;
      vec2 q = abs(p) - b + r.x;
      return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r.x;
    }

    vec2 rotate(vec2 v, float a) {
      float s = sin(a);
      float c = cos(a);
      mat2 m = mat2(c, s, -s, c);
      return m * v;
    }

    vec3 particleColor(vec2 site) {
      float noiseColor = snoise(vec3(site * 2.0 + vec2(74.664, 91.556), uTime * 0.5));
      noiseColor = (noiseColor + 1.0) * 0.5;
      float idleNoise = snoise(vec3(site * 3.8 + vec2(31.415, 62.831), uTime * 1.1));
      float idle = smoothstep(0.16, 0.84, (idleNoise + 1.0) * 0.5);
      float gathered = smoothstep(0.0, 0.75, pow(noiseColor, 2.0));
      float progress = mix(idle, gathered, uPresence);
      float h = mix(0.52, 0.8, uPresence);
      return clamp(mix(
        mix(uColor1, uColor2, progress / h),
        mix(uColor2, uColor3, (progress - h) / (1.0 - h)),
        step(h, progress)
      ), 0.0, 1.0);
    }

    void main() {
      float noiseAngle = snoise(vec3(vLocalPos * 10.0 + vec2(18.4924, 72.9744), uTime * 0.85));
      float angle = atan(vLocalPos.y - uRingPos.y, vLocalPos.x - uRingPos.x);

      vec2 uv = gl_PointCoord.xy - vec2(0.5);
      uv.y *= -1.0;

      float idleAngle = noiseAngle * 1.4;
      float gatheredAngle = -angle + (noiseAngle * 0.5);
      vec2 dirIdle = vec2(cos(idleAngle), sin(idleAngle));
      vec2 dirGath = vec2(cos(gatheredAngle), sin(gatheredAngle));
      vec2 dir = normalize(mix(dirIdle, dirGath, smoothstep(0.05, 0.75, uPresence)));
      uv = rotate(uv, atan(dir.y, dir.x));

      float rounded = sdRoundBox(uv, vec2(0.5, 0.2), vec4(0.25));
      rounded = smoothstep(0.1, 0.0, rounded);

      float a = uAlpha * rounded * smoothstep(0.1, 0.2, vScale);
      if (a < 0.01) {
        discard;
      }

      vec3 color = particleColor(vColorPos);
      color = mix(color, color * clamp(vVelocity, 0.0, 1.0), float(uColorScheme));

      float outA = clamp(a, 0.0, 1.0);
      fragColor = vec4(color * outA, outA);
    }
  `;

  function createFallbackLoop(request, cancel, draw) {
    let interval = 1000 / 60;
    const tolerance = 0.35;
    let frame = null;
    let next = null;

    function start() {
      if (frame === null) frame = request(tick);
    }
    function tick(now) {
      frame = null;
      if (interval <= 0) {
        if (draw(now) === false) {
          next = null;
          return;
        }
        start();
        return;
      }
      if (next === null) next = now;
      if (now + tolerance >= next) {
        next += (1 + Math.floor((now + tolerance - next) / interval)) * interval;
        if (draw(now) === false) {
          next = null;
          return;
        }
      }
      start();
    }
    function stop() {
      if (frame !== null) cancel(frame);
      frame = next = null;
    }
    function setFps(fps) {
      const n = Number(fps);
      const value = (fps !== undefined && fps !== null && fps !== '' && typeof fps !== 'boolean' && n === 0)
        ? 0
        : 1000 / (Number.isFinite(n) && n > 0 ? n : 60);
      if (interval === value) return;
      stop();
      interval = value;
    }
    return { start, stop, setFps };
  }

  function createAntigravityVortexController({
    rippleCore = G.__agPrismLiteRippleCore || null,
    isDestroyed = () => false,
    isAllowed = () => true,
    isDarkTheme = () => true,
    motionReduced = () => false,
    getTargetFps = () => 60,
    getAmbientIntensity = () => 1,
    getAccentTone = () => 'follow',
    getVortexConfig = () => ({ density: 'normal', rush: 'normal', ripple: 'normal' }),
  } = {}) {
    let destroyed = false;
    let glLost = false;
    let initFailed = false;
    let motionPaused = false;
    let presented = false;

    let host = null;
    let canvas = null;
    let currentRoot = null;
    let gl = null;
    let fboInternal = 0;
    let fboType = 0;
    let simProgram = null;
    let renderProgram = null;
    let simVao = null;
    let ptsVao = null;
    let quadBuf = null;
    let uvBuf = null;
    let refTex = null;
    let srcTarget = null;
    let dstTarget = null;
    let simLoc = null;
    let renLoc = null;

    let ro = null;
    let resizeTimer = null;
    let cachedRootRect = null;
    let cachedRootRectAt = 0;

    let cssWidth = 1200;
    let cssHeight = 800;
    let pixelRatio = 1;
    let aspect = 1.5;
    let particleScale = (1200 / 2000) * OFFICIAL_CFG.particlesScale;

    let pointCount = 0;
    let pointRows = 0;
    let activeDensityKey = null;

    const noise1D = new Noise1D();
    const pointer = { x: 0, y: 0, hasMoved: false, inside: false };
    const ringPos = { x: 0, y: 0 };
    const ringVel = { x: 0, y: 0 };
    const cursorPos = { x: 0, y: 0 };
    const ripples = [];
    const rippleUniformBuf = new Float32Array(6 * 4);
    const entry = { active: false, phase: 0, rate: 0, config: RUSH_PRESETS.normal };

    let simTime = 0;
    let lastPerf = 0;
    let lastBreathRadius = breathingRadius(0);
    let wasInside = false;
    let windowListenersAttached = false;
    let attachedRoot = null;

    const loopFactory = rippleCore?.createHomeFrameLoop || createFallbackLoop;
    const reqAnim = (fn) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(fn) : setTimeout(() => fn(performance.now()), 16));
    const cancelAnim = (id) => {
      if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(id);
      else clearTimeout(id);
    };
    const loop = loopFactory(reqAnim, cancelAnim, drawFrame);

    function readCfg() {
      const raw = (typeof getVortexConfig === 'function' ? getVortexConfig() : null) || {};
      return {
        density: DENSITY_PRESETS[raw.density] ? raw.density : 'normal',
        rush: RUSH_PRESETS[raw.rush] ? raw.rush : 'normal',
        ripple: RIPPLE_PRESETS[raw.ripple] ? raw.ripple : 'normal',
      };
    }

    function compileShader(type, src) {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(sh);
        gl.deleteShader(sh);
        throw new Error(log || 'Shader compile failed');
      }
      return sh;
    }

    function createProgram(vsSrc, fsSrc) {
      const vs = compileShader(gl.VERTEX_SHADER, vsSrc);
      const fs = compileShader(gl.FRAGMENT_SHADER, fsSrc);
      const prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        const log = gl.getProgramInfoLog(prog);
        gl.deleteProgram(prog);
        throw new Error(log || 'Program link failed');
      }
      return prog;
    }

    function createDataTexture(data) {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        fboInternal,
        TEX_SIZE,
        TEX_SIZE,
        0,
        gl.RGBA,
        data ? gl.FLOAT : fboType,
        data
      );
      gl.bindTexture(gl.TEXTURE_2D, null);
      return tex;
    }

    function createMrtTarget(posData, visData) {
      const posTex = createDataTexture(posData);
      const visTex = createDataTexture(visData);
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, posTex, 0);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, visTex, 0);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
      if (!posData && !visData) {
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return { posTex, visTex, fbo };
    }

    function disposeMrtTarget(target) {
      if (!target || !gl) return;
      try { gl.deleteFramebuffer(target.fbo); } catch {}
      try { gl.deleteTexture(target.posTex); } catch {}
      try { gl.deleteTexture(target.visTex); } catch {}
    }

    function rebuildParticles(densityKey) {
      if (!gl || glLost) return;
      activeDensityKey = densityKey;
      const density = DENSITY_PRESETS[densityKey] || DENSITY_PRESETS.normal;
      const minD = mapRange(density, 0, 300, 10, 2);
      const maxD = mapRange(density, 0, 300, 11, 3);
      const rawPoints = samplePoissonPoints(500, minD, maxD, 20);
      pointCount = Math.min(rawPoints.length, TEX_LEN);
      pointRows = Math.ceil(pointCount / TEX_SIZE);

      const refData = new Float32Array(TEX_LEN * 4);
      const initPosData = new Float32Array(TEX_LEN * 4);
      const initVisData = new Float32Array(TEX_LEN * 4);

      for (let i = 0; i < pointCount; i++) {
        const off = i * 4;
        const rx = (rawPoints[i][0] - 250) / 250;
        const ry = (rawPoints[i][1] - 250) / 250;
        refData[off + 0] = rx;
        refData[off + 1] = ry;
        refData[off + 2] = Math.random();
        refData[off + 3] = Math.random();

        initPosData[off + 0] = rx;
        initPosData[off + 1] = ry;
        initPosData[off + 2] = 0;
        initPosData[off + 3] = 0;

        initVisData[off + 0] = 2.20;
        initVisData[off + 1] = 0.95;
        initVisData[off + 2] = 0;
        initVisData[off + 3] = 0;
      }

      if (refTex) gl.deleteTexture(refTex);
      disposeMrtTarget(srcTarget);
      disposeMrtTarget(dstTarget);

      refTex = createDataTexture(refData);
      srcTarget = createMrtTarget(initPosData, initVisData);
      dstTarget = createMrtTarget(null, null);
    }

    function ensureInitialized() {
      if (initFailed || destroyed || glLost) return false;
      if (gl && simProgram && renderProgram) return true;
      if (typeof document === 'undefined') return false;

      host = document.createElement('div');
      host.className = 'ag-lite-ripple-host ag-lite-vortex-host';
      host.setAttribute('aria-hidden', 'true');
      host.setAttribute('translate', 'no');
      host.setAttribute('data-no-translate', 'true');
      host.setAttribute('data-antigravity-zh-skip', '1');
      host.setAttribute('data-ag-localization-skip', 'true');
      host.setAttribute('data-ag-lite-owned', '1');

      canvas = document.createElement('canvas');
      canvas.className = 'ag-lite-vortex-canvas';
      canvas.setAttribute('aria-hidden', 'true');
      canvas.setAttribute('data-ag-lite-owned', '1');
      host.appendChild(canvas);

      const context = typeof canvas.getContext === 'function'
        ? canvas.getContext('webgl2', {
            antialias: true,
            alpha: true,
            premultipliedAlpha: true,
            powerPreference: 'high-performance',
            preserveDrawingBuffer: false,
            stencil: false,
          })
        : null;
      if (!context) {
        initFailed = true;
        host = null;
        canvas = null;
        return false;
      }

      const extFloat = context.getExtension('EXT_color_buffer_float');
      const extHalfFloat = extFloat ? null : context.getExtension('EXT_color_buffer_half_float');
      if (!extFloat && !extHalfFloat) {
        initFailed = true;
        host = null;
        canvas = null;
        return false;
      }

      gl = context;
      fboInternal = extFloat ? gl.RGBA32F : gl.RGBA16F;
      fboType = extFloat ? gl.FLOAT : gl.HALF_FLOAT;

      try {
        simProgram = createProgram(SIM_VERT, SIM_FRAG);
        renderProgram = createProgram(RENDER_VERT, RENDER_FRAG);

        simVao = gl.createVertexArray();
        gl.bindVertexArray(simVao);
        quadBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        const simPosLoc = gl.getAttribLocation(simProgram, 'aPosition');
        gl.enableVertexAttribArray(simPosLoc);
        gl.vertexAttribPointer(simPosLoc, 2, gl.FLOAT, false, 0, 0);

        ptsVao = gl.createVertexArray();
        gl.bindVertexArray(ptsVao);
        const uvArray = new Float32Array(TEX_LEN * 2);
        for (let i = 0; i < TEX_LEN; i++) {
          uvArray[i * 2] = ((i % TEX_SIZE) + 0.5) / TEX_SIZE;
          uvArray[i * 2 + 1] = (Math.floor(i / TEX_SIZE) + 0.5) / TEX_SIZE;
        }
        uvBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
        gl.bufferData(gl.ARRAY_BUFFER, uvArray, gl.STATIC_DRAW);
        const ptUvLoc = gl.getAttribLocation(renderProgram, 'aUv');
        gl.enableVertexAttribArray(ptUvLoc);
        gl.vertexAttribPointer(ptUvLoc, 2, gl.FLOAT, false, 0, 0);
        gl.bindVertexArray(null);

        simLoc = {
          uPrevPos: gl.getUniformLocation(simProgram, 'uPrevPos'),
          uPrevVis: gl.getUniformLocation(simProgram, 'uPrevVis'),
          uRefs: gl.getUniformLocation(simProgram, 'uRefs'),
          uRingPos: gl.getUniformLocation(simProgram, 'uRingPos'),
          uTime: gl.getUniformLocation(simProgram, 'uTime'),
          uDt: gl.getUniformLocation(simProgram, 'uDt'),
          uRingRadius: gl.getUniformLocation(simProgram, 'uRingRadius'),
          uRingVelR: gl.getUniformLocation(simProgram, 'uRingVelR'),
          uRingDrag: gl.getUniformLocation(simProgram, 'uRingDrag'),
          uRingWidth: gl.getUniformLocation(simProgram, 'uRingWidth'),
          uRingWidth2: gl.getUniformLocation(simProgram, 'uRingWidth2'),
          uRingDisplacement: gl.getUniformLocation(simProgram, 'uRingDisplacement'),
          uPresence: gl.getUniformLocation(simProgram, 'uPresence'),
          uRipples: gl.getUniformLocation(simProgram, 'uRipples[0]'),
          uRippleAmp: gl.getUniformLocation(simProgram, 'uRippleAmp'),
          uRippleLift: gl.getUniformLocation(simProgram, 'uRippleLift'),
          uRippleMaxR: gl.getUniformLocation(simProgram, 'uRippleMaxR'),
          uRippleLife: gl.getUniformLocation(simProgram, 'uRippleLife'),
          uRippleWidth: gl.getUniformLocation(simProgram, 'uRippleWidth'),
        };

        renLoc = {
          uPosTex: gl.getUniformLocation(renderProgram, 'uPosTex'),
          uVisTex: gl.getUniformLocation(renderProgram, 'uVisTex'),
          uEntryProgress: gl.getUniformLocation(renderProgram, 'uEntryProgress'),
          uEntryBend: gl.getUniformLocation(renderProgram, 'uEntryBend'),
          uGatherStrength: gl.getUniformLocation(renderProgram, 'uGatherStrength'),
          uGatherEdge: gl.getUniformLocation(renderProgram, 'uGatherEdge'),
          uTime: gl.getUniformLocation(renderProgram, 'uTime'),
          uColor1: gl.getUniformLocation(renderProgram, 'uColor1'),
          uColor2: gl.getUniformLocation(renderProgram, 'uColor2'),
          uColor3: gl.getUniformLocation(renderProgram, 'uColor3'),
          uAlpha: gl.getUniformLocation(renderProgram, 'uAlpha'),
          uRingPos: gl.getUniformLocation(renderProgram, 'uRingPos'),
          uParticleScale: gl.getUniformLocation(renderProgram, 'uParticleScale'),
          uPixelRatio: gl.getUniformLocation(renderProgram, 'uPixelRatio'),
          uAspect: gl.getUniformLocation(renderProgram, 'uAspect'),
          uColorScheme: gl.getUniformLocation(renderProgram, 'uColorScheme'),
          uPresence: gl.getUniformLocation(renderProgram, 'uPresence'),
        };

        canvas.addEventListener('webglcontextlost', onContextLost, false);
        rebuildParticles(readCfg().density);
        lastPerf = performance.now() * 0.001;
        return true;
      } catch {
        releaseGlResources();
        initFailed = true;
        return false;
      }
    }

    function onContextLost(ev) {
      try { ev.preventDefault(); } catch {}
      glLost = true;
      loop.stop();
    }

    function refreshRootRect(force = false) {
      if (!currentRoot || typeof currentRoot.getBoundingClientRect !== 'function') return null;
      const now = performance.now();
      if (force || !cachedRootRect || now - cachedRootRectAt > 1000) {
        cachedRootRect = currentRoot.getBoundingClientRect();
        cachedRootRectAt = now;
      }
      return cachedRootRect;
    }

    function updateSize() {
      if (!currentRoot || !canvas) return;
      const w = currentRoot.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 1200) || 1200;
      const h = Math.max(1, currentRoot.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 800) || 800);
      const dpr = Math.min((typeof window !== 'undefined' ? window.devicePixelRatio : 1) || 1, 2);
      cssWidth = w;
      cssHeight = h;
      pixelRatio = dpr;
      aspect = cssWidth / cssHeight;
      const targetW = Math.max(1, Math.round(cssWidth * pixelRatio));
      const targetH = Math.max(1, Math.round(cssHeight * pixelRatio));
      if (canvas.width !== targetW) canvas.width = targetW;
      if (canvas.height !== targetH) canvas.height = targetH;
      particleScale = (Math.max(cssWidth, 1000) / 2000) * OFFICIAL_CFG.particlesScale;
      cachedRootRect = null;
    }

    function clientToNdc(clientX, clientY) {
      const rect = refreshRootRect(false);
      const left = rect ? rect.left : 0;
      const top = rect ? rect.top : 0;
      const w = Math.max(1, (rect && rect.width) || cssWidth || 1);
      const h = Math.max(1, (rect && rect.height) || cssHeight || 1);
      return {
        ndcX: ((clientX - left) / w) * 2 - 1,
        ndcY: -((clientY - top) / h) * 2 + 1,
      };
    }

    function spawnRippleAtClient(clientX, clientY, strength = 1.0) {
      const cfg = readCfg();
      if (cfg.ripple === 'off' || motionPaused || motionReduced()) return;
      const { ndcX, ndcY } = clientToNdc(clientX, clientY);
      const lx = ndcX * LOCAL_HALF_H * aspect;
      const ly = ndcY * LOCAL_HALF_H;
      ripples.push({ x: lx, y: ly, birth: simTime, strength });
      if (ripples.length > 6) ripples.shift();
      wake();
    }

    function isInsideCurrentRoot(clientX, clientY) {
      const rect = refreshRootRect(false);
      if (!rect || rect.width <= 0 || rect.height <= 0) return true;
      return clientX >= rect.left && clientX <= rect.left + rect.width &&
        clientY >= rect.top && clientY <= rect.top + rect.height;
    }

    function onPointerEnter(e) {
      if (motionPaused || motionReduced() || !isInsideCurrentRoot(e.clientX, e.clientY)) return;
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.hasMoved = true;
      pointer.inside = true;
    }

    function onPointerMove(e) {
      if (motionPaused || motionReduced()) return;
      if (!isInsideCurrentRoot(e.clientX, e.clientY)) {
        pointer.inside = false;
        return;
      }
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.hasMoved = true;
      pointer.inside = true;
    }

    function clearPointer() {
      pointer.inside = false;
    }

    function onPointerDown(e) {
      if (e.button !== 0 || motionPaused || motionReduced()) return;
      if (Number(getAmbientIntensity?.() ?? 1) <= 0.001) return;
      const target = e.target;
      if (target && typeof target.closest === 'function') {
        if (target.closest('[data-testid="agent-input-box"], [role="menu"], [role="dialog"]')) {
          return;
        }
      }
      onPointerMove(e);
      spawnRippleAtClient(e.clientX, e.clientY, 1.0);
    }

    function onVisibilityChange() {
      if (typeof document !== 'undefined' && document.hidden) {
        clearPointer();
        loop.stop();
      } else if (currentRoot && !motionPaused && !destroyed && !isDestroyed()) {
        lastPerf = performance.now() * 0.001;
        wake();
      }
    }

    function attachWindowListeners() {
      if (windowListenersAttached) return;
      windowListenersAttached = true;
      if (typeof window !== 'undefined') {
        window.addEventListener('pointercancel', clearPointer);
        window.addEventListener('blur', clearPointer);
      }
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', onVisibilityChange);
      }
    }

    function detachWindowListeners() {
      if (!windowListenersAttached) return;
      windowListenersAttached = false;
      if (typeof window !== 'undefined') {
        window.removeEventListener('pointercancel', clearPointer);
        window.removeEventListener('blur', clearPointer);
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
    }

    function detachRootListeners() {
      if (!attachedRoot) return;
      try { attachedRoot.removeEventListener('pointerenter', onPointerEnter); } catch {}
      try { attachedRoot.removeEventListener('pointermove', onPointerMove); } catch {}
      try { attachedRoot.removeEventListener('pointerleave', clearPointer); } catch {}
      try { attachedRoot.removeEventListener('pointerdown', onPointerDown); } catch {}
      try { ro?.disconnect(); } catch {}
      attachedRoot = null;
    }

    function attachRootListeners(rootEl) {
      if (attachedRoot === rootEl) return;
      detachRootListeners();
      attachedRoot = rootEl;
      rootEl.addEventListener('pointerenter', onPointerEnter, { passive: true });
      rootEl.addEventListener('pointermove', onPointerMove, { passive: true });
      rootEl.addEventListener('pointerleave', clearPointer, { passive: true });
      rootEl.addEventListener('pointerdown', onPointerDown, { passive: true });
      if (typeof ResizeObserver === 'function') {
        ro = ro || new ResizeObserver(() => {
          cachedRootRect = null;
          if (!presented) {
            updateSize();
          } else {
            if (resizeTimer !== null) clearTimeout(resizeTimer);
            resizeTimer = setTimeout(() => {
              resizeTimer = null;
              updateSize();
            }, 75);
          }
        });
        ro.observe(rootEl);
      }
    }

    function advanceEntry(inside, dt) {
      const goal = inside ? 1 : 0;
      if (entry.phase === goal) return;
      const desired = inside ? 1 / entry.config.dur : -1 / 0.72;
      const atEndpoint = entry.phase === 0 || entry.phase === 1;
      const previous = atEndpoint ? desired : entry.rate;
      const response = 0.075;
      const decay = Math.exp(-dt / response);
      const step = desired * dt + (previous - desired) * response * (1 - decay);
      entry.rate = desired + (previous - desired) * decay;
      entry.phase = Math.max(0, Math.min(1, entry.phase + step));
      if (entry.phase === goal) entry.active = false;
    }

    function drawFrame(nowMs) {
      if (destroyed || isDestroyed() || glLost || !gl || !currentRoot || !isAllowed()) return false;
      if (typeof document !== 'undefined' && document.hidden) return false;
      if (motionPaused && presented) return false;

      const still = Boolean(motionReduced());
      const nowSec = (typeof nowMs === 'number' ? nowMs : performance.now()) * 0.001;
      const dt = still ? 0.016 : Math.min(0.05, Math.max(0.001, lastPerf ? nowSec - lastPerf : 0.016));
      lastPerf = nowSec;
      if (!still) simTime += dt;

      const cfg = readCfg();
      const rushCfg = RUSH_PRESETS[cfg.rush] || RUSH_PRESETS.normal;
      const rippleCfg = RIPPLE_PRESETS[cfg.ripple] || RIPPLE_PRESETS.normal;

      const n = (noise1D.getVal(simTime * 0.66 + 94.234) - 0.5) * 2;
      const r = (noise1D.getVal(simTime * 0.75 + 21.028) - 0.5) * 2;
      const pointerActive = !still && !motionPaused && pointer.hasMoved && pointer.inside;
      const officialBreathR = breathingRadius(simTime);

      if (pointerActive) {
        const { ndcX, ndcY } = clientToNdc(pointer.x, pointer.y);
        const worldX = ndcX * WORLD_HALF_H * aspect;
        const worldY = ndcY * WORLD_HALF_H;
        cursorPos.x = worldX * 0.175 + n * 0.06;
        cursorPos.y = worldY * 0.175 + r * 0.06;

        if (!wasInside && entry.phase === 0) {
          ringPos.x = cursorPos.x;
          ringPos.y = cursorPos.y;
          ringVel.x = 0;
          ringVel.y = 0;
          entry.active = true;
          entry.config = rushCfg;
        } else {
          const omega = rushCfg.springOmega;
          const zeta = rushCfg.springZeta;
          const k = omega * omega;
          const c = 2 * zeta * omega;
          const h = dt * 0.5;
          for (let s = 0; s < 2; s++) {
            const ax = (cursorPos.x - ringPos.x) * k - ringVel.x * c;
            const ay = (cursorPos.y - ringPos.y) * k - ringVel.y * c;
            ringVel.x += ax * h;
            ringVel.y += ay * h;
            ringPos.x += ringVel.x * h;
            ringPos.y += ringVel.y * h;
          }
        }
      } else {
        ringVel.x *= Math.exp(-dt * 4.0);
        ringVel.y *= Math.exp(-dt * 4.0);
      }
      wasInside = pointerActive;

      advanceEntry(pointerActive, dt);
      const phase = still ? 0 : entry.phase;
      const presence = still ? 0 : smootherstep(phase);
      const ringVelR = ((officialBreathR - lastBreathRadius) / Math.max(dt, 0.001)) * presence;
      lastBreathRadius = officialBreathR;

      for (let i = ripples.length - 1; i >= 0; i--) {
        if (simTime - ripples[i].birth > rippleCfg.life + 0.1) ripples.splice(i, 1);
      }
      rippleUniformBuf.fill(0);
      for (let i = 0; i < ripples.length && i < 6; i++) {
        const rp = ripples[i];
        rippleUniformBuf[i * 4 + 0] = rp.x;
        rippleUniformBuf[i * 4 + 1] = rp.y;
        rippleUniformBuf[i * 4 + 2] = simTime - rp.birth;
        rippleUniformBuf[i * 4 + 3] = rp.strength;
      }

      // GPGPU simulation step
      gl.disable(gl.BLEND);
      gl.bindFramebuffer(gl.FRAMEBUFFER, dstTarget.fbo);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
      gl.viewport(0, 0, TEX_SIZE, pointRows);
      gl.useProgram(simProgram);
      gl.bindVertexArray(simVao);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, srcTarget.posTex);
      gl.uniform1i(simLoc.uPrevPos, 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, srcTarget.visTex);
      gl.uniform1i(simLoc.uPrevVis, 1);

      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, refTex);
      gl.uniform1i(simLoc.uRefs, 2);

      gl.uniform2f(simLoc.uRingPos, ringPos.x, ringPos.y);
      gl.uniform1f(simLoc.uTime, simTime);
      gl.uniform1f(simLoc.uDt, dt);
      gl.uniform1f(simLoc.uRingRadius, officialBreathR);
      gl.uniform1f(simLoc.uRingVelR, ringVelR);
      gl.uniform1f(simLoc.uRingDrag, rushCfg.drag);
      gl.uniform1f(simLoc.uRingWidth, OFFICIAL_CFG.ringWidth);
      gl.uniform1f(simLoc.uRingWidth2, OFFICIAL_CFG.ringWidth2);
      gl.uniform1f(simLoc.uRingDisplacement, OFFICIAL_CFG.ringDisplacement);
      gl.uniform1f(simLoc.uPresence, presence);

      gl.uniform4fv(simLoc.uRipples, rippleUniformBuf);
      gl.uniform1f(simLoc.uRippleAmp, rippleCfg.amp);
      gl.uniform1f(simLoc.uRippleLift, rippleCfg.lift);
      gl.uniform1f(simLoc.uRippleMaxR, rippleCfg.maxR);
      gl.uniform1f(simLoc.uRippleLife, rippleCfg.life);
      gl.uniform1f(simLoc.uRippleWidth, rippleCfg.width);

      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      // Transparent premultiplied screen render pass
      const themeSpec = resolveVortexTheme(Boolean(isDarkTheme()), getAccentTone?.());
      const c1 = hexToRgb(themeSpec.color1);
      const c2 = hexToRgb(themeSpec.color2);
      const c3 = hexToRgb(themeSpec.color3);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

      gl.useProgram(renderProgram);
      gl.bindVertexArray(ptsVao);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, dstTarget.posTex);
      gl.uniform1i(renLoc.uPosTex, 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, dstTarget.visTex);
      gl.uniform1i(renLoc.uVisTex, 1);

      gl.uniform1f(renLoc.uEntryProgress, entry.active ? phase : 1);
      gl.uniform1f(renLoc.uEntryBend, entry.config.bend);
      gl.uniform1f(renLoc.uGatherStrength, entry.active ? entry.config.gather : 0);
      gl.uniform1f(renLoc.uGatherEdge, officialBreathR * 1.25 - 0.035);
      gl.uniform1f(renLoc.uTime, simTime);
      gl.uniform3f(renLoc.uColor1, c1[0], c1[1], c1[2]);
      gl.uniform3f(renLoc.uColor2, c2[0], c2[1], c2[2]);
      gl.uniform3f(renLoc.uColor3, c3[0], c3[1], c3[2]);
      gl.uniform1f(renLoc.uAlpha, 1.0);
      gl.uniform2f(renLoc.uRingPos, ringPos.x, ringPos.y);
      gl.uniform1f(renLoc.uParticleScale, particleScale);
      gl.uniform1f(renLoc.uPixelRatio, pixelRatio);
      gl.uniform1f(renLoc.uAspect, aspect);
      gl.uniform1i(renLoc.uColorScheme, themeSpec.colorScheme);
      gl.uniform1f(renLoc.uPresence, presence);

      gl.drawArrays(gl.POINTS, 0, pointCount);
      gl.bindVertexArray(null);

      const tmp = srcTarget;
      srcTarget = dstTarget;
      dstTarget = tmp;

      if (!presented) {
        presented = true;
        host?.setAttribute('data-ag-lite-ripple-presented', '1');
      }

      if (still || motionPaused) return false;
      return true;
    }

    function wake() {
      if (destroyed || isDestroyed() || glLost || !gl || !currentRoot) return;
      if (motionPaused && presented) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      const rawFps = getTargetFps?.();
      const fps = (rawFps !== undefined && rawFps !== null && rawFps !== '' && typeof rawFps !== 'boolean' && Number(rawFps) === 0)
        ? 0
        : (Number(rawFps) === 120 ? 120 : 60);
      loop.setFps(fps);
      loop.start();
    }

    function sync(homeEl) {
      if (destroyed || isDestroyed() || !isAllowed()) {
        unmount();
        return false;
      }
      if (!homeEl) {
        park();
        return true;
      }
      if (!ensureInitialized()) {
        return false;
      }
      const cfg = readCfg();
      if (activeDensityKey !== cfg.density) {
        rebuildParticles(cfg.density);
      }
      if (currentRoot !== homeEl || !host.isConnected || host.parentElement !== homeEl) {
        currentRoot = homeEl;
        homeEl.insertBefore(host, homeEl.firstChild || null);
        attachRootListeners(homeEl);
        attachWindowListeners();
        updateSize();
        lastPerf = performance.now() * 0.001;
      } else {
        attachRootListeners(homeEl);
      }
      wake();
      return true;
    }

    function park() {
      loop.stop();
      if (resizeTimer !== null) {
        clearTimeout(resizeTimer);
        resizeTimer = null;
      }
      detachRootListeners();
      pointer.inside = false;
      wasInside = false;
      entry.active = false;
      entry.phase = 0;
      entry.rate = 0;
      ripples.length = 0;
      cachedRootRect = null;
      currentRoot = null;
      try { host?.remove(); } catch {}
    }

    function releaseGlResources() {
      if (gl) {
        try { if (refTex) gl.deleteTexture(refTex); } catch {}
        disposeMrtTarget(srcTarget);
        disposeMrtTarget(dstTarget);
        try { if (quadBuf) gl.deleteBuffer(quadBuf); } catch {}
        try { if (uvBuf) gl.deleteBuffer(uvBuf); } catch {}
        try { if (simVao) gl.deleteVertexArray(simVao); } catch {}
        try { if (ptsVao) gl.deleteVertexArray(ptsVao); } catch {}
        try { if (simProgram) gl.deleteProgram(simProgram); } catch {}
        try { if (renderProgram) gl.deleteProgram(renderProgram); } catch {}
      }
      try { canvas?.removeEventListener('webglcontextlost', onContextLost, false); } catch {}
      refTex = null;
      srcTarget = null;
      dstTarget = null;
      quadBuf = null;
      uvBuf = null;
      simVao = null;
      ptsVao = null;
      simProgram = null;
      renderProgram = null;
      gl = null;
      canvas = null;
      host = null;
      ro = null;
    }

    function unmount() {
      if (destroyed) return;
      destroyed = true;
      park();
      detachWindowListeners();
      releaseGlResources();
    }

    function refreshTheme() {
      if (destroyed || isDestroyed() || !currentRoot) return;
      if (motionReduced() || motionPaused) {
        drawFrame(performance.now());
      } else {
        wake();
      }
    }

    function setMotionPaused(paused) {
      const next = Boolean(paused);
      if (motionPaused === next) return;
      motionPaused = next;
      if (motionPaused) {
        clearPointer();
        loop.stop();
      } else {
        lastPerf = performance.now() * 0.001;
        wake();
      }
    }

    function triggerLiftoffBurst(composerRect) {
      if (!currentRoot || !gl || glLost || motionPaused || motionReduced()) return;
      if (readCfg().ripple === 'off') return;
      const rect = refreshRootRect(false);
      let cx = rect ? rect.left + rect.width * 0.5 : cssWidth * 0.5;
      let cy = rect ? rect.top + rect.height * 0.72 : cssHeight * 0.72;
      if (composerRect && composerRect.width > 0) {
        cx = composerRect.left + composerRect.width * 0.5;
        cy = composerRect.top + composerRect.height * 0.5;
      }
      spawnRippleAtClient(cx, cy, 0.95);
    }

    function triggerTideSwell() {
      triggerLiftoffBurst(null);
    }

    return {
      sync,
      park,
      unmount,
      destroy: unmount,
      refreshTheme,
      setMotionPaused,
      triggerLiftoffBurst,
      triggerTideSwell,
      getMount: () => (host || canvas ? { host, canvas, root: currentRoot } : null),
    };
  }

  const api = {
    OFFICIAL_CFG,
    DENSITY_PRESETS,
    RUSH_PRESETS,
    RIPPLE_PRESETS,
    THEME_PRESETS,
    resolveVortexTheme,
    breathingRadius,
    smootherstep,
    samplePoissonPoints,
    createAntigravityVortexController,
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  G.__agPrismLiteAntigravityVortex = api;
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this);
