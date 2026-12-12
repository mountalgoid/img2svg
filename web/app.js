/* Image to SVG, fully in the browser. VTracer WASM, no server, no upload. */

const VTRACER_PRESETS = {
  logo: {
    clustering: 'color-cluster', hierarchical: 'stacked', mode: 'spline',
    filterSpeckle: 2, colorPrecision: 8, layerDifference: 4,
    cornerThreshold: 60, lengthThreshold: 3, spliceThreshold: 45,
    maxIterations: 12, pathPrecision: 3, optimize: 2,
  },
  chart: {
    clustering: 'color-cluster', hierarchical: 'stacked', mode: 'spline',
    filterSpeckle: 0, colorPrecision: 8, layerDifference: 2,
    cornerThreshold: 60, lengthThreshold: 2, spliceThreshold: 45,
    maxIterations: 12, pathPrecision: 3, optimize: 2,
  },
  lineart: {
    clustering: 'bw', adaptive: true, mode: 'spline', filterSpeckle: 2,
    cornerThreshold: 60, lengthThreshold: 3, spliceThreshold: 45,
    maxIterations: 12, pathPrecision: 3, optimize: 2,
  },
  detailed: {
    clustering: 'color-cluster', hierarchical: 'stacked', mode: 'spline',
    filterSpeckle: 0, colorPrecision: 8, layerDifference: 1,
    cornerThreshold: 62, lengthThreshold: 2, spliceThreshold: 45,
    maxIterations: 14, pathPrecision: 4, optimize: 1,
  },
  photo: {
    preset: 'photo', clustering: 'color-cluster', hierarchical: 'stacked',
    mode: 'spline', filterSpeckle: 2, colorPrecision: 8, layerDifference: 4,
    cornerThreshold: 60, lengthThreshold: 4, spliceThreshold: 45,
    maxIterations: 12, pathPrecision: 3, optimize: 2,
  },
};

const INK_PRESETS = new Set(['ink', 'inkcolor']);

const IMAGETRACER_PRESETS = {
  logo: {
    numberofcolors: 8, colorsampling: 2, colorquantcycles: 3, ltres: 0.4,
    qtres: 1, pathomit: 8, rightangleenhance: true, strokewidth: 1.4,
    roundcoords: 1, viewbox: true, blurpasses: 1,
  },
  chart: {
    numberofcolors: 32, colorsampling: 2, colorquantcycles: 3, ltres: 0.25,
    qtres: 0.3, pathomit: 6, rightangleenhance: true, strokewidth: 1,
    roundcoords: 1, viewbox: true, blurpasses: 1,
  },
  lineart: {
    numberofcolors: 2, colorsampling: 0, colorquantcycles: 1, ltres: 0.2,
    qtres: 0.2, pathomit: 6, strokewidth: 1.2, roundcoords: 1,
    viewbox: true, blurpasses: 1,
  },
  detailed: {
    numberofcolors: 64, colorsampling: 2, colorquantcycles: 3, ltres: 0.3,
    qtres: 0.3, pathomit: 4, strokewidth: 1, roundcoords: 1,
    viewbox: true, blurpasses: 0,
  },
  photo: {
    numberofcolors: 32, colorsampling: 2, colorquantcycles: 3, ltres: 1.5,
    qtres: 1.5, pathomit: 12, strokewidth: 1, roundcoords: 1,
    viewbox: true, blurpasses: 2,
  },
};

/* Palette built from the real pixels. Exact colors beat blind quantization. */
function buildPalette(data, maxColors) {
  const buckets = new Map();
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    let bucket = buckets.get(key);
    if (!bucket) buckets.set(key, (bucket = { r: 0, g: 0, b: 0, n: 0 }));
    bucket.r += r; bucket.g += g; bucket.b += b; bucket.n += 1;
  }
  const ordered = [...buckets.values()]
    .sort((a, b) => b.n - a.n)
    .map((c) => ({
      r: Math.round(c.r / c.n), g: Math.round(c.g / c.n), b: Math.round(c.b / c.n),
    }));
  const picked = [];
  for (const color of ordered) {
    if (picked.length >= Math.max(2, Math.min(256, maxColors))) break;
    const close = picked.some((p) =>
      Math.abs(p.r - color.r) + Math.abs(p.g - color.g) + Math.abs(p.b - color.b) < 24);
    if (!close) picked.push(color);
  }
  const hex = (v) => v.toString(16).padStart(2, '0');
  return picked.map((c) => `#${hex(c.r)}${hex(c.g)}${hex(c.b)}`);
}

function dropBackgroundPaths(svg, hexColor, tolerance = 10) {
  const parse = (hex) => {
    const v = hex.replace('#', '');
    return {
      r: parseInt(v.slice(0, 2), 16), g: parseInt(v.slice(2, 4), 16), b: parseInt(v.slice(4, 6), 16),
    };
  };
  const target = parse(hexColor);
  return svg.replace(/<path\b[^>]*\/>/g, (tag) => {
    const fill = /fill="(#[0-9a-fA-F]{3,6})"/.exec(tag);
    if (!fill) return tag;
    let raw = fill[1].replace('#', '');
    if (raw.length === 3) raw = raw.split('').map((c) => c + c).join('');
    const c = {
      r: parseInt(raw.slice(0, 2), 16), g: parseInt(raw.slice(2, 4), 16), b: parseInt(raw.slice(4, 6), 16),
    };
    const near = Math.abs(c.r - target.r) + Math.abs(c.g - target.g) + Math.abs(c.b - target.b) <= tolerance * 3;
    return near ? '' : tag;
  });
}

function blur(data, width, height, passes) {
  let src = data;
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
  return src;
}

let vtracerReady = null;

async function ensureVtracer() {
  if (!window.VTracerWasm) throw new Error('VTracer module is missing.');
  if (!vtracerReady) vtracerReady = window.VTracerWasm.init('vtracer_wasm_bg.wasm');
  await vtracerReady;
  return window.VTracerWasm;
}

async function traceWithVtracer(imgData, options, colors) {
  const wasm = await ensureVtracer();
  const settings = { ...VTRACER_PRESETS[options.preset] };
  const palette = buildPalette(imgData.data, colors);
  settings.palette = palette;
  let svg = wasm.vectorize_rgba(
    new Uint8Array(imgData.data.buffer, imgData.data.byteOffset, imgData.data.byteLength),
    imgData.width,
    imgData.height,
    settings,
  );
  if (options.transparent) svg = dropBackgroundPaths(svg, palette[0]);
  return { svg, palette: palette.length };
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
