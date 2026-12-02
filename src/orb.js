// The orb: a ferrofluid body. Black, glossy, and it raises spikes along invisible field lines.
// Everything that moves is done in the vertex shader from a handful of uniforms, so the headset
// only ever uploads a few numbers per frame.
import * as THREE from '../vendor/three.module.js';

export const RADIUS = 0.085;            // metres: a grapefruit
const SPIKES = 220;                     // spike sites on the sphere
const DETAIL = 40;                      // icosphere subdivisions

// Evenly spread spike sites (Fibonacci sphere).
function spikeSites(count) {
  const sites = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const y = 1 - (2 * (i + 0.5)) / count;
    const r = Math.sqrt(1 - y * y);
    sites.push(new THREE.Vector3(Math.cos(golden * i) * r, y, Math.sin(golden * i) * r));
  }
  return sites;
}

// For every vertex: how far up a spike it sits (0 valley, 1 tip) and which way that spike points.
function bakeSpikes(geometry) {
  const sites = spikeSites(SPIKES);
  const pos = geometry.attributes.position;
  const height = new Float32Array(pos.count);
  const axis = new Float32Array(pos.count * 3);
  const seed = new Float32Array(pos.count);
  const v = new THREE.Vector3();
  const sharp = 1 / (1 - Math.cos(0.135));                 // cone half-angle of one spike
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    let best = -2, bestSite = 0;
    for (let s = 0; s < sites.length; s++) {
      const d = v.dot(sites[s]);
      if (d > best) { best = d; bestSite = s; }
    }
    const t = Math.max(0, 1 - (1 - best) * sharp);          // 1 at the site, 0 at the cone's edge
    height[i] = t * t * (3 - 2 * t) * t;                    // a point with a soft foot
    axis.set([sites[bestSite].x, sites[bestSite].y, sites[bestSite].z], i * 3);
    seed[i] = (bestSite * 0.6180339887) % 1;
  }
  geometry.setAttribute('aSpike', new THREE.BufferAttribute(height, 1));
  geometry.setAttribute('aAxis', new THREE.BufferAttribute(axis, 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
}

const vertexShader = /* glsl */`
  attribute float aSpike;
  attribute vec3 aAxis;
  attribute float aSeed;
  uniform float uTime;
  uniform float uBreath;        // slow swell of the whole body
  uniform float uIdle;          // how much the spikes wander by themselves
  uniform float uCalm;          // 1 = surface smooths out (listening)
  uniform float uVoice;         // 0..1 loudness while speaking
  uniform float uRing;          // 0..1 a band of spikes circling (thinking)
  uniform float uFlinch;        // 0..1 just got poked
  uniform vec3 uMagnet[2];      // hands, in the orb's local space
  uniform float uPull[2];       // strength of each hand's field
  uniform vec3 uTendril;        // local direction and length of a pinched thread
  // Free geometry: the body is not bound to a sphere. These reshape it continuously.
  uniform vec3 uScale;          // stretch along each axis (puddle, pillar)
  uniform float uSquare;        // 0 round .. 1 a soft cube
  uniform float uWaist;         // 0 none .. 1 pinched in the middle (two lobes)
  uniform float uTaper;         // -1 heavy at the top .. 1 heavy at the bottom (a drop)
  uniform vec3 uLobe[3];        // directions of three wandering bulges
  uniform float uLobeAmt;       // how far the bulges push out (amoeba)
  varying vec3 vView;
  varying float vTip;

  float field(vec3 axis) {
    float f = 0.0;
    for (int i = 0; i < 2; i++) {
      vec3 toHand = uMagnet[i];
      float d = length(toHand);
      float facing = max(0.0, dot(axis, toHand / max(d, 1e-4)));
      f += uPull[i] * pow(facing, 3.0) / (1.0 + 26.0 * d * d);
    }
    return f;
  }

  void main() {
    vec3 n = normalize(position);
    float wander = 0.5 + 0.5 * sin(uTime * (0.7 + aSeed * 1.3) + aSeed * 40.0);
    float ring = uRing * smoothstep(0.82, 1.0, cos(atan(aAxis.z, aAxis.x) - uTime * 2.4)) * (1.0 - abs(aAxis.y));
    float voice = uVoice * (0.35 + 0.65 * abs(sin(aSeed * 31.0 + uTime * 9.0)));
    float strength = uIdle * 0.22 * wander + field(aAxis) + ring * 0.55 + voice * 0.5;
    strength *= (1.0 - 0.85 * uCalm) * (1.0 - uFlinch);
    strength = min(strength, 1.25);

    float body = 1.0 + uBreath * 0.03 * sin(uTime * 0.9) - uFlinch * 0.12;
    // The fluid is conserved: what rises into spikes is drawn out of the valleys between them.
    float lift = aSpike * strength * 0.95 - (1.0 - aSpike) * strength * 0.10;
    float pw = mix(2.0, 7.0, uSquare);
    float shape = pow(pow(abs(n.x), pw) + pow(abs(n.y), pw) + pow(abs(n.z), pw), -1.0 / pw);
    for (int i = 0; i < 3; i++) { float b = max(dot(n, uLobe[i]), 0.0); shape += uLobeAmt * b * b * b; }
    shape *= 1.0 - uWaist * 0.62 * exp(-n.y * n.y * 16.0);
    vec3 form = n * shape;
    form.xz *= 1.0 - uTaper * 0.5 * n.y;
    form *= uScale;
    vec3 p = (form * body + n * lift) * ${RADIUS.toFixed(4)};

    // A pinched thread: the side facing the pull stretches out toward it.
    float tl = length(uTendril);
    if (tl > 1e-4) {
      float toward = max(0.0, dot(n, uTendril / tl));
      p += uTendril * pow(toward, 9.0);
    }
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vView = mv.xyz;
    vTip = aSpike * strength;
    gl_Position = projectionMatrix * mv;
  }
`;

// Build 7: the glossy highlights take on the colour of the room's lit lights (read from Aevren), subtly. One shared
// uniform for everything made of the fluid; a shader opts in with TINTED as its defines and uTint: TINT in its
// uniforms. A shader that includes GOO_SHADE without opting in keeps plain white highlights.
export const TINT = { value: new THREE.Color(1, 1, 1) };
export const TINTED = { GOO_TINT: 1 };

// The look of the fluid, shared by everything made of it: the orb, its pools and drips, and the buttons.
export const GOO_SHADE = /* glsl */`
  #ifdef GOO_TINT
  uniform vec3 uTint;
  #endif
  // n: the surface normal in view space. Broad smooth things (the wrist's gel) pass their own; see gooShade below.
  vec3 gooShadeN(vec3 viewPos, vec3 n, vec3 rim, float glow, float tip) {
    vec3 v = normalize(-viewPos);
    if (dot(n, v) < 0.0) n = -n;
    float fres = pow(1.0 - max(dot(n, v), 0.0), 3.0);
    // Three fixed lights in view space stand in for a room: a key, a soft fill, a strip from above.
    vec3 r = reflect(-v, n);
    float key = pow(max(dot(r, normalize(vec3(0.45, 0.75, 0.5))), 0.0), 90.0);
    float fill = pow(max(dot(r, normalize(vec3(-0.7, 0.2, 0.6))), 0.0), 24.0) * 0.22;
    float strip = smoothstep(0.86, 0.97, r.y) * 0.35;
    vec3 col = vec3(0.012, 0.013, 0.016);                       // the fluid itself is almost black
    #ifdef GOO_TINT
    col += uTint * (key * 1.4 + fill + strip);
    #else
    col += vec3(1.0) * (key * 1.4 + fill + strip);
    #endif
    col += rim * (fres * (0.55 + glow) + tip * 0.10);
    return col;
  }
  vec3 gooShade(vec3 viewPos, vec3 rim, float glow, float tip) {
    // Flat facet normals from screen derivatives: crisp on the spikes, cheap, no normal attribute to keep in step.
    return gooShadeN(viewPos, normalize(cross(dFdx(viewPos), dFdy(viewPos))), rim, glow, tip);
  }
`;

const fragmentShader = /* glsl */`
  uniform vec3 uRim;            // mood colour
  uniform float uGlow;
  varying vec3 vView;
  varying float vTip;
  ${GOO_SHADE}
  void main() { gl_FragColor = vec4(gooShade(vView, uRim, uGlow, vTip), 1.0); }
`;

export const MOODS = {
  calm: new THREE.Color(0x4dffc3),
  focused: new THREE.Color(0x6aa8ff),
  playful: new THREE.Color(0xff7ad9),
  alert: new THREE.Color(0xffb347),
};

export function createOrb() {
  const geometry = new THREE.IcosahedronGeometry(1, DETAIL);
  bakeSpikes(geometry);
  const uniforms = {
    uTime: { value: 0 }, uBreath: { value: 1 }, uIdle: { value: 1 }, uCalm: { value: 0 },
    uVoice: { value: 0 }, uRing: { value: 0 }, uFlinch: { value: 0 },
    uMagnet: { value: [new THREE.Vector3(9, 9, 9), new THREE.Vector3(9, 9, 9)] },
    uPull: { value: [0, 0] },
    uTendril: { value: new THREE.Vector3() },
    uScale: { value: new THREE.Vector3(1, 1, 1) }, uSquare: { value: 0 }, uWaist: { value: 0 }, uTaper: { value: 0 },
    uLobe: { value: [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)] }, uLobeAmt: { value: 0 },
    uRim: { value: MOODS.calm.clone() }, uGlow: { value: 0 }, uTint: TINT,
  };
  const material = new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, defines: TINTED });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;                                   // the shader moves vertices past the baked bounds
  return { mesh, uniforms };
}

