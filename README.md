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
- Colors: 2-64 per preset.

## API

GET /?url=IMAGE_URL&engine=ink&scale=4

Drop the main background color: add &transparent=1.
Get JSON: add &format=json.

Response headers: X-Svg-Width, X-Svg-Height, X-Svg-Paths.
CORS is open.

## Ink details

Strokes only. No filled shapes. Cross hatching.
Two line families: form-following and crossing at fixed angle.
Each darker tone step adds a family between existing lines.
Stroke gets heavier in dark areas.
No outline iso lines above hatch.

## Server

node server.mjs
# or
node cli.mjs input.png output.svg --engine ink
