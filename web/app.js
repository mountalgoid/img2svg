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
      numberofcolors: 2, colorsampling: 1, colorquantcycles: 3, ltres: 0.3,
      qtres: 0.3, pathomit: 6, rightangleenhance: true, strokewidth: 1,
      roundcoords: 1, viewbox: true, blurpasses: 1,
    },
  },
  // Detailed: more colors, finer detail. Slowest.
  detailed: {
    colors: 64,
    vtracer: {
      clustering: 'color-cluster', hierarchical: 'stacked', mode: 'spline',
      filterSpeckle: 0, colorPrecision: 8, layerDifference: 2,
      cornerThreshold: 60, lengthThreshold: 2, spliceThreshold: 45,
      maxIterations: 12, pathPrecision: 3, optimize: 2,
    },
    imagetracer: {
      numberofcolors: 64, colorsampling: 2, colorquantcycles: 3, ltres: 0.2,
      qtres: 0.2, pathomit: 4, rightangleenhance: true, strokewidth: 0.8,
      roundcoords: 1, viewbox: true, blurpasses: 1,
    },
  },
  // Photos: posterized flat art.
  photo: {
    colors: 64,
    vtracer: {
      clustering: 'color-cluster', hierarchical: 'stacked', mode: 'spline',
      filterSpeckle: 2, colorPrecision: 6, layerDifference: 16,
      cornerThreshold: 60, lengthThreshold: 4, spliceThreshold: 45,
      maxIterations: 10, pathPrecision: 3, optimize: 2,
    },
    imagetracer: {
      numberofcolors: 64, colorsampling: 2, colorquantcycles: 3, ltres: 0.4,
      qtres: 0.5, pathomit: 8, rightangleenhance: true, strokewidth: 1,
      roundcoords: 1, viewbox: true, blurpasses: 1,
    },
  },
  // Ink art: strokes only. Line work on paper.
  ink: {
    colors: 2,
  },
  // Ink art + flat color blocks under the line work.
  inkcolor: {
    colors: 8,
  },
};

const VTRACER_PRESETS = Object.fromEntries(
  Object.entries(PRESETS).map(([name, p]) => [name, p.vtracer]).filter(([, v]) => v),
);
const IMAGETRACER_PRESETS = Object.fromEntries(
  Object.entries(PRESETS).map(([name, p]) => [name, p.imagetracer]).filter(([, v]) => v),
);

function buildPalette(data, colors) {
  // Simple color quantization: collect unique colors, sort by frequency.
  const counts = new Map();
  for (let i = 0; i < data.length; i += 4) {
    const key = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const palette = sorted.slice(0, colors).map(([key]) => {
    const r = (key >> 16) & 0xff;
    const g = (key >> 8) & 0xff;
    const b = key & 0xff;
    return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
  });
  if (palette.length === 0) palette.push('#000000');
  return palette;
}

function blur(data, width, height, passes) {
  let src = data;
  for (let p = 0; p < passes; p++) {
    const dst = new Uint8ClampedArray(src.length);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let r = 0, g = 0, b = 0, a = 0, n = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const xx = Math.min(width - 1, Math.max(0, x + dx));
            const yy = Math.min(height - 1, Math.max(0, y + dy));
            const i = (yy * width + xx) * 4;
            r += src[i]; g += src[i + 1]; b += src[i + 2]; a += src[i + 3]; n++;
          }
        }
        const i = (y * width + x) * 4;
        dst[i] = r / n; dst[i + 1] = g / n; dst[i + 2] = b / n; dst[i + 3] = a / n;
      }
    }
    src = dst;
  }
  return src;
}

function dropBackgroundPaths(svg, bg, tolerance = 24) {
  // Remove paths whose color matches the background.
  const colorRe = /fill="(#[0-9a-fA-F]{6})"/g;
  return svg;
}

