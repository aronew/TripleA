/** GLSL (WebGL2 / GLSL 3.00 es) for the pixel renderer. World px -> clip via uCam (int top-left) / uRes. */

const BAYER = /* glsl */ `
// 4x4 ordered dither, branch/array-free (arrays are slow on software GL)
float bayer4(vec2 p) {
  int x = int(mod(p.x, 4.0)), y = int(mod(p.y, 4.0));
  int a = x & 1, b = y & 1, c = (x >> 1) & 1, d = (y >> 1) & 1;
  int v = 4 * (2 * (a ^ b) + b) + (2 * (c ^ d) + d);
  return (float(v) + 0.5) / 16.0;
}`;

const WORLD_VS_HEAD = /* glsl */ `
uniform vec2 uCam;
uniform vec2 uRes;
vec4 worldToClip(vec2 w) {
  return vec4((w.x - uCam.x) / uRes.x * 2.0 - 1.0, 1.0 - (w.y - uCam.y) / uRes.y * 2.0, 0.0, 1.0);
}`;

// ------------------------------------------------------------------ sprites
export const SPRITE_VS = /* glsl */ `
${WORLD_VS_HEAD}
in vec4 aRect;  // x, y (top-left world px), w, h
in vec4 aUV;    // albedo texel x, y, w, h
in vec4 aP;     // layer, flipX, alpha, flash
in vec4 aTint;  // r, g, b, rotation
in vec4 aEm;    // emissive texel x, y, w, h (w = 0: none)
in vec4 aQ;     // emissive layer, kind (0 normal, 1 glow-only), -, -
out vec2 vLocal;
flat out vec4 vUV; flat out vec4 vP; flat out vec4 vTint; flat out vec4 vEm; flat out vec4 vQ;
void main() {
  vec2 q = position.xy;
  vec2 lp = q * aRect.zw;
  float r = aTint.w;
  if (r != 0.0) {
    vec2 c = aRect.zw * 0.5;
    vec2 d = lp - c;
    float cs = cos(r), sn = sin(r);
    lp = c + vec2(d.x * cs - d.y * sn, d.x * sn + d.y * cs);
  }
  gl_Position = worldToClip(aRect.xy + lp);
  vLocal = q; vUV = aUV; vP = aP; vTint = aTint; vEm = aEm; vQ = aQ;
}`;

/** MRT: location 0 = albedo, location 1 = emissive. One raster pass for both layers. */
export const SPRITE_FS = /* glsl */ `
precision highp sampler2DArray;
uniform sampler2DArray uAtlas;
uniform int uMode; // 0 = opaque (dithered alpha), 1 = additive (emissive only, alpha scales intensity)
in vec2 vLocal;
flat in vec4 vUV; flat in vec4 vP; flat in vec4 vTint; flat in vec4 vEm; flat in vec4 vQ;
layout(location = 0) out vec4 oAlb;
layout(location = 1) out vec4 oEm;
${BAYER}
void main() {
  vec2 s = clamp(vLocal, 0.0, 0.99999);
  if (vP.y > 0.5) s.x = 0.99999 - s.x;
  vec4 c = texelFetch(uAtlas, ivec3(ivec2(floor(vUV.xy + s * vUV.zw)), int(vP.x + 0.5)), 0);
  if (c.a < 0.5) discard;
  vec3 col = c.rgb * vTint.rgb;
  if (uMode == 1) { oAlb = vec4(0.0); oEm = vec4(col * vP.z, 1.0); return; }
  if (vP.z < 0.999 && vP.z <= bayer4(gl_FragCoord.xy)) discard;
  vec3 em = vec3(0.0);
  if (vEm.z > 0.0) {
    vec4 e = texelFetch(uAtlas, ivec3(ivec2(floor(vEm.xy + s * vEm.zw)), int(vQ.x + 0.5)), 0);
    if (e.a > 0.5) em = e.rgb;
  }
  if (vQ.y > 0.5) { em = col; col = vec3(0.0); } // glow-only sprite
  vec3 W = vec3(1.0, 0.98, 0.94);
  em += col * vQ.z; // self-light floor: actors keep a minimum lit value regardless of ambient (G-009)
  oAlb = vec4(mix(col, W, vP.w), 1.0);
  oEm = vec4(mix(em, W, vP.w), 1.0);
}`;

