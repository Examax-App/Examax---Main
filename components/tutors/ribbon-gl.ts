import { RIBBON } from "@/components/tutors/ribbon-shape";

/*
 * The ribbon in WebGL2: one rectangle, everything in the fragment shader. For
 * each pixel it finds where the sheet's cross-section passes through it: up to
 * two places, the near side and the far one. No library, no texture.
 */
const VERTEX = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 size; uniform float sway, lean, threads; out vec4 ink;
const float PI = 3.14159265, SHEET = ${RIBBON.sheet.toFixed(1)}, BEND = ${RIBBON.bend.toFixed(2)}, TALL = ${RIBBON.height.toFixed(1)};
float angleAt(float y){ return .35 + 2.55 * smoothstep(.02, 1., y) + .16 * sin(sway + y * 2.6); }
float spineAt(float y){ return 560. - 330. * sin(PI * pow(max(y, 0.), .9)) + 150. * y + 14. * sin(sway + y * 4.2 + 1.) + lean * sin(PI * clamp(y, 0., 1.)); }
float standsAt(float y, float u){ float a = angleAt(y); return spineAt(y) + SHEET * (u * cos(a) + BEND * u * u * sin(a)); }
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
/* Our blues, from the light side of the satin to the dark one. */
vec3 ramp(float t){
  vec3 a = vec3(.86, .93, 1.), b = vec3(.576, .773, .992), c = vec3(.145, .388, .922), d = vec3(.07, .26, .70);
  return t < .35 ? mix(a, b, t / .35) : t < .72 ? mix(b, c, (t - .35) / .37) : mix(c, d, (t - .72) / .28);
}
/* One side of the sheet laid over what is behind it; px is a device pixel in the drawing's own units. */
vec4 lay(vec4 under, float u, float y, float a, float back, float px){
  float across = SHEET * (cos(a) + 2. * BEND * u * sin(a));
  float cover = clamp((.5 - abs(u)) * max(abs(across), 30.) / px + .5, 0., 1.);
  if (cover <= 0.) return under;
  float slope = (standsAt(y + .002, u) - standsAt(y - .002, u)) / (.004 * TALL);
  /* 0 where the sheet is seen edge-on, 1 and more where it faces us: the light lies between. */
  float face = clamp(abs(across) / SHEET, 0., 1.6);
  float sheen = exp(-pow((face - .62) / .24, 2.));
  float shade = 1. - smoothstep(0., 1.25, face);
  float t = .16 + .62 * shade + .18 * (u + .5) + .10 * sin(y * 5. + sway + u * 4.) + back * .10;
  /* On the dark side the sheen is our light blue: white over dark blue would turn violet. */
  t = clamp(t, 0., 1.);
  vec3 light = mix(vec3(.94, .97, 1.), vec3(.54, .79, 1.), smoothstep(.2, .55, t));
  vec3 colour = mix(ramp(t), light, sheen * .55);
  /* Threads, per of them to a device pixel. They are gone before they stand two pixels apart, so they never shimmer. */
  float per = threads * sqrt(1. + slope * slope) / max(abs(across), 1e-3) * px;
  float near = abs(fract((u + .5) * threads) - .5) / per;
  float thread = (1. - smoothstep(.25, .95, near)) * (1. - smoothstep(.22, .5, per));
  colour = mix(colour, vec3(1.), thread * .55);
  /* The far side shows through, and the outer hem melts into the paper. */
  float alpha = mix(.93, .80, back) * mix(.55, 1., smoothstep(0., .30, .5 - abs(u))) * cover;
  return vec4(colour * alpha, alpha) + under * (1. - alpha);
}
void main(){
  float px = ${RIBBON.width.toFixed(1)} / size.x;
  vec2 at = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y) * px;
  float y = at.y / TALL, a = angleAt(y), s = sin(a), c = cos(a), off = (at.x - spineAt(y)) / SHEET;
  float A = BEND * s, disc = c * c + 4. * A * off;
  vec4 colour = vec4(0.);
  if (disc >= 0.) {
    float q = sqrt(disc);
    float one = (-c + q) / (2. * A), two = (-c - q) / (2. * A);
    float depthOne = one * s - BEND * one * one * c, depthTwo = two * s - BEND * two * two * c;
    if (depthOne > depthTwo) { colour = lay(colour, two, y, a, 1., px); colour = lay(colour, one, y, a, 0., px); }
    else { colour = lay(colour, one, y, a, 1., px); colour = lay(colour, two, y, a, 0., px); }
    colour *= clamp(disc * SHEET / px * .35, 0., 1.);
  }
  /* A grain of noise, so the long gradients never band. */
  colour.rgb += (hash(gl_FragCoord.xy) - .5) * .035 * colour.a;
  ink = colour;
}`;

/** `sharpness`: device pixels to a CSS pixel, at most as many as the screen has. */
export type Ribbon = { draw: (sway: number, lean: number, sharpness: number) => void; stop: () => void };

/** Null when the browser can't, or would draw it without a graphics chip (only making it ready would hold the page there): the still picture stays. */
export function createRibbon(canvas: HTMLCanvasElement): Ribbon | null {
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: false, failIfMajorPerformanceCaveat: true, powerPreference: "low-power" });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.bindAttribLocation(program, 0, "p");
  gl.vertexAttribPointer(gl.getAttribLocation(program, "p"), 2, gl.FLOAT, false, 0, 0);
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const [size, swayAt, leanAt, threadsAt] = [uniform("size"), uniform("sway"), uniform("lean"), uniform("threads")];
  return {
    draw: (sway, lean, sharpness) => {
      const ratio = Math.min(window.devicePixelRatio || 1, sharpness);
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (!width) return;
      if (canvas.width !== Math.round(width * ratio)) {
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
        gl.viewport(0, 0, canvas.width, canvas.height);
      }
      gl.uniform2f(size, canvas.width, canvas.height);
      gl.uniform1f(swayAt, sway);
      gl.uniform1f(leanAt, lean);
      gl.uniform1f(threadsAt, width < 400 ? RIBBON.fewThreads : RIBBON.threads);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    stop: () => gl.getExtension("WEBGL_lose_context")?.loseContext(),
  };
}