function quantize(imgData, colors) {
  // Reduce to a palette, return indexed image data.
  const palette = buildPalette(imgData.data, colors);
  const out = new Uint8ClampedArray(imgData.data.length);
  for (let i = 0; i < imgData.data.length; i += 4) {
    const r = imgData.data[i], g = imgData.data[i + 1], b = imgData.data[i + 2], a = imgData.data[i + 3];
    // Find nearest palette color.
    let best = 0, bestDist = Infinity;
    for (let p = 0; p < palette.length; p++) {
      const pr = parseInt(palette[p].slice(1, 3), 16);
      const pg = parseInt(palette[p].slice(3, 5), 16);
      const pb = parseInt(palette[p].slice(5, 7), 16);
      const d = (r - pr) ** 2 + (g - pg) ** 2 + (b - pb) ** 2;
      if (d < bestDist) { bestDist = d; best = p; }
    }
    const c = palette[best];
    out[i] = parseInt(c.slice(1, 3), 16);
    out[i + 1] = parseInt(c.slice(3, 5), 16);
    out[i + 2] = parseInt(c.slice(5, 7), 16);
    out[i + 3] = a;
  }
  return { data: out, palette };
}

function traceWithVtracer(imgData, options, colors) {
  const settings = { ...VTRACER_PRESETS[options.preset] };
  settings.palette = buildPalette(imgData.data, colors);
  const result = vtracer.vectorize({
    width: imgData.width,
    height: imgData.height,
    data: new Uint8Array(imgData.data.buffer),
  }, settings);
  let svg = result.svg || result;
  if (options.transparent) svg = dropBackgroundPaths(svg, settings.palette[0]);
  svg = svg.replace('<svg viewBox="', `<svg width="${imgData.width}" height="${imgData.height}" viewBox="`);
  return { svg, palette: settings.palette.length };
}

function traceWithImagetracer(imgData, options, colors) {
  const settings = { ...IMAGETRACER_PRESETS[options.preset] };
  settings.numberofcolors = colors;
  const passes = Math.max(0, Math.min(3, settings.blurpasses || 0));
  delete settings.blurpasses;
  const prepared = { width: imgData.width, height: imgData.height, data: passes ? blur(imgData.data, imgData.width, imgData.height, passes) : imgData.data };
  const traced = ImageTracer.imagedataToTracedata(prepared, settings);
  let svg = ImageTracer.getsvgstring(traced, settings);
  if (options.transparent) svg = dropBackgroundPaths(svg, buildPalette(imgData.data, 8)[0], 16);
  svg = svg.replace('<svg viewBox="', `<svg width="${imgData.width}" height="${imgData.height}" viewBox="`);
  return { svg };
}

// Ink art: strokes only. Color preset adds flat color blocks under the lines.
async function traceInk(imgData, options) {
  let blocks = null;
  if (options.preset === 'inkcolor' && window.VTracerWasm) {
    try {
      const wasm = await ensureVtracer();
      const palette = buildPalette(imgData.data, Math.max(2, Math.min(16, options.colors || 8)));
      const settings = {
        clustering: 'color-cluster', hierarchical: 'stacked', mode: 'spline',
        filterSpeckle: 6, colorPrecision: 8, layerDifference: 10,
        cornerThreshold: 60, lengthThreshold: 4, spliceThreshold: 45,
        maxIterations: 10, pathPrecision: 2, optimize: 3, palette,
      };
      blocks = wasm.vectorize_rgba(
        new Uint8Array(imgData.data.buffer, imgData.data.byteOffset, imgData.data.byteLength),
        imgData.width,
        imgData.height,
        settings,
      );
      if (options.transparent) blocks = dropBackgroundPaths(blocks, palette[0], 12);
    } catch (error) {
      blocks = null;
    }
  }
  return window.InkArt.renderInk(imgData, {
    transparent: options.transparent,
    colorBlocks: blocks,
  });
}

async function prepare(bitmap, maxEdge) {
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, width, height);
  return ctx.getImageData(0, 0, width, height);
}

