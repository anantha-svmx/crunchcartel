// The package sticker: A7 (74 × 105 mm), a QR code linking to eatcrunchcartel.com/feedback?o=<order code>.
// The design is a short list of shapes in millimetres (`stickerShapes`), drawn two ways from the SAME
// list: as SVG (owner screen preview and printing) and as a vector PDF (print shop / label printer).
// Plain ASCII text only: the PDF's built-in font has no rupee sign or curly quotes.

import qrcode from "qrcode-generator";
import { site } from "../site";

export const A7 = { w: 74, h: 105 } as const; // mm
const BG = "#0D0D0D";
const ACCENT = "#E8B04A";
const INK = "#F5F5F0";
const MUTED = "#A3A39B";
const FONT = "Helvetica, Arial, sans-serif";
const PT = 25.4 / 72; // 1 point in mm

export type Shape =
  | { t: "rect"; x: number; y: number; w: number; h: number; r?: number; fill: string }
  | { t: "text"; x: number; y: number; text: string; pt: number; bold?: boolean; fill: string }
  | { t: "image"; x: number; y: number; w: number; h: number }
  | { t: "qr"; x: number; y: number; size: number; dark: boolean[][]; fill: string };

/** The link inside the QR. No code = the generic sticker (feedback still works, just not tied to an order). */
export function feedbackUrl(code?: string | null): string {
  return `${site.url}/feedback${code ? `?o=${encodeURIComponent(code)}` : ""}`;
}

/** The QR matrix. Error correction M (15%) survives scuffs and fingerprints; the sticker is large enough that no higher level is needed. */
export function qrMatrix(text: string): boolean[][] {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => qr.isDark(r, c)));
}

export const LOGO_ASPECT = 589 / 640; // public/logo.png: height / width

/**
 * The sticker, back to front. Layout (mm): logo 6-32, headline 40-49, white QR card 52-92 (QR 32 mm with a
 * 4 mm quiet zone, bigger than the 4-module minimum), call to action 96, address 99.6.
 */
export function stickerShapes(url: string): Shape[] {
  const { w, h } = A7;
  const logoW = 28;
  const card = 40;
  const qrSize = 32;
  return [
    { t: "rect", x: 0, y: 0, w, h, fill: BG },
    // Thin accent frame, 3 mm in.
    { t: "rect", x: 3, y: 3, w: w - 6, h: h - 6, r: 3.5, fill: ACCENT },
    { t: "rect", x: 3.4, y: 3.4, w: w - 6.8, h: h - 6.8, r: 3.1, fill: BG },
    { t: "image", x: (w - logoW) / 2, y: 6.5, w: logoW, h: logoW * LOGO_ASPECT },
    { t: "text", x: w / 2, y: 40, text: "How was your", pt: 14, bold: true, fill: INK },
    { t: "text", x: w / 2, y: 48.5, text: "crunch?", pt: 24, bold: true, fill: ACCENT },
    { t: "rect", x: (w - card) / 2, y: 52, w: card, h: card, r: 3, fill: "#FFFFFF" },
    { t: "qr", x: (w - qrSize) / 2, y: 52 + (card - qrSize) / 2, size: qrSize, dark: qrMatrix(url), fill: BG },
    { t: "text", x: w / 2, y: 96.3, text: "Rate in 30 seconds. Get a coupon.", pt: 7, bold: true, fill: INK },
    { t: "text", x: w / 2, y: 99.6, text: `${site.url.replace("https://", "")}/feedback`, pt: 6, fill: MUTED },
  ];
}

// ── Row runs: adjacent dark modules in a row drawn as one bar ──

function runs(dark: boolean[][]): { row: number; col: number; len: number }[] {
  const out: { row: number; col: number; len: number }[] = [];
  dark.forEach((cells, row) => {
    for (let c = 0; c < cells.length; c++) {
      if (!cells[c]) continue;
      let len = 1;
      while (cells[c + len]) len++;
      out.push({ row, col: c, len });
      c += len;
    }
  });
  return out;
}

const f = (n: number) => String(Math.round(n * 1000) / 1000);
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

// ── SVG ──

/** @param logoHref  where the logo is: "/logo.png" on the website, or a data: URI for a standalone file */
export function stickerSvg(shapes: Shape[], logoHref: string): string {
  const body = shapes
    .map((s) => {
      switch (s.t) {
        case "rect":
          return `<rect x="${f(s.x)}" y="${f(s.y)}" width="${f(s.w)}" height="${f(s.h)}"${s.r ? ` rx="${f(s.r)}"` : ""} fill="${s.fill}"/>`;
        case "text":
          return `<text x="${f(s.x)}" y="${f(s.y)}" font-family="${FONT}" font-size="${f(s.pt * PT)}" font-weight="${s.bold ? 700 : 400}" fill="${s.fill}" text-anchor="middle">${esc(s.text)}</text>`;
        case "image":
          return `<image x="${f(s.x)}" y="${f(s.y)}" width="${f(s.w)}" height="${f(s.h)}" href="${esc(logoHref)}" xlink:href="${esc(logoHref)}"/>`;
        case "qr": {
          const m = s.size / s.dark.length;
          const d = runs(s.dark)
            .map((r) => `M${f(s.x + r.col * m)} ${f(s.y + r.row * m)}h${f(r.len * m)}v${f(m)}h${f(-r.len * m)}z`)
            .join("");
          return `<path d="${d}" fill="${s.fill}" shape-rendering="crispEdges"/>`;
        }
      }
    })
    .join("\n  ");
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${A7.w}mm" height="${A7.h}mm" viewBox="0 0 ${A7.w} ${A7.h}">\n  ${body}\n</svg>\n`;
}

// ── PDF ──

/** A one-page vector PDF, exactly A7. */
export async function stickerPdf(shapes: Shape[], logoPng: Uint8Array): Promise<ArrayBuffer> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: [A7.w, A7.h], orientation: "portrait", compress: true });
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
  for (const s of shapes) {
    switch (s.t) {
      case "rect":
        doc.setFillColor(...rgb(s.fill));
        if (s.r) doc.roundedRect(s.x, s.y, s.w, s.h, s.r, s.r, "F");
        else doc.rect(s.x, s.y, s.w, s.h, "F");
        break;
      case "text":
        doc.setTextColor(...rgb(s.fill)).setFont("helvetica", s.bold ? "bold" : "normal").setFontSize(s.pt);
        doc.text(s.text, s.x, s.y, { align: "center" });
        break;
      case "image":
        doc.addImage(logoPng, "PNG", s.x, s.y, s.w, s.h);
        break;
      case "qr": {
        doc.setFillColor(...rgb(s.fill));
        const m = s.size / s.dark.length;
        // A hair of overlap so no viewer shows seams between bars.
        for (const r of runs(s.dark)) doc.rect(s.x + r.col * m, s.y + r.row * m, r.len * m + 0.02, m + 0.02, "F");
        break;
      }
    }
  }
  return doc.output("arraybuffer");
}
