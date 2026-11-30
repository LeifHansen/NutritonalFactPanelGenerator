"use client";

/** Browser-side export helpers. All of them render from the same SVG string. */
export function downloadBlob(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const downloadText = (name: string, type: string, content: string) => downloadBlob(name, new Blob([content], { type }));

/** Rasterizes the SVG at the requested DPI using its physical size (points → pixels). */
export async function svgToPng(svg: string, widthPt: number, heightPt: number, dpi: number): Promise<Blob> {
  const w = Math.round((widthPt / 72) * dpi);
  const h = Math.round((heightPt / 72) * dpi);
  const sized = svg.replace(/width="[^"]+in" height="[^"]+in"/, `width="${w}" height="${h}"`);
  const img = new Image();
  const url = URL.createObjectURL(new Blob([sized], { type: "image/svg+xml" }));
  try {
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("Could not render the label image."));
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
    if (!blob) throw new Error("PNG export failed.");
    return withPngDpi(blob, dpi);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Writes a pHYs chunk so print software reads the intended DPI. */
async function withPngDpi(blob: Blob, dpi: number): Promise<Blob> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const ppm = Math.round(dpi / 0.0254);
  const chunk = new Uint8Array(21);
  const dv = new DataView(chunk.buffer);
  dv.setUint32(0, 9);
  chunk.set([0x70, 0x48, 0x59, 0x73], 4); // "pHYs"
  dv.setUint32(8, ppm);
  dv.setUint32(12, ppm);
  chunk[16] = 1;
  dv.setUint32(17, crc32(chunk.subarray(4, 17)));
  // Insert after IHDR (8-byte signature + 25-byte IHDR chunk).
  const out = new Uint8Array(bytes.length + 21);
  out.set(bytes.subarray(0, 33), 0);
  out.set(chunk, 33);
  out.set(bytes.subarray(33), 54);
  return new Blob([out], { type: "image/png" });
}

let CRC_TABLE: Uint32Array | null = null;
function crc32(data: Uint8Array): number {
  if (!CRC_TABLE) {
    CRC_TABLE = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      CRC_TABLE[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (const b of data) crc = CRC_TABLE[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Vector PDF at the label's physical size. Text uses the PDF standard Helvetica font. */
export async function svgToPdf(svg: string, widthPt: number, heightPt: number): Promise<Blob> {
  const [{ jsPDF }, { svg2pdf }] = await Promise.all([import("jspdf"), import("svg2pdf.js")]);
  const doc = new jsPDF({ unit: "pt", format: [widthPt, heightPt], orientation: heightPt >= widthPt ? "portrait" : "landscape" });
  // PDF standard fonts have regular and bold only, so heavier weights map to bold.
  const pdfSvg = svg.replace(/font-family="[^"]*"/, 'font-family="helvetica"').replace(/font-weight="900"/g, 'font-weight="bold"');
  const el = new DOMParser().parseFromString(pdfSvg, "image/svg+xml").documentElement;
  await svg2pdf(el as unknown as Element, doc, { x: 0, y: 0, width: widthPt, height: heightPt });
  return doc.output("blob");
}
