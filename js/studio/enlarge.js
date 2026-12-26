// Free video models return small pictures (about 480 x 832). This enlarges a frame to the size
// TikTok wants with a sharper filter than the browser's own, and draws what lies between two
// neighbouring frames: things moved part of the way when the movement is known, else a blend.

const VERTEX = `
attribute vec2 corner;
varying vec2 uv;
void main() {
  uv = vec2(corner.x * .5 + .5, .5 - corner.y * .5);
  gl_Position = vec4(corner, 0., 1.);
}`;

const FRAGMENT = `
precision highp float;
varying vec2 uv;
uniform sampler2D first;
uniform sampler2D second;
uniform vec2 size;       // of the small picture
uniform vec2 crop;       // share of the small picture that is shown
uniform float blend;
uniform float crisp;
uniform sampler2D motion; // way from the first frame to the second, in shares of the picture
uniform float follow;

// Catmull-Rom filter in nine lookups.
vec3 smooth3(sampler2D picture, vec2 at) {
  vec2 p = at * size;
  vec2 c = floor(p - .5) + .5;
  vec2 f = p - c;
  vec2 w0 = f * (-.5 + f * (1. - .5 * f));
  vec2 w1 = 1. + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (.5 + f * (2. - 1.5 * f));
  vec2 w3 = f * f * (-.5 + .5 * f);
  vec2 w12 = w1 + w2;
  vec2 t0 = (c - 1.) / size, t3 = (c + 2.) / size, t12 = (c + w2 / w12) / size;
  return
    (texture2D(picture, vec2(t0.x, t0.y)).rgb * w0.x + texture2D(picture, vec2(t12.x, t0.y)).rgb * w12.x + texture2D(picture, vec2(t3.x, t0.y)).rgb * w3.x) * w0.y +
    (texture2D(picture, vec2(t0.x, t12.y)).rgb * w0.x + texture2D(picture, vec2(t12.x, t12.y)).rgb * w12.x + texture2D(picture, vec2(t3.x, t12.y)).rgb * w3.x) * w12.y +
    (texture2D(picture, vec2(t0.x, t3.y)).rgb * w0.x + texture2D(picture, vec2(t12.x, t3.y)).rgb * w12.x + texture2D(picture, vec2(t3.x, t3.y)).rgb * w3.x) * w3.y;
}

vec3 sharp(sampler2D picture, vec2 at) {
  vec3 here = smooth3(picture, at);
  vec2 step = 1. / size;
  vec3 n = texture2D(picture, at - vec2(0., step.y)).rgb;
  vec3 s = texture2D(picture, at + vec2(0., step.y)).rgb;
  vec3 w = texture2D(picture, at - vec2(step.x, 0.)).rgb;
  vec3 e = texture2D(picture, at + vec2(step.x, 0.)).rgb;
  vec3 low = min(here, min(min(n, s), min(w, e)));
  vec3 high = max(here, max(max(n, s), max(w, e)));
  // Never leave the local range by much, so edges stay free of bright halos.
  return clamp(here + crisp * (here - (n + s + w + e) * .25), low - .015, high + .015);
}

void main() {
  vec2 at = (uv - .5) * crop + .5;
  vec2 way = follow * texture2D(motion, at).rg;
  vec3 colour = sharp(first, at - blend * way);
  if (blend > 0.) colour = mix(colour, sharp(second, at + (1. - blend) * way), blend);
  gl_FragColor = vec4(colour, 1.);
}`;

/** Share of the source that stays visible when it is cropped to fill the target. */
export function coverCrop(sourceWidth, sourceHeight, width, height) {
  const source = sourceWidth / sourceHeight;
  const target = width / height;
  return source > target ? [target / source, 1] : [1, source / target];
}

/** @returns {{canvas: HTMLCanvasElement, follows: boolean, draw: Function, dispose: Function} | null} null without WebGL */
export function createEnlarger(sourceWidth, sourceHeight, width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const wanted = { preserveDrawingBuffer: true, antialias: false, alpha: false };
  const modern = canvas.getContext('webgl2', wanted); // the older kind cannot hold a movement map
  const gl = modern ?? canvas.getContext('webgl', wanted);
  if (!gl) return null;

  const program = gl.createProgram();
  for (const [type, code] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return null;
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, 'corner');
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);

  const textures = [0, 1, 2].map((unit) => {
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    for (const [key, value] of [
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
    ]) gl.texParameteri(gl.TEXTURE_2D, key, value);
    return texture;
  });

  const at = (name) => gl.getUniformLocation(program, name);
  const [cropX, cropY] = coverCrop(sourceWidth, sourceHeight, width, height);
  const growth = Math.max(width / (sourceWidth * cropX), height / (sourceHeight * cropY));
  gl.uniform1i(at('first'), 0);
  gl.uniform1i(at('second'), 1);
  gl.uniform1i(at('motion'), 2);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  gl.uniform2f(at('size'), sourceWidth, sourceHeight);
  gl.uniform2f(at('crop'), cropX, cropY);
  gl.uniform1f(at('crisp'), growth > 1.05 ? Math.min(0.9, 0.35 + 0.25 * growth) : 0);
  const blend = at('blend');
  const follow = at('follow');
  gl.viewport(0, 0, width, height);

  const upload = (unit, picture) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, textures[unit]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
  };

  return {
    canvas,
    follows: Boolean(modern),
    /** `way` is one entry of what findMotion() returns, `map` the size it was made at. */
    draw({ a, b, mix }, way, map) {
      upload(0, a);
      if (mix > 0) upload(1, b);
      if (mix > 0 && way) {
        gl.activeTexture(gl.TEXTURE2);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, map.width, map.height, 0, gl.RG, gl.FLOAT, way);
      }
      gl.uniform1f(blend, mix);
      gl.uniform1f(follow, mix > 0 && way ? 1 : 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    dispose() {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
