// Builds the production brand files from their sources. Run by hand after a source changes:
//
//   node scripts/brand-assets.mjs
//
// Sources:
//   public/brand/mark.svg, public/brand/app-icon.svg   vector redraws of the approved clipboard mark
//   public/design/assets/*.png                          raster crops of the approved concept sheet
//
// Outputs (committed, so a build never needs this script):
//   app/icon.svg, app/favicon.ico, app/apple-icon.png   browser tab and home-screen icons
//   public/brand/art/*.webp                             the illustrations with their backgrounds removed
//   components/brand/artSizes.ts                        pixel sizes of those files, for <img width/height>
//
// Uses sharp, which is installed with Next.js. The crops are small (about 250 px wide), so the
// illustrations are meant for display at up to half their pixel size.
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const at = (...p) => path.join(root, ...p);

/** Page white around every crop. */
const isWhite = (r, g, b) => r >= 238 && g >= 238 && b >= 238 && Math.max(r, g, b) - Math.min(r, g, b) <= 10;
/** The pale cream tile that the small illustrations sit on in the concept sheet. */
const isCreamTile = (r, g, b) => r >= 242 && g >= 232 && b >= 212 && r - b <= 34 && r - g <= 14;

/**
 * Illustrations to cut out. `background` says which pixels count as backdrop; only backdrop that is
 * connected to the edge of the crop is removed, so whites and creams inside the artwork stay.
 * Decorative concept art that is not used in the app (terpene drawings, palette, logo crops, the
 * workflow icon crops that the vector icons replace) is left out on purpose.
 */
const ART = [
  { name: "hero-beverages", background: isWhite },
  { name: "citrus-can", background: (r, g, b) => isWhite(r, g, b) || isCreamTile(r, g, b) },
  { name: "berry-cluster", background: (r, g, b) => isWhite(r, g, b) || isCreamTile(r, g, b) },
  { name: "botanical-flask", background: (r, g, b) => isWhite(r, g, b) || isCreamTile(r, g, b) },
  { name: "grapefruit", background: (r, g, b) => isWhite(r, g, b) || isCreamTile(r, g, b) },
  { name: "hops", background: (r, g, b) => isWhite(r, g, b) || isCreamTile(r, g, b) },
  { name: "hemp-leaf-oil", background: (r, g, b) => isWhite(r, g, b) || isCreamTile(r, g, b) },
];

/** Makes the backdrop transparent: flood fill from the border, then a soft one-pixel edge. */
async function cutOut(file, background) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  const outside = new Uint8Array(width * height);
  const stack = [];
  const visit = (x, y) => {
    const i = y * width + x;
    if (outside[i]) return;
    const o = i * 4;
    if (!background(data[o], data[o + 1], data[o + 2])) return;
    outside[i] = 1;
    stack.push(i);
  };
  for (let x = 0; x < width; x++) {
    visit(x, 0);
    visit(x, height - 1);
  }
  for (let y = 0; y < height; y++) {
    visit(0, y);
    visit(width - 1, y);
  }
  while (stack.length) {
    const i = stack.pop();
    const x = i % width;
    const y = (i - x) / width;
    if (x > 0) visit(x - 1, y);
    if (x < width - 1) visit(x + 1, y);
    if (y > 0) visit(x, y - 1);
    if (y < height - 1) visit(x, y + 1);
  }
  // Pull the edge in by one pixel so no pale fringe of the old backdrop is left, then soften it.
  const alpha = Buffer.alloc(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const edge = outside[i] || (x > 0 && outside[i - 1]) || (x < width - 1 && outside[i + 1]) || (y > 0 && outside[i - width]) || (y < height - 1 && outside[i + width]);
      alpha[i] = edge ? 0 : 255;
    }
  }
  const soft = await sharp(alpha, { raw: { width, height, channels: 1 } }).blur(0.6).raw().toBuffer({ resolveWithObject: true });
  const step = soft.info.channels; // sharp may hand a grey image back with more than one channel
  for (let i = 0; i < width * height; i++) data[i * 4 + 3] = soft.data[i * step];
  return sharp(data, { raw: { width, height, channels: 4 } }).trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 1 });
}

/** A .ico file that holds PNG images (every current browser reads these). */
function ico(pngs) {
  const header = Buffer.alloc(6 + 16 * pngs.length);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngs.length, 4);
  let offset = header.length;
  pngs.forEach(({ size, data }, n) => {
    const e = 6 + 16 * n;
    header.writeUInt8(size === 256 ? 0 : size, e);
    header.writeUInt8(size === 256 ? 0 : size, e + 1);
    header.writeUInt16LE(1, e + 4);
    header.writeUInt16LE(32, e + 6);
    header.writeUInt32LE(data.length, e + 8);
    header.writeUInt32LE(offset, e + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...pngs.map((p) => p.data)]);
}

const mark = await readFile(at("public/brand/mark.svg"));
const appIcon = (await readFile(at("public/brand/app-icon.svg"), "utf8")).replace('rx="14"', 'rx="0"'); // iOS rounds the corners itself

await copyFile(at("public/brand/mark.svg"), at("app/icon.svg"));
await writeFile(at("app/favicon.ico"), ico(await Promise.all([16, 32, 48].map(async (size) => ({ size, data: await sharp(mark, { density: 600 }).resize(size, size).png().toBuffer() })))));
await sharp(Buffer.from(appIcon), { density: 600 }).resize(180, 180).png().toFile(at("app/apple-icon.png"));

await mkdir(at("public/brand/art"), { recursive: true });
const sizes = {};
for (const { name, background } of ART) {
  const image = await cutOut(at("public/design/assets", `${name}.png`), background);
  const info = await image.webp({ quality: 92, alphaQuality: 100, effort: 6 }).toFile(at("public/brand/art", `${name}.webp`));
  sizes[name] = { width: info.width, height: info.height };
  console.log(`${name}: ${info.width}x${info.height}, ${Math.round(info.size / 1024)} KB`);
}
await writeFile(
  at("components/brand/artSizes.ts"),
  `// Written by scripts/brand-assets.mjs. Pixel sizes of the files in public/brand/art.\nexport const ART_SIZES = ${JSON.stringify(sizes, null, 2)} as const;\n`,
);
