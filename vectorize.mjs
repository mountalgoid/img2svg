import { PNG } from 'pngjs';
import jpeg from 'jpeg-js';
import ImageTracer from 'imagetracerjs';
import vtracer from '@visioncortex/vtracer';
import './ink.js';

const { renderInk } = globalThis.InkArt;

/*
 * Three engines:
 *  - vtracer (default): smooth spline curves, high color precision, layered shapes.
 *  - imagetracer: lighter, faster, polygon shapes. Falls back when vtracer fails.
 *  - ink: strokes only. Lines and cross hatching, no filled shapes.
 */

export const PRESETS = {
  // Logos, icons, flat art: few colors, crisp edges, smooth curves.
  logo: {
    colors: 8,
    vtracer: {
      clustering: 'color-cluster', hierarchical: 'stacked', mode: 'spline',
      filterSpeckle: 4, colorPrecision: 8, layerDifference: 8,
      cornerThreshold: 60, lengthThreshold: 4, spliceThreshold: 45,
      maxIterations: 10, pathPrecision: 3, optimize: 2,
    },
    imagetracer: {
      numberofcolors: 8, colorsampling: 2, colorquantcycles: 3, ltres: 0.4,
      qtres: 1, pathomit: 8, rightangleenhance: true, strokewidth: 1.4,
      roundcoords: 1, viewbox: true, blurpasses: 1,
    },
  },
  // Charts, diagrams, screenshots: thin lines and small text must survive.
  chart: {
    colors: 32,
    vtracer: {
      clustering: 'color-cluster', hierarchical: 'stacked', mode: 'spline',
      filterSpeckle: 0, colorPrecision: 8, layerDifference: 2,
      cornerThreshold: 60, lengthThreshold: 2, spliceThreshold: 45,
      maxIterations: 12, pathPrecision: 3, optimize: 2,
    },
    imagetracer: {
      numberofcolors: 32, colorsampling: 2, colorquantcycles: 3, ltres: 0.25,
      qtres: 0.3, pathomit: 6, rightangleenhance: true, strokewidth: 1,
      roundcoords: 1, viewbox: true, blurpasses: 1,
    },
  },
  // Black and white drawings, scans, line art: adaptive threshold.
  lineart: {
    colors: 2,
    vtracer: {
      clustering: 'bw', adaptive: true, mode: 'spline', filterSpeckle: 2,
      cornerThreshold: 60, lengthThreshold: 3, spliceThreshold: 45,
      maxIterations: 10, pathPrecision: 3, optimize: 2,
    },
    imagetracer: {
      numberofcolors: 2, colorsampling: 0, colorquantcycles: 1, ltres: 0.2,
      qtres: 0.2, pathomit: 6, strokewidth: 1.2, roundcoords: 1,
      viewbox: true, blurpasses: 1,
    },
  },
  // Highest detail: slowest and largest file.
  detailed: {
    colors: 64,
    vtracer: {
      clustering: 'color-cluster', hierarchical: 'stacked', mode: 'spline',
      filterSpeckle: 0, colorPrecision: 8, layerDifference: 1,
      cornerThreshold: 62, lengthThreshold: 2, spliceThreshold: 45,
      maxIterations: 14, pathPrecision: 4, optimize: 1,
    },
    imagetracer: {
      numberofcolors: 64, colorsampling: 2, colorquantcycles: 3, ltres: 0.3,
      qtres: 0.3, pathomit: 4, strokewidth: 1, roundcoords: 1,
      viewbox: true, blurpasses: 0,
    },
  },
  // Ink art: strokes only. Cross hatching shades the image, no filled shapes.
  ink: {
    colors: 2,
    ink: { spacing: 0 },
  },
  // Ink art over flat color blocks, like a screen print with black line work.
  inkcolor: {
    colors: 8,
    ink: { spacing: 0, blocks: true },
  },
  // Photos: many colors, smooth shapes, smaller file.
  photo: {
    colors: 64,
    vtracer: {
      preset: 'photo', clustering: 'color-cluster', hierarchical: 'stacked',
      mode: 'spline', filterSpeckle: 2, colorPrecision: 8, layerDifference: 4,
      cornerThreshold: 60, lengthThreshold: 4, spliceThreshold: 45,
      maxIterations: 10, pathPrecision: 3, optimize: 2,
    },
    imagetracer: {
      numberofcolors: 32, colorsampling: 2, colorquantcycles: 3, ltres: 1.5,
      qtres: 1.5, pathomit: 12, strokewidth: 1, roundcoords: 1,
      viewbox: true, blurpasses: 2,
    },
  },
};

