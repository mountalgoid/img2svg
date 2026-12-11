/*
 * Ink art tracer.
 *
 * Strokes only: no filled color shapes and no solid ink blocks. Shading comes
 * from cross hatching. The hatch lines are streamlines of a direction field
 * taken from the smoothed tone map, so each line follows the form and wraps
 * around it. Two crossing families and tighter spacing in the dark give the
 * full tone scale, from a few lines in the light to a dense weave in the
 * deepest shadow.
 *
 * Works in the browser and in Node. It sets globalThis.InkArt. A plain
 * <script src="ink.js"> is enough.
 */
(function (root) {
  'use strict';

  function clamp(value, low, high) {
    return value < low ? low : value > high ? high : value;
  }

  // Luminance 0..1 for each pixel.
  function grayMap(img) {
    const { width, height, data } = img;
    const out = new Float32Array(width * height);
    for (let i = 0, p = 0; p < out.length; i += 4, p++) {
      out[p] = (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255;
    }
    return out;
  }

  // Box blur with a sliding window. Larger radius: more form, less texture.
  function boxBlur(src, width, height, radius) {
    if (radius < 1) return src;
    const size = radius * 2 + 1;
    const tmp = new Float32Array(src.length);
    const out = new Float32Array(src.length);
    for (let y = 0; y < height; y++) {
      const row = y * width;
      let sum = 0;
      for (let x = -radius; x <= radius; x++) sum += src[row + clamp(x, 0, width - 1)];
      for (let x = 0; x < width; x++) {
        tmp[row + x] = sum / size;
        sum += src[row + clamp(x + radius + 1, 0, width - 1)] -
          src[row + clamp(x - radius, 0, width - 1)];
      }
    }
    for (let x = 0; x < width; x++) {
      let sum = 0;
      for (let y = -radius; y <= radius; y++) sum += tmp[clamp(y, 0, height - 1) * width + x];
      for (let y = 0; y < height; y++) {
        out[y * width + x] = sum / size;
        sum += tmp[clamp(y + radius + 1, 0, height - 1) * width + x] -
          tmp[clamp(y - radius, 0, height - 1) * width + x];
      }
    }
    return out;
  }

  // Douglas-Peucker. Keeps the shape, drops the noise.
  function simplify(points, tolerance) {
    if (points.length < 3) return points;
    const keep = new Uint8Array(points.length);
    keep[0] = 1;
    keep[points.length - 1] = 1;
    const stack = [[0, points.length - 1]];
    const limit = tolerance * tolerance;
    while (stack.length) {
      const [a, b] = stack.pop();
      const ax = points[a][0], ay = points[a][1];
      const bx = points[b][0], by = points[b][1];
      const dx = bx - ax, dy = by - ay;
      const length2 = dx * dx + dy * dy || 1e-9;
      let farthest = -1;
      let index = -1;
      for (let i = a + 1; i < b; i++) {
        const px = points[i][0] - ax;
        const py = points[i][1] - ay;
        const t = clamp((px * dx + py * dy) / length2, 0, 1);
        const ex = px - t * dx;
        const ey = py - t * dy;
        const dist = ex * ex + ey * ey;
        if (dist > farthest) { farthest = dist; index = i; }
      }
      if (farthest > limit) {
        keep[index] = 1;
        stack.push([a, index], [index, b]);
      }
    }
    const out = [];
    for (let i = 0; i < points.length; i++) if (keep[i]) out.push(points[i]);
    return out;
  }

  // Smooth stroke: quadratic curves through the points, so the line runs
  // along the form instead of jumping from point to point.
  function toCurve(points, close) {
    if (points.length < 2) return '';
    const r = (v) => Math.round(v * 10) / 10;
    let d = 'M' + r(points[0][0]) + ' ' + r(points[0][1]);
    if (points.length === 2) {
      d += 'L' + r(points[1][0]) + ' ' + r(points[1][1]);
    } else {
      for (let i = 1; i < points.length - 1; i++) {
        const mx = (points[i][0] + points[i + 1][0]) / 2;
        const my = (points[i][1] + points[i + 1][1]) / 2;
        d += 'Q' + r(points[i][0]) + ' ' + r(points[i][1]) + ' ' + r(mx) + ' ' + r(my);
      }
      const last = points[points.length - 1];
      d += 'L' + r(last[0]) + ' ' + r(last[1]);
    }
    return close ? d + 'Z' : d;
  }

  // Light pull of each point toward its neighbours. Removes the small kinks of
  // the step by step walk, so a cut reads as one smooth sweep.
  function smoothPath(points, passes) {
    if (points.length < 3) return points;
    let src = points;
    for (let pass = 0; pass < passes; pass++) {
      const out = [src[0]];
      for (let i = 1; i < src.length - 1; i++) {
        out.push([
          src[i][0] * 0.6 + (src[i - 1][0] + src[i + 1][0]) * 0.2,
          src[i][1] * 0.6 + (src[i - 1][1] + src[i + 1][1]) * 0.2,
        ]);
      }
      out.push(src[src.length - 1]);
      src = out;
    }
    return src;
  }

  function pathLength(points) {
    let length = 0;
    for (let i = 1; i < points.length; i++) {
      length += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
    }
    return length;
  }

  // Direction field for the hatch. The lines run along the iso-tone lines, so
  // they curve around the form the way an engraver cuts them. The field is
  // smoothed hard, so only the big form steers the lines and small texture
  // does not become a ring of its own. A flat area has no gradient, so it
  // keeps the base angle and stays a clean straight screen.
  function directionField(tone, width, height, radius, baseAngle) {
    const n = tone.length;
    const smooth = boxBlur(tone, width, height, radius);
    let gx = new Float32Array(n);
    let gy = new Float32Array(n);
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const i = y * width + x;
        gx[i] = (smooth[i + 1] - smooth[i - 1]) * 0.5;
        gy[i] = (smooth[i + width] - smooth[i - width]) * 0.5;
      }
    }
    gx = boxBlur(gx, width, height, radius);
    gy = boxBlur(gy, width, height, radius);

    const fx = new Float32Array(n);
    const fy = new Float32Array(n);
    const bx = Math.cos(baseAngle);
    const by = Math.sin(baseAngle);
    // A light pull toward the base angle keeps the lines from closing into a
    // tight ring around every small light or dark spot.
    const pull = 0.15;
    for (let i = 0; i < n; i++) {
      const mag = Math.hypot(gx[i], gy[i]);
      let ux = mag > 2e-4 ? -gy[i] / mag : bx;
      let uy = mag > 2e-4 ? gx[i] / mag : by;
      if (ux * bx + uy * by < 0) { ux = -ux; uy = -uy; }
      const vx = ux * (1 - pull) + bx * pull;
      const vy = uy * (1 - pull) + by * pull;
      const len = Math.hypot(vx, vy) || 1;
      fx[i] = vx / len;
      fy[i] = vy / len;
    }
    return { fx, fy };
  }

  // One family of hatch lines. Lines are traced through a direction field (or
  // at a fixed angle), so they bend with the form. The gap to the next line
  // comes from the tone under the line: dark parts get close lines, light parts
  // get wide gaps. The line weight stays even, so the screen never turns into
  // a filled shape.
  function hatchLayer(tone, field, width, height, options) {
    const angle = options.angle;
    const fixedCos = angle == null ? 0 : Math.cos(angle);
    const fixedSin = angle == null ? 0 : Math.sin(angle);
    const level = options.level;
    const gap = Math.max(2, options.spacing);
    const step = Math.max(1.1, Math.min(2.2, gap * 0.5));
    const reach = Math.max(1, gap * 0.42);
    const visited = new Uint8Array(width * height);
    const paths = [];
    const maxSteps = Math.ceil((width + height) * 1.5);
    const minLength = gap * 2.2;

    const toneAt = (x, y) => {
      const x0 = clamp(Math.floor(x), 0, width - 1);
      const y0 = clamp(Math.floor(y), 0, height - 1);
      const x1 = Math.min(width - 1, x0 + 1);
      const y1 = Math.min(height - 1, y0 + 1);
      const ax = x - x0;
      const ay = y - y0;
      const top = tone[y0 * width + x0] * (1 - ax) + tone[y0 * width + x1] * ax;
      const bottom = tone[y1 * width + x0] * (1 - ax) + tone[y1 * width + x1] * ax;
      return top * (1 - ay) + bottom * ay;
    };

    const stamp = (points, reach) => {
      const cells = Math.ceil(reach);
      const reach2 = reach * reach;
      for (const [px, py] of points) {
        const cx = Math.floor(px);
        const cy = Math.floor(py);
        for (let dy = -cells; dy <= cells; dy++) {
          const y = cy + dy;
          if (y < 0 || y >= height) continue;
          for (let dx = -cells; dx <= cells; dx++) {
            if (dx * dx + dy * dy > reach2) continue;
            const x = cx + dx;
            if (x < 0 || x >= width) continue;
            visited[y * width + x] = 1;
          }
        }
      }
    };

    const trace = (sx, sy, sign) => {
      const points = [[sx, sy]];
      let x = sx;
      let y = sy;
      // Momentum: the line keeps its own direction and only bends a little
      // toward the field. The turning limit stops a line from closing into a
      // ring around a small light or dark spot.
      let tx = 0;
      let ty = 0;
      let startX = 0;
      let startY = 0;
      for (let i = 0; i < maxSteps; i++) {
        const px = Math.floor(x);
        const py = Math.floor(y);
        const index = py * width + px;
        let ux = (angle == null ? field.fx[index] : fixedCos) * sign;
        let uy = (angle == null ? field.fy[index] : fixedSin) * sign;
        if (tx === 0) {
          tx = ux;
          ty = uy;
          startX = ux;
          startY = uy;
        } else {
          if (ux * tx + uy * ty < 0) { ux = -ux; uy = -uy; }
          let mx = tx * 0.8 + ux * 0.2;
          let my = ty * 0.8 + uy * 0.2;
          const len = Math.hypot(mx, my) || 1;
          mx /= len;
          my /= len;
          if (mx * startX + my * startY < 0.9) break;
          tx = mx;
          ty = my;
        }
        const nx = x + tx * step;
        const ny = y + ty * step;
        if (nx < 0.5 || ny < 0.5 || nx > width - 1.5 || ny > height - 1.5) break;
        if (toneAt(nx, ny) > 1 - level) break;
        const nx0 = Math.floor(nx);
        const ny0 = Math.floor(ny);
        if (visited[ny0 * width + nx0]) break;
        points.push([nx, ny]);
        x = nx;
        y = ny;
      }
      return points;
    };

    // Seeds sit on a fine grid. The stamp of each line decides where the next
    // line can start, so the gap follows the tone on its own.
    const rowGap = Math.max(2, gap * 0.85);
    for (let y = 1; y < height - 1; y += rowGap) {
      const shift = (Math.floor(y / rowGap) % 2) * rowGap * 0.5;
      for (let x = 1 + shift; x < width - 1; x += rowGap) {
        const px = Math.floor(clamp(x, 0, width - 1));
        const py = Math.floor(clamp(y, 0, height - 1));
        const index = py * width + px;
        if (visited[index]) continue;
        if (1 - tone[index] < level) continue;
        const forward = trace(x, y, 1);
        const backward = trace(x, y, -1);
        backward.reverse();
        const points = backward.concat(forward.slice(1));
        if (points.length < 3 || pathLength(points) < minLength) continue;
        stamp(points, reach);
        const smooth = simplify(smoothPath(points, 2), Math.max(0.3, step * 0.45));
        if (smooth.length < 2) continue;
        paths.push(smooth);
      }
    }
    return paths;
  }

  function escapeAttr(value) {
    return String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  }

  function stripSvg(svg) {
    const match = /<svg\b[^>]*>([\s\S]*)<\/svg>/i.exec(svg || '');
    return match ? match[1] : '';
  }

  /**
   * Render an image as ink art.
   * @param {{width:number,height:number,data:Uint8ClampedArray|Uint8Array}} img
   * @param {object} [options]
   * @param {boolean} [options.transparent] no paper rectangle
   * @param {string} [options.paper] paper color
   * @param {string} [options.stroke] ink color
   * @param {number} [options.spacing] distance between hatch lines in px
   * @param {string|object} [options.colorBlocks] SVG string or {svg} to print under the ink
   * @returns {{svg:string, strokes:number, spacing:number}}
   */
  function renderInk(img, options) {
    options = options || {};
    const width = img.width;
    const height = img.height;
    const scale = Math.min(width, height);
    const spacing = clamp(
      Math.round(options.spacing || scale / 80),
      3,
      18,
    );
    const step = Math.max(1.4, spacing * 0.6);
    const baseWidth = Math.max(0.75, scale / 900);
    const ink = options.stroke || '#141922';
    const paper = options.paper || '#ffffff';

    // The crisp map keeps the real edges. The tone map is smoothed hard, so
    // the hatch follows the body of the form and not the texture of the paper.
    const sharp = boxBlur(grayMap(img), width, height, 1);
    const toneRadius = Math.max(3, Math.round(scale * 0.02));
    const tone = boxBlur(sharp, width, height, toneRadius);
    // Base angle for flat parts: square to the straight family, so even a flat
    // wall gets a real cross hatch and not two lines that nearly overlap.
    const crossAngle = -0.42;
    const field = directionField(
      tone, width, height, Math.max(12, Math.round(scale * 0.09)), crossAngle + Math.PI / 2,
    );

    const groups = [];
    let strokes = 0;

    // Two crossing families, level by level. Each step adds more lines in the
    // darker part only, so the tone scale runs from one direction to a dense
    // cross hatch without a single filled shape.
    // Three crossing directions. Each direction is drawn once, and the gap
    // between its lines follows the tone, so a dark part gets a tight weave and
    // a light part gets a few lines with air between them.
    const layers = [
      { level: 0.02, gap: 1.0, width: 0.55 },
      { angle: crossAngle, level: 0.02, gap: 1.0, width: 0.55 },
      { level: 0.38, gap: 0.5, width: 0.65 },
      { angle: crossAngle, level: 0.6, gap: 0.5, width: 0.75 },
      { level: 0.8, gap: 0.3, width: 1.1 },
      { angle: crossAngle, level: 0.9, gap: 0.28, width: 1.45 },
    ];

    for (const layer of layers) {
      const paths = hatchLayer(tone, field, width, height, {
        level: layer.level,
        spacing: Math.max(2, spacing * layer.gap),
        angle: layer.angle,
      });
      if (!paths.length) continue;
      const d = paths.map((points) => toCurve(points)).join('');
      groups.push(
        `<g stroke-width="${Math.round(baseWidth * layer.width * 100) / 100}"><path d="${d}"/></g>`,
      );
      strokes += paths.length;
    }

    // No outline on top: the hatch itself marks the edge of the object. A
    // contour of the crisp map would draw a ring around every small patch of
    // light in a photo, which reads as a stain and not as engraving.

    const blocks = typeof options.colorBlocks === 'string'
      ? options.colorBlocks
      : options.colorBlocks && options.colorBlocks.svg
        ? options.colorBlocks.svg
        : '';
    const inner = stripSvg(blocks);

    const parts = [
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    ];
    if (!options.transparent) {
      parts.push(`<rect width="${width}" height="${height}" fill="${escapeAttr(paper)}"/>`);
    }
    if (inner) parts.push(`<g>${inner}</g>`);
    parts.push(
      `<g fill="none" stroke="${escapeAttr(ink)}" stroke-linecap="round" stroke-linejoin="round">${groups.join('')}</g>`,
      '</svg>',
    );

    return { svg: parts.join(''), strokes, spacing };
  }

  root.InkArt = { renderInk };
})(typeof globalThis !== 'undefined' ? globalThis : this);