// Shapes it can take. Each is only a set of numbers; it blends between them, and between any mixture of them.
// spikes scales how much the surface bristles in that shape.
export const FORMS = {
  orb:      { scale: [1, 1, 1],          square: 0,   waist: 0,   taper: 0,    lobes: 0,    spikes: 1 },
  puddle:   { scale: [1.75, 0.34, 1.75], square: 0,   waist: 0,   taper: 0,    lobes: 0.10, spikes: 0.5 },
  pillar:   { scale: [0.62, 1.95, 0.62], square: 0.2, waist: 0,   taper: 0,    lobes: 0,    spikes: 0.8 },
  cube:     { scale: [0.95, 0.95, 0.95], square: 1,   waist: 0,   taper: 0,    lobes: 0,    spikes: 0.35 },
  drop:     { scale: [0.9, 1.45, 0.9],   square: 0,   waist: 0,   taper: 0.85, lobes: 0,    spikes: 0.6 },
  twin:     { scale: [0.85, 1.7, 0.85],  square: 0,   waist: 1,   taper: 0,    lobes: 0,    spikes: 0.9 },
  amoeba:   { scale: [1.05, 0.95, 1.05], square: 0,   waist: 0,   taper: 0,    lobes: 0.75, spikes: 0.7 },
  shard:    { scale: [0.5, 1.6, 1.15],   square: 0.75, waist: 0,  taper: -0.6, lobes: 0,    spikes: 0.25 },
};
