# Image → SVG Engine

Two versions:

- `web/` — static page. All work happens in the browser.
- root — Node server (Express) with a REST API.

Three engines:

- **VTracer** (default) — smooth spline curves, layered shapes, exact colors from
  a palette built out of the image itself. Best quality. Runs as WASM.
- **ImageTracer** — faster and simpler, polygon shapes. Use it for very large
  photos when VTracer is too slow.

## VTracer WASM binary

The file `web/vtracer_wasm_bg.wasm` (704 KB) is not included in this repository
due to size limits. Download it from the `@visioncortex/vtracer` npm package:

```sh
npm install @visioncortex/vtracer
cp node_modules/@visioncortex/vtracer/pkg/vtracer_wasm_bg.wasm web/
```

- **Ink** — strokes only. No filled shapes, no solid ink blocks.
  Everything is cross hatching. Two line families are used: one follows the
  form, the other crosses it at a fixed angle. Each darker tone step adds a
  family between the lines before it, so the gaps halve and the tone deepens.
  The stroke also gets heavier in the dark, the way an engraver cuts a deeper
  line. No outline iso lines are drawn above the hatch.

## Run the web page

```sh
cd tools/img2svg
npm install
node server.mjs            # http://localhost:3000
```

Open http://localhost:3000, drop an image, pick an engine, download the SVG.

## API

```
GET /?url=IMAGE_URL&engine=ink&scale=4
```

Drop the main background color and leave it transparent: add `&transparent=1`.

Get JSON with the SVG string and stats: add `&format=json`.

Response headers: `X-Svg-Width`, `X-Svg-Height`, `X-Svg-Paths`, `X-Svg-Bytes`,
`X-Svg-Millis`. CORS is open, so a browser app can call it directly.

## Limits

- Input: PNG or JPEG, up to 40 MB.
- Max size: 400–2400 px on the long edge. Larger images are downscaled first.
- Colors: 2–64 per preset. More colors means more detail and a bigger file.