class ConvertError extends Error {}

function decode(buffer) {
  if (!buffer || buffer.length < 8) {
    throw new ConvertError('File is empty or too small.');
  }
  const isPng = buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8;

  if (isPng) {
    const png = PNG.sync.read(buffer);
    return { width: png.width, height: png.height, data: png.data };
  }
  if (isJpeg) {
    const img = jpeg.decode(buffer, { useTArray: true, formatAsRGBA: true });
    return { width: img.width, height: img.height, data: img.data };
  }
  throw new ConvertError('Only PNG and JPEG images are accepted.');
}

// Put transparent pixels on white so they do not turn black.
function flattenAlpha(img) {
  const { data } = img;
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a === 255) continue;
    const alpha = a / 255;
    data[i] = Math.round(data[i] * alpha + 255 * (1 - alpha));
    data[i + 1] = Math.round(data[i + 1] * alpha + 255 * (1 - alpha));
    data[i + 2] = Math.round(data[i + 2] * alpha + 255 * (1 - alpha));
    data[i + 3] = 255;
  }
  return img;
}

// Downscale with an area average. Keeps thin lines and text tight.
function resize(img, maxEdge) {
  const scale = Math.min(1, maxEdge / Math.max(img.width, img.height));
  if (scale >= 1) return img;

  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));
  const out = new Uint8ClampedArray(width * height * 4);
  const xRatio = img.width / width;
  const yRatio = img.height / height;

  for (let y = 0; y < height; y++) {
    const y0 = Math.floor(y * yRatio);
    const y1 = Math.min(img.height, Math.max(y0 + 1, Math.floor((y + 1) * yRatio)));
    for (let x = 0; x < width; x++) {
      const x0 = Math.floor(x * xRatio);
      const x1 = Math.min(img.width, Math.max(x0 + 1, Math.floor((x + 1) * xRatio)));
      let r = 0, g = 0, b = 0, n = 0;
      for (let sy = y0; sy < y1; sy++) {
        let idx = (sy * img.width + x0) * 4;
        for (let sx = x0; sx < x1; sx++) {
          r += img.data[idx]; g += img.data[idx + 1]; b += img.data[idx + 2];
          n++; idx += 4;
        }
      }
      const o = (y * width + x) * 4;
      out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = 255;
    }
  }
  return { width, height, data: out };
}

// Small 3x3 average for the ImageTracer engine.
function blur(img, passes) {
  let src = img.data;
  const { width, height } = img;
  for (let p = 0; p < passes; p++) {
    const out = new Uint8ClampedArray(src.length);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let r = 0, g = 0, b = 0, n = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const sy = y + dy;
          if (sy < 0 || sy >= height) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const sx = x + dx;
            if (sx < 0 || sx >= width) continue;
            const i = (sy * width + sx) * 4;
            r += src[i]; g += src[i + 1]; b += src[i + 2]; n++;
          }
        }
        const o = (y * width + x) * 4;
        out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = 255;
      }
    }
    src = out;
  }
  return { width, height, data: src };
}