// ------------------------------------------------------------------ decals (telegraphs, shadows, rings)
/**
 * kind: 0 circle, 1 sector, 2 lane rect, 3 ring, 4 shadow ellipse, 5 soft disc (ground glow)
 * aA = (cx, cy, kind, angle); aB = (r0 / hw / ry, r1 / len / rx, halfAngle, progress); aC = (scheme, time, alpha, flags)
 * scheme: 0 enemy (crimson), 1 player (cyan), 2 hazard (ember), 3 high-contrast enemy, 4 void/slow
 */
export const DECAL_VS = /* glsl */ `
${WORLD_VS_HEAD}
in vec4 aRect;
in vec4 aA;
in vec4 aB;
in vec4 aC;
out vec2 vWorld;
flat out vec4 vA; flat out vec4 vB; flat out vec4 vC;
void main() {
  vec2 w = aRect.xy + position.xy * aRect.zw;
  gl_Position = worldToClip(w);
  vWorld = w; vA = aA; vB = aB; vC = aC;
}`;

export const DECAL_FS = /* glsl */ `
in vec2 vWorld;
flat in vec4 vA; flat in vec4 vB; flat in vec4 vC;
layout(location = 0) out vec4 oAlb;
layout(location = 1) out vec4 oEm;
vec4 outColor;
// emissive alpha is the glow mask: telegraphs/decals write a=0 so they stay crisp pixel shapes (no bloom halo)
void emit(bool shadow) { if (shadow) { oAlb = outColor; oEm = vec4(0.0, 0.0, 0.0, 0.0); } else { oAlb = vec4(0.0); oEm = vec4(outColor.rgb, 0.0); } }
${BAYER}
const float PI = 3.14159265;
void main() {
  vec2 pix = floor(vWorld);
  vec2 p = pix + 0.5 - vA.xy;
  int kind = int(vA.z + 0.5);
  float ang = vA.w;
  float d = length(p);
  float prog = vB.w;
  float time = vC.y;
  float alpha = vC.z;
  if (kind == 4) { // shadow ellipse: ink[0] ~45%, dithered edge
    vec2 e2 = p / vec2(vB.y, vB.x);
    float e = length(e2);
    if (e > 1.0) discard;
    if (e > 0.62 && (e - 0.62) / 0.38 > bayer4(pix)) discard;
    outColor = vec4(0.016, 0.024, 0.043, 0.5 * alpha);
    emit(true); return;
  }
  if (kind == 5) { // soft disc glow, dithered falloff
    float t = d / vB.y;
    if (t > 1.0) discard;
    float f = (1.0 - t);
    if (f * f < bayer4(pix) * 0.9) discard;
    vec3 c5 = vC.x < 0.5 ? vec3(0.9, 0.28, 0.30) : vC.x < 1.5 ? vec3(0.31, 0.82, 0.90) : vec3(0.96, 0.51, 0.16);
    outColor = vec4(c5 * alpha * 0.55, 1.0);
    emit(false); return;
  }
  bool inside = false, edge = false;
  float fillT = 0.0;
  float ca = cos(ang), sa = sin(ang);
  float u = p.x * ca + p.y * sa, v = -p.x * sa + p.y * ca;
  float ew = vC.x > 2.5 && vC.x < 3.5 ? 2.0 : 1.0; // edge width (high contrast = 2px)
  if (kind == 0) {
    inside = d <= vB.y; edge = d > vB.y - ew; fillT = d / vB.y;
  } else if (kind == 1) {
    float da = abs(mod(atan(p.y, p.x) - ang + PI, 2.0 * PI) - PI);
    inside = d <= vB.y && d >= vB.x && da <= vB.z;
    edge = d > vB.y - ew || (vB.x > 0.0 && d < vB.x + ew) || ((vB.z - da) * d < ew && vB.z < PI - 0.01);
    fillT = (d - vB.x) / max(1.0, vB.y - vB.x);
  } else if (kind == 2) {
    inside = u >= 0.0 && u <= vB.y && abs(v) <= vB.x;
    edge = u < ew || u > vB.y - ew || abs(v) > vB.x - ew;
    fillT = u / vB.y;
  } else if (kind == 3) {
    inside = d >= vB.x && d <= vB.y;
    edge = d < vB.x + ew || d > vB.y - ew;
    fillT = (d - vB.x) / max(1.0, vB.y - vB.x);
  }
  if (!inside) discard;
  vec3 edgeC, fillC, hatchC;
  int sch = int(vC.x + 0.5);
  if (sch == 1) { edgeC = vec3(0.31, 0.82, 0.90); fillC = vec3(0.05, 0.23, 0.32); hatchC = vec3(0.07, 0.42, 0.55); }
  else if (sch == 2) { edgeC = vec3(0.96, 0.51, 0.16); fillC = vec3(0.36, 0.11, 0.035); hatchC = vec3(0.58, 0.19, 0.05); }
  else if (sch == 4) { edgeC = vec3(0.60, 0.42, 0.82); fillC = vec3(0.15, 0.08, 0.25); hatchC = vec3(0.25, 0.14, 0.40); }
  else if (sch == 3) { edgeC = vec3(1.0, 0.54, 0.49); fillC = vec3(0.29, 0.05, 0.10); hatchC = vec3(0.72, 0.14, 0.23); }
  else { edgeC = vec3(0.90, 0.28, 0.30); fillC = vec3(0.13, 0.024, 0.05); hatchC = vec3(0.49, 0.08, 0.15); }
  // moving diagonal hatching (shape + motion cue, not colour only)
  float hatch = mod(pix.x + pix.y - floor(time * 24.0), 7.0) < 2.0 ? 1.0 : 0.0;
  bool filled = fillT <= prog;
  vec3 col;
  float pulse = 0.75 + 0.25 * step(0.5, fract(time * (prog > 0.8 ? 8.0 : 3.0)));
  if (edge) col = edgeC * pulse;
  else if (filled) col = mix(fillC * 1.2, hatchC * 1.1, hatch);
  else col = hatch > 0.5 ? hatchC * 0.55 : fillC * 0.35;
  // leading edge of the fill gets a bright pixel band
  if (!edge && abs(fillT - prog) < 0.04 && prog < 0.999) col = edgeC * 0.8;
  if (prog >= 1.0) col = edge ? edgeC * 1.3 : col * 1.25;
  outColor = vec4(col * alpha, 1.0);
  emit(false);
}`;

