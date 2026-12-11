# Image → SVG Engine

Two versions:

- `web/` — static page. All work happens in the browser, no server. Open `web/index.html`, or the published copy at https://image-to-svg-nueadq-preview.freebuff.site
- the rest of this folder — a small local server with the same converter, plus a command line tool.

Local converter. No GPU and no cloud service.

Three engines:

- **VTracer** (default) — smooth spline curves, layered shapes, exact colors from
  a palette built out of the image itself. Best quality. Runs as WASM.
- **ImageTracer** — faster and simpler, polygon shapes. Use it for very large
  photos when VTracer is too slow.
- **Ink** — strokes only. No filled shapes, no solid ink blocks.
  Everything is cross hatching. Two line families are used: one follows the
  form, the other crosses it at a fixed angle. Each darker tone step adds a
  family between the lines before it, so the gaps halve and the tone deepens.
  The stroke also gets heavier in the dark, the way an engraver cuts a deeper
  line. The lines are evenly spaced and never random, and the direction field
  is smoothed hard, so only the big form steers the lines and paper texture
  does not become scribbles. There is no outline drawn on top of the hatch.
  `ink` is black line work on paper. `inkcolor` prints flat color blocks under the
  line work, like a screen print.

The converter reads a PNG or JPEG image, builds a palette from the real colors,
then traces each color region into SVG paths.

Good for: charts, screenshots, diagrams, logos, icons, line art.
Photos become flat, posterized art.

## Install

```bash
cd tools/img2svg
npm install
```

## Web UI

```bash
npm start
# open http://localhost:8790
```

Drop an image, choose a preset, convert, download the SVG.

Port: set `IMG2SVG_PORT` to change it.

## Command line

```bash
node cli.mjs chart.png chart.svg --preset=chart --colors=12 --max=1400 --transparent
```

Presets: `chart`, `logo`, `lineart`, `detailed`, `photo`, `ink`, `inkcolor`.

Ink examples:

```bash
node cli.mjs photo.png ink.svg --preset=ink --max=1400
node cli.mjs photo.png ink-color.svg --preset=inkcolor --colors=8 --transparent
node cli.mjs photo.png dense.svg --preset=ink --spacing=3
```

`--spacing` sets the distance between hatch lines in pixels. Smaller means finer
and darker. Default is the short edge divided by 80 (about 11 px on a 900 px image).

## HTTP API

Convert and get SVG back:

```bash
curl -X POST --data-binary @chart.png \
  "http://localhost:8790/api/convert?preset=chart&colors=32&maxEdge=2048" \
  -o chart.svg

Add `&engine=imagetracer` to use the lighter engine.
Ink presets ignore `engine`: `&preset=ink` or `&preset=inkcolor`. Add `&spacing=4`
for finer hatching. The response header `X-Svg-Engine` reports `ink` or `inkcolor`.
```

Drop the main background color and leave it transparent: add `&transparent=1`.

Get JSON with the SVG string and stats: add `&format=json`.

Response headers: `X-Svg-Width`, `X-Svg-Height`, `X-Svg-Paths`, `X-Svg-Bytes`,
`X-Svg-Millis`. CORS is open, so a browser app can call it directly.

## Limits

- Input: PNG or JPEG, up to 40 MB.
- Max size: 400–2400 px on the long edge. Larger images are downscaled first.
- Colors: 2–64 per preset. More colors means more detail and a bigger file.