// Most common color, rounded to 16 steps. Used to find the background.
function dominantColor(img) {
  const counts = new Map();
  const { data } = img;
  for (let i = 0; i < data.length; i += 4) {
    const key = ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  let bestKey = 0;
  let bestCount = -1;
  for (const [key, count] of counts) {
    if (count > bestCount) { bestKey = key; bestCount = count; }
  }
  return { r: (bestKey >> 8) * 16, g: ((bestKey >> 4) & 15) * 16, b: (bestKey & 15) * 16 };
}

// Build a palette from the real image colors. This is more accurate than
// VTracer's own maxColors reduction, which can merge unlike colors.
function buildPalette(img, maxColors) {
  const buckets = new Map();
  const { data } = img;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    // 4 bits per channel: fine enough to keep distinct colors apart.
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { r: 0, g: 0, b: 0, n: 0 };
      buckets.set(key, bucket);
    }
    bucket.r += r; bucket.g += g; bucket.b += b; bucket.n += 1;
  }

  const ordered = [...buckets.values()]
    .sort((a, b) => b.n - a.n)
    .map((bucket) => ({
      r: Math.round(bucket.r / bucket.n),
      g: Math.round(bucket.g / bucket.n),
      b: Math.round(bucket.b / bucket.n),
      n: bucket.n,
    }));

  const picked = [];
  const limit = Math.max(2, Math.min(256, maxColors));
  for (const color of ordered) {
    if (picked.length >= limit) break;
    const tooClose = picked.some((p) =>
      Math.abs(p.r - color.r) + Math.abs(p.g - color.g) + Math.abs(p.b - color.b) < 24,
    );
    if (!tooClose) picked.push(color);
  }

  const hex = (value) => value.toString(16).padStart(2, '0');
  return picked.map((c) => `#${hex(c.r)}${hex(c.g)}${hex(c.b)}`);
}

const hexToRgb = (hex) => {
  const value = hex.replace('#', '');
  const full = value.length === 3 ? value.split('').map((c) => c + c).join('') : value;
  return {
    r: parseInt(full.slice(0, 2), 16),
    g: parseInt(full.slice(2, 4), 16),
    b: parseInt(full.slice(4, 6), 16),
  };
};

// Remove every path that uses a color close to the background color.
function dropBackgroundPaths(svg, color, tolerance = 16) {
  const near = (value, target) => Math.abs(value - target) <= tolerance;
  const matches = (hex) => {
    const c = hexToRgb(hex);
    return near(c.r, color.r) && near(c.g, color.g) && near(c.b, color.b);
  };

  // VTracer: <path d="..." fill="#rrggbb" ... />
  let out = svg.replace(/<path\b[^>]*\/>/g, (tag) => {
    const fill = /fill="(#[0-9a-fA-F]{3,6})"/.exec(tag);
    return fill && matches(fill[1]) ? '' : tag;
  });
  // ImageTracer: <path fill="rgb(r,g,b)" ... />
  out = out.replace(/<path\b[^>]*\/>/g, (tag) => {
    const fill = /fill="rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)"/.exec(tag);
    if (!fill) return tag;
    return near(Number(fill[1]), color.r) && near(Number(fill[2]), color.g) && near(Number(fill[3]), color.b) ? '' : tag;
  });
  return out;
}

function addSize(svg, width, height) {
  if (!/^<svg\b[^>]*\bwidth=/.test(svg)) {
    svg = svg.replace('<svg ', `<svg width="${width}" height="${height}" `);
  }
  return svg;
}

function countShapes(svg) {
  const matches = svg.match(/<path\b/g);
  return matches ? matches.length : 0;
}

function traceWithVtracer(img, settings, colors, transparent) {
  const options = { ...settings };
  const palette = buildPalette(img, colors);
  options.palette = palette;
  const background = transparent ? hexToRgb(palette[0]) : null;
  let svg = vtracer.convertPixels(
    Buffer.from(img.data.buffer, img.data.byteOffset, img.data.byteLength),
    img.width,
    img.height,
    options,
  );
  if (background) svg = dropBackgroundPaths(svg, background, 10);
  svg = addSize(svg, img.width, img.height);
  return svg;
}