// ------------------------------------------------------------------ lights
export const LIGHT_VS = /* glsl */ `
${WORLD_VS_HEAD}
in vec4 aRect;
in vec4 aL;   // cx, cy, radius, intensity
in vec4 aCol; // r, g, b, bands
out vec2 vWorld;
flat out vec4 vL; flat out vec4 vCol;
void main() {
  vec2 w = aRect.xy + position.xy * aRect.zw;
  gl_Position = worldToClip(w);
  vWorld = w; vL = aL; vCol = aCol;
}`;

export const LIGHT_FS = /* glsl */ `
in vec2 vWorld;
flat in vec4 vL; flat in vec4 vCol;
out vec4 outColor;
${BAYER}
void main() {
  vec2 pix = floor(vWorld);
  float d = length(pix + 0.5 - vL.xy) / vL.z;
  if (d >= 1.0) discard;
  float f = pow(1.0 - d, 1.5);
  float B = vCol.w;
  float x = f * B;
  float band = floor(x);
  // dithered 1-pixel-ish transition between bands keeps the pixel character without hard rings
  if (fract(x) > 0.7 && (fract(x) - 0.7) / 0.3 > bayer4(pix)) band += 1.0;
  float q = band / B;
  outColor = vec4(vCol.rgb * vL.w * q * 0.5, 1.0);
}`;