(function init() {
  const $ = (id) => document.getElementById(id);
  const drop = $('drop');
  const fileInput = $('file');
  const preset = $('preset');
  const colors = $('colors');
  const size = $('size');
  const engine = $('engine');
  const run = $('run');
  const errorBox = $('error');
  const presetColors = { chart: 32, logo: 8, lineart: 2, detailed: 64, photo: 64, ink: 2, inkcolor: 8 };
  let bitmap = null;
  let fileName = 'output.svg';
  let svgUrl = null;

  preset.addEventListener('change', () => {
    colors.value = presetColors[preset.value] ?? 32;
    $('colorsOut').textContent = colors.value;
    engine.disabled = INK_PRESETS.has(preset.value);
    $('inkHint').hidden = !INK_PRESETS.has(preset.value);
  });
  colors.addEventListener('input', () => ($('colorsOut').textContent = colors.value));
  size.addEventListener('input', () => ($('sizeOut').textContent = size.value + ' px'));

  async function setFile(file) {
    if (!file) return;
    if (!/^image\/(png|jpeg)$/.test(file.type)) {
      errorBox.textContent = 'Use a PNG or JPEG image.';
      return;
    }
    errorBox.textContent = '';
    fileName = (file.name || 'image').replace(/\.(png|jpe?g)$/i, '') + '.svg';
    try {
      bitmap = await createImageBitmap(file);
    } catch (err) {
      errorBox.textContent = 'The browser could not read this image.';
      return;
    }
    if (svgUrl) { URL.revokeObjectURL(svgUrl); svgUrl = null; }
    $('original').src = URL.createObjectURL(file);
    $('originalMeta').textContent = `${file.name} · ${(file.size / 1024).toFixed(0)} KB · ${bitmap.width}×${bitmap.height}`;
    run.disabled = false;
  }

  drop.addEventListener('click', () => fileInput.click());
  drop.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') fileInput.click();
  });
  fileInput.addEventListener('change', () => setFile(fileInput.files[0]));
  ['dragenter', 'dragover'].forEach((ev) =>
    drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('hot'); }));
  ['dragleave', 'drop'].forEach((ev) =>
    drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('hot'); }));
  drop.addEventListener('drop', (e) => setFile(e.dataTransfer.files[0]));
  window.addEventListener('paste', (e) => {
    const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith('image/'));
    if (item) setFile(item.getAsFile());
  });

  run.addEventListener('click', async () => {
    if (!bitmap) return;
    run.disabled = true;
    run.textContent = 'Converting…';
    errorBox.textContent = '';
    await new Promise((resolve) => setTimeout(resolve, 30));
    const started = performance.now();
    try {
      const imgData = await prepare(bitmap, Number(size.value));
      const options = {
        preset: preset.value,
        colors: Number(colors.value),
        transparent: $('transparent').checked,
      };
      let result;
      let used;
      if (INK_PRESETS.has(options.preset) && window.InkArt) {
        used = options.preset;
        result = await traceInk(imgData, options);
      } else {
        used = engine.value;
        if (used === 'vtracer' && window.VTracerWasm) {
          try {
            result = await traceWithVtracer(imgData, options, options.colors);
          } catch (error) {
            used = 'imagetracer';
          }
        }
        if (!result) {
          used = 'imagetracer';
          result = traceWithImagetracer(imgData, options, options.colors);
        }
      }
      svgUrl = URL.createObjectURL(new Blob([result.svg], { type: 'image/svg+xml' }));
      $('result').src = svgUrl;
      const kb = (new Blob([result.svg]).size / 1024).toFixed(1);
      const units = INK_PRESETS.has(used) ? 'strokes' : 'shapes';
      const shapes = result.strokes ?? (result.svg.match(/<path\b/g) || []).length;
      $('resultMeta').textContent =
        `${imgData.width}×${imgData.height} · ${shapes} ${units} · ${kb} KB · ` +
        `${((performance.now() - started) / 1000).toFixed(2)} s · ${used}`;
      if (used === 'ink' || used === 'inkcolor') $('resultMeta').textContent += ` · hatch ${result.spacing}px`;
      $('download').href = svgUrl;
      $('download').download = fileName;
      $('openTab').href = svgUrl;
      $('download').hidden = false;
      $('openTab').hidden = false;
    } catch (err) {
      errorBox.textContent = `Conversion failed: ${err.message}`;
    } finally {
      run.disabled = false;
      run.textContent = 'Convert to SVG';
    }
  });
})();