// Flat color blocks for the color ink preset. Few colors, smooth edges.
function traceColorBlocks(img, colors, transparent) {
  const palette = buildPalette(img, Math.max(2, Math.min(16, colors || 8)));
  const options = {
    clustering: 'color-cluster', hierarchical: 'stacked', mode: 'spline',
    filterSpeckle: 6, colorPrecision: 8, layerDifference: 10,
    cornerThreshold: 60, lengthThreshold: 4, spliceThreshold: 45,
    maxIterations: 10, pathPrecision: 2, optimize: 3, palette,
  };
  let svg = vtracer.convertPixels(
    Buffer.from(img.data.buffer, img.data.byteOffset, img.data.byteLength),
    img.width,
    img.height,
    options,
  );
  if (transparent) svg = dropBackgroundPaths(svg, hexToRgb(palette[0]), 12);
  return svg;
}

function traceWithImagetracer(img, settings, colors, transparent) {
  const options = { ...settings };
  if (colors) options.numberofcolors = colors;
  const passes = Math.max(0, Math.min(3, options.blurpasses || 0));
  delete options.blurpasses;
  const prepared = passes > 0 ? blur(img, passes) : img;
  const background = transparent ? dominantColor(prepared) : null;
  const traced = ImageTracer.imagedataToTracedata(prepared, options);
  let svg = ImageTracer.getsvgstring(traced, options);
  if (background) svg = dropBackgroundPaths(svg, background, 24);
  return addSize(svg, prepared.width, prepared.height);
}

/**
 * Convert one image to SVG.
 * @param {Buffer} buffer PNG or JPEG bytes.
 * @param {{preset?: string, colors?: number, maxEdge?: number, transparent?: boolean, engine?: 'vtracer'|'imagetracer', spacing?: number}} [options]
 * @returns {{svg: string, width: number, height: number, paths: number, engine: string, spacing?: number, background: {r:number,g:number,b:number}|null}}
 */
export function convert(buffer, options = {}) {
  const presetName = PRESETS[options.preset] ? options.preset : 'chart';
  const preset = PRESETS[presetName];
  const maxEdge = Math.min(4096, Math.max(128, Number(options.maxEdge) || 2048));
  const colors = Number.isFinite(options.colors) && options.colors > 0
    ? Math.min(256, Math.round(options.colors))
    : preset.colors;
  const transparent = Boolean(options.transparent);

  let img = flattenAlpha(decode(buffer));
  img = resize(img, maxEdge);
  img.data = new Uint8ClampedArray(img.data);

  // Ink art: strokes only, with optional flat color blocks underneath.
  if (presetName === 'ink' || presetName === 'inkcolor') {
    let blocks = null;
    if (presetName === 'inkcolor') {
      try {
        blocks = traceColorBlocks(img, colors, transparent);
      } catch (error) {
        blocks = null;
      }
    }
    const result = renderInk(img, {
      transparent,
      spacing: Number(options.spacing) || 0,
      colorBlocks: blocks,
    });
    return {
      svg: result.svg,
      width: img.width,
      height: img.height,
      paths: result.strokes,
      engine: presetName,
      spacing: result.spacing,
      background: null,
    };
  }

  let engine = options.engine === 'imagetracer' ? 'imagetracer' : 'vtracer';
  let svg;
  if (engine === 'vtracer') {
    try {
      svg = traceWithVtracer(img, preset.vtracer, colors, transparent);
    } catch (error) {
      engine = 'imagetracer';
    }
  }
  if (!svg) {
    engine = 'imagetracer';
    svg = traceWithImagetracer(img, preset.imagetracer, colors, transparent);
  }

  return {
    svg,
    width: img.width,
    height: img.height,
    paths: countShapes(svg),
    engine,
    background: transparent ? dominantColor(img) : null,
  };
}

export { ConvertError, traceColorBlocks };