// ------------------------------------------------------------------ chunks (ground)
export const CHUNK_VS = /* glsl */ `
${WORLD_VS_HEAD}
uniform vec4 uRect;
out vec2 vUv;
void main() {
  vec2 w = uRect.xy + position.xy * uRect.zw;
  gl_Position = worldToClip(w);
  vUv = position.xy;
}`;
export const CHUNK_FS = /* glsl */ `
uniform sampler2D uTex;
uniform float uBlack; // 0 = albedo chunk, 1 = emissive chunk (additive)
in vec2 vUv;
layout(location = 0) out vec4 oAlb;
layout(location = 1) out vec4 oEm;
void main() {
  vec4 c = texture(uTex, vec2(vUv.x, 1.0 - vUv.y));
  if (c.a < 0.5) discard;
  if (uBlack > 0.5) { oAlb = vec4(0.0); oEm = vec4(c.rgb, 1.0); }
  else { oAlb = vec4(c.rgb, 1.0); oEm = vec4(0.0, 0.0, 0.0, 1.0); }
}`;

// ------------------------------------------------------------------ fullscreen
export const FS_VS = /* glsl */ `
out vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** Single-pass glow: 12 bilinear taps (each a 2x2 average) in two rings around the quarter-res texel. */
export const GLOW_DOWN_FS = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uTexel;
in vec2 vUv;
out vec4 outColor;
void main() {
  vec3 c = vec3(0.0);
  for (int i = 0; i < 6; i++) {
    float ang = float(i) * 1.0472;
    vec2 d = vec2(cos(ang), sin(ang));
    vec4 s0 = texture(tSrc, vUv + d * 2.0 * uTexel), s1 = texture(tSrc, vUv + vec2(d.y, -d.x) * 5.0 * uTexel);
    c += s0.rgb * s0.a * 0.11 + s1.rgb * s1.a * 0.055;
  }
  c = max(c - 0.12, 0.0) * 1.3;
  outColor = vec4(c, 1.0);
}`;

