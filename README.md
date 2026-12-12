## Image to SVG Engine

Three engines: VTracer, ImageTracer, Ink.

- VTracer (default) - smooth spline curves, layered shapes, exact colors.
  Best quality. Runs as WASM.
- ImageTracer - faster and simpler, polygon shapes.
- Ink - strokes only. No filled shapes, no solid ink blocks.
  Everything is cross hatching. Two line families.

## VTracer WASM binary

The file web/vtracer_wasm_bg.wasm (704 KB) is not included.
Download from @visioncortex/vtracer npm package.

npm install @visioncortex/vtracer
cp node_modules/@visioncortex/vtracer/pkg/vtracer_wasm_bg.wasm web/

## Limits

- Input: PNG or JPEG, up to 40 MB.
- Max size: 400-2400 px on the long edge.
