import { readFileSync } from "node:fs";
import { join } from "node:path";
import jsQR from "jsqr";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { A7, feedbackUrl, qrMatrix, stickerPdf, stickerShapes, stickerSvg } from "./sticker";

const logoPng = readFileSync(join(__dirname, "..", "..", "public", "logo.png"));
const logoUri = `data:image/png;base64,${logoPng.toString("base64")}`;

/** Draw the sticker as pixels (px per mm) and read the QR back with an independent decoder. */
async function scan(url: string, pxPerMm: number): Promise<string | null> {
  const svg = stickerSvg(stickerShapes(url), logoUri);
  const { data, info } = await sharp(Buffer.from(svg), { density: (pxPerMm * 25.4) })
    .flatten({ background: "#ffffff" })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data ?? null;
}

describe("sticker link", () => {
  it("points at the feedback page, with the order code when there is one", () => {
    expect(feedbackUrl()).toBe("https://eatcrunchcartel.com/feedback");
    expect(feedbackUrl("a1b2c3d4e5f6")).toBe("https://eatcrunchcartel.com/feedback?o=a1b2c3d4e5f6");
  });
});

describe("the QR on the sticker really scans", () => {
  it("decodes to the order link at print resolution", async () => {
    const url = feedbackUrl("a1b2c3d4e5f6");
    expect(await scan(url, 12)).toBe(url); // ~300 dpi
  }, 30_000);

  it("decodes the generic sticker too", async () => {
    expect(await scan(feedbackUrl(), 12)).toBe(feedbackUrl());
  }, 30_000);

  it("still decodes at a phone-camera-ish low resolution (~100 dpi)", async () => {
    const url = feedbackUrl("0123456789ab");
    expect(await scan(url, 4)).toBe(url);
  }, 30_000);

  it("each module is big enough to print and scan (at least 0.8 mm)", () => {
    const shapes = stickerShapes(feedbackUrl("a1b2c3d4e5f6"));
    const qr = shapes.find((s) => s.t === "qr")!;
    if (qr.t !== "qr") throw new Error();
    expect(qr.size / qr.dark.length).toBeGreaterThanOrEqual(0.8);
  });

  it("keeps a 4 mm quiet zone of white around the code", () => {
    const shapes = stickerShapes(feedbackUrl("a1b2c3d4e5f6"));
    const card = shapes.find((s) => s.t === "rect" && s.fill === "#FFFFFF")!;
    const qr = shapes.find((s) => s.t === "qr")!;
    if (card.t !== "rect" || qr.t !== "qr") throw new Error();
    const module = qr.size / qr.dark.length;
    expect(qr.x - card.x).toBeGreaterThanOrEqual(4 * module);
    expect(card.x + card.w - (qr.x + qr.size)).toBeGreaterThanOrEqual(4 * module);
  });
});

describe("A7 artwork", () => {
  it("is exactly 74 x 105 mm in SVG", () => {
    const svg = stickerSvg(stickerShapes(feedbackUrl()), "/logo.png");
    expect(svg).toContain('width="74mm" height="105mm" viewBox="0 0 74 105"');
    expect(A7).toEqual({ w: 74, h: 105 });
  });

  it("keeps everything inside the sticker", () => {
    for (const s of stickerShapes(feedbackUrl("a1b2c3d4e5f6"))) {
      if (s.t === "text") expect(s.y).toBeLessThan(A7.h - 3);
      else {
        const w = s.t === "qr" ? s.size : s.w;
        const h = s.t === "qr" ? s.size : s.h;
        expect(s.x).toBeGreaterThanOrEqual(0);
        expect(s.y).toBeGreaterThanOrEqual(0);
        expect(s.x + w).toBeLessThanOrEqual(A7.w + 1e-9);
        expect(s.y + h).toBeLessThanOrEqual(A7.h + 1e-9);
      }
    }
  });

  it("escapes anything unsafe in the logo path", () => {
    expect(stickerSvg(stickerShapes(feedbackUrl()), '/x"><script>')).not.toContain("<script>");
  });

  it("is a one-page vector PDF, exactly A7", async () => {
    const pdf = new Uint8Array(await stickerPdf(stickerShapes(feedbackUrl("a1b2c3d4e5f6")), new Uint8Array(logoPng)));
    const text = new TextDecoder("latin1").decode(pdf);
    expect(text.startsWith("%PDF-")).toBe(true);
    const box = text.match(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/)!;
    expect(Number(box[1]) * (25.4 / 72)).toBeCloseTo(74, 2); // points to mm
    expect(Number(box[2]) * (25.4 / 72)).toBeCloseTo(105, 2);
    expect((text.match(/\/Type \/Page\b/g) ?? []).length).toBe(1);
  });
});

describe("QR matrix", () => {
  it("is square with the three finder corners", () => {
    const m = qrMatrix(feedbackUrl("a1b2c3d4e5f6"));
    expect(m.every((r) => r.length === m.length)).toBe(true);
    expect(m.length).toBeLessThanOrEqual(41); // up to version 6: keeps modules large
    for (const [r, c] of [[0, 0], [0, m.length - 1], [m.length - 1, 0]]) expect(m[r][c]).toBe(true);
  });
});