export const BLUR_FS = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uDir;
in vec2 vUv;
out vec4 outColor;
void main() {
  vec3 c = texture(tSrc, vUv).rgb * 0.227;
  c += texture(tSrc, vUv + uDir * 1.38).rgb * 0.316;
  c += texture(tSrc, vUv - uDir * 1.38).rgb * 0.316;
  c += texture(tSrc, vUv + uDir * 3.23).rgb * 0.07;
  c += texture(tSrc, vUv - uDir * 3.23).rgb * 0.07;
  outColor = vec4(c, 1.0);
}`;

export const COMPOSITE_FS = /* glsl */ `
uniform sampler2D tAlb;
uniform sampler2D tEm;
uniform sampler2D tLight;
uniform sampler2D tGlow;
uniform float uGlow;
uniform float uVig;
uniform float uLowHp;
uniform float uSlow;
uniform float uTime;
uniform float uFlash;
uniform vec2 uRes;
uniform float uPad;
uniform float uContrast; // light curve exponent (>1 deepens shadows between light pools)
uniform float uCool;     // cool tint strength in shadow (warm/cool contrast)
uniform float uHaze;     // drifting depth haze strength
uniform float uDirect; // 1 = draw straight into the 640x360 canvas (default cheap path): sample at pad + camera fraction, overlay UI
uniform vec2 uOff;
uniform sampler2D tUi;
in vec2 vUv;
out vec4 outColor;
void main() {
  vec2 uv = vUv;
  if (uDirect > 0.5) { vec2 tp = vec2(vUv.x, 1.0 - vUv.y) * (uRes - 2.0 * uPad) + uOff; uv = vec2(tp.x / uRes.x, 1.0 - tp.y / uRes.y); }
  vec3 a = texture(tAlb, uv).rgb;
  vec3 l = texture(tLight, uv).rgb * 2.0;
  // lighting mood: a power curve on the light keeps pools bright and deepens the gaps between them; shadows lean cool
  float lum = max(l.r, max(l.g, l.b));
  l *= pow(max(lum, 1e-3), uContrast - 1.0);
  vec3 e = texture(tEm, uv).rgb;
  vec3 c = a * l + e;
  float shade = clamp(1.0 - lum, 0.0, 1.0);
  c = mix(c, c * vec3(0.78, 0.9, 1.18), uCool * shade);
  // depth haze: slow two-octave value-ish noise, stronger toward the top of the view (farther away in 3/4 view)
  if (uHaze > 0.0) {
    vec2 hp = (uv * uRes) * 0.035 + vec2(uTime * 0.05, uTime * 0.02);
    float n = sin(hp.x) * sin(hp.y * 1.3 + 1.7) * 0.5 + 0.5;
    n = n * 0.65 + 0.35 * (sin(hp.x * 2.3 + uTime * 0.11) * sin(hp.y * 2.9) * 0.5 + 0.5);
    float ft = 1.0 - (uv.y * uRes.y - uPad) / (uRes.y - 2.0 * uPad); // 0 = top of view
    float depth = 1.0 - 0.6 * clamp(ft, 0.0, 1.0);
    c += vec3(0.05, 0.07, 0.11) * uHaze * n * depth;
  }
  if (uGlow > 0.0) c += texture(tGlow, uv).rgb * uGlow; // skipped entirely on the default (no-bloom) path
  vec2 vv = (uv * uRes - uPad) / (uRes - 2.0 * uPad) - 0.5;
  float r = length(vv * vec2(1.0, 0.78));
  float vig = smoothstep(0.32, 0.78, r);
  c *= 1.0 - uVig * vig;
  if (uSlow > 0.0) {
    float y = dot(c, vec3(0.3, 0.55, 0.15));
    c = mix(c, vec3(y * 0.75, y * 0.98, y * 1.12), uSlow * 0.45);
    c += vec3(0.05, 0.32, 0.4) * uSlow * vig * 0.6;
  }
  if (uLowHp > 0.0) {
    float pulse = 0.6 + 0.4 * sin(uTime * 5.0);
    c = mix(c, vec3(0.45, 0.05, 0.1), uLowHp * vig * pulse * 0.7);
  }
  c += vec3(uFlash);
  if (uDirect > 0.5) { vec4 ui = texture(tUi, vUv); c = mix(c, ui.rgb, ui.a); }
  outColor = vec4(c, 1.0);
}`;

export const FINAL_FS = /* glsl */ `
uniform sampler2D tComp;
uniform sampler2D tUi;
uniform vec2 uOff;   // texel offset into padded target (pad + camera fraction)
uniform vec2 uRes;   // padded size
uniform vec2 uView;  // logical view size
in vec2 vUv;
out vec4 outColor;
void main() {
  vec2 lp = vec2(vUv.x, 1.0 - vUv.y) * uView; // logical px from top-left
  vec2 tp = lp + uOff;
  vec3 c = texture(tComp, vec2(tp.x / uRes.x, 1.0 - tp.y / uRes.y)).rgb;
  vec4 ui = texture(tUi, vUv);
  c = mix(c, ui.rgb, ui.a);
  outColor = vec4(c, 1.0);
}`;

export const STATIC_LIGHT_FS = /* glsl */ `
uniform sampler2D uTex;
in vec2 vUv;
out vec4 outColor;
void main() { outColor = vec4(texture(uTex, vec2(vUv.x, 1.0 - vUv.y)).rgb, 1.0); }`;
