import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { convert, PRESETS } from './vectorize.mjs';

const args = process.argv.slice(2);
const files = args.filter((a) => !a.startsWith('--'));
const flags = Object.fromEntries(
  args.filter((a) => a.startsWith('--')).map((a) => {
    const [key, value] = a.replace(/^--/, '').split('=');
    return [key, value ?? 'true'];
  }),
);

if (files.length === 0) {
  console.log('Usage: node cli.mjs <input.png|input.jpg> [output.svg] [--preset=chart] [--colors=12] [--max=1400] [--engine=imagetracer] [--spacing=6] [--transparent]');
  console.log('Presets:', Object.keys(PRESETS).join(', '));
  process.exit(1);
}

const input = files[0];
const output = files[1] || input.replace(/\.(png|jpe?g)$/i, '') + '.svg';
const buffer = await readFile(input);
const started = Date.now();
const result = convert(buffer, {
  preset: flags.preset,
  colors: flags.colors ? Number(flags.colors) : undefined,
  maxEdge: flags.max ? Number(flags.max) : undefined,
  transparent: flags.transparent !== undefined && flags.transparent !== 'false',
  engine: flags.engine === 'imagetracer' ? 'imagetracer' : 'vtracer',
  spacing: flags.spacing ? Number(flags.spacing) : undefined,
});

await writeFile(output, result.svg);
console.log(`${path.basename(output)}: ${result.width}x${result.height}, ${result.paths} shapes, ${(Buffer.byteLength(result.svg) / 1024).toFixed(1)} KB, ${Date.now() - started} ms, ${result.engine}`);
