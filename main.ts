// THE WORLD TODAY — Sunday 29 November 2026
// A program-drawn newspaper front page summing up the day's world news.
// Pure Node 22 stdlib: hand-written PNG encoder, canvas and 5x7 bitmap font.
// Deterministic: no clock, no randomness, no network, no file reads.
// Writes entry.png into MAKEFUN_OUTPUT_DIR (default "out").
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";

// ---------------- CRC32 + PNG ----------------
const CRC_TABLE: Uint32Array = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, "ascii"), data])), 8 + data.length);
  return out;
}

function encodePNG(w: number, h: number, rgba: Buffer): Buffer {
  const raw = Buffer.alloc(h * (1 + w * 4));
  for (let y = 0; y < h; y++) {
    raw[y * (1 + w * 4)] = 0;
    rgba.copy(raw, y * (1 + w * 4) + 1, y * w * 4, (y + 1) * w * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------- Canvas ----------------
type RGB = [number, number, number];
const INK: RGB = [20, 20, 20];
const PAPER: RGB = [246, 241, 230];
const RED: RGB = [180, 35, 24];
const NAVY: RGB = [31, 56, 100];
const GREY: RGB = [85, 85, 85];

class Canvas {
  readonly w: number;
  readonly h: number;
  readonly buf: Buffer;
  constructor(w: number, h: number, bg: RGB) {
    this.w = w;
    this.h = h;
    this.buf = Buffer.alloc(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      this.buf[i * 4] = bg[0];
      this.buf[i * 4 + 1] = bg[1];
      this.buf[i * 4 + 2] = bg[2];
      this.buf[i * 4 + 3] = 255;
    }
  }
  set(x: number, y: number, c: RGB): void {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 4;
    this.buf[i] = c[0];
    this.buf[i + 1] = c[1];
    this.buf[i + 2] = c[2];
  }
  fillRect(x: number, y: number, w: number, h: number, c: RGB): void {
    const x0 = Math.max(0, Math.floor(x));
    const y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(this.w, Math.ceil(x + w));
    const y1 = Math.min(this.h, Math.ceil(y + h));
    for (let yy = y0; yy < y1; yy++) {
      for (let xx = x0; xx < x1; xx++) this.set(xx, yy, c);
    }
  }
  strokeRect(x: number, y: number, w: number, h: number, t: number, c: RGB): void {
    this.fillRect(x, y, w, t, c);
    this.fillRect(x, y + h - t, w, t, c);
    this.fillRect(x, y, t, h, c);
    this.fillRect(x + w - t, y, t, h, c);
  }
  line(x0: number, y0: number, x1: number, y1: number, c: RGB, t = 1): void {
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    let x = x0;
    let y = y0;
    for (;;) {
      this.fillRect(x - Math.floor(t / 2), y - Math.floor(t / 2), t, t, c);
      if (x === x1 && y === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x += sx; }
      if (e2 <= dx) { err += dx; y += sy; }
    }
  }
  fillCircle(cx: number, cy: number, r: number, c: RGB): void {
    for (let y = -r; y <= r; y++) {
      const w = Math.floor(Math.sqrt(r * r - y * y));
      this.fillRect(cx - w, cy + y, 2 * w + 1, 1, c);
    }
  }
  poly(pts: Array<[number, number]>, c: RGB): void {
    let minY = Infinity;
    let maxY = -Infinity;
    for (const [, y] of pts) {
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
    for (let y = Math.ceil(minY); y <= Math.floor(maxY); y++) {
      const xs: number[] = [];
      for (let i = 0; i < pts.length; i++) {
        const [x0, y0] = pts[i];
        const [x1, y1] = pts[(i + 1) % pts.length];
        if ((y0 <= y && y1 > y) || (y1 <= y && y0 > y)) {
          xs.push(x0 + ((y - y0) * (x1 - x0)) / (y1 - y0));
        }
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const xa = Math.ceil(xs[k]);
        const xb = Math.floor(xs[k + 1]);
        if (xb >= xa) this.fillRect(xa, y, xb - xa + 1, 1, c);
      }
    }
  }
}

// ---------------- 5x7 bitmap font (own design) ----------------
const FONT: Record<string, string[]> = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01110", "10001", "10000", "10111", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
  J: ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  "3": ["11111", "00010", "00100", "00010", "00001", "10001", "01110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
  ",": ["00000", "00000", "00000", "00000", "01100", "00100", "01000"],
  ":": ["00000", "01100", "01100", "00000", "01100", "01100", "00000"],
  ";": ["00000", "01100", "01100", "00000", "01100", "00100", "01000"],
  "'": ["00100", "00100", "01000", "00000", "00000", "00000", "00000"],
  "-": ["00000", "00000", "00000", "01110", "00000", "00000", "00000"],
  "(": ["00010", "00100", "01000", "01000", "01000", "00100", "00010"],
  ")": ["01000", "00100", "00010", "00010", "00010", "00100", "01000"],
  "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
  "%": ["11001", "11010", "00010", "00100", "01000", "01011", "10011"],
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
  "?": ["01110", "10001", "00001", "00010", "00100", "00000", "00100"],
  "\u2022": ["00000", "00000", "01100", "01100", "01100", "00000", "00000"],
};

function textWidth(s: string, scale: number): number {
  return s.length * 6 * scale - scale;
}

function drawText(
  cv: Canvas,
  s: string,
  x: number,
  y: number,
  scale: number,
  color: RGB,
  align: "left" | "center" | "right" = "left",
): void {
  const w = textWidth(s, scale);
  let x0 = x;
  if (align === "center") x0 = x - Math.floor(w / 2);
  if (align === "right") x0 = x - w;
  for (let i = 0; i < s.length; i++) {
    const g = FONT[s[i]] ?? FONT[" "];
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 5; c++) {
        if (g[r][c] === "1") {
          cv.fillRect(x0 + i * 6 * scale + c * scale, y + r * scale, scale, scale, color);
        }
      }
    }
  }
}

// ---------------- drawing helpers ----------------
function drawBallot(cv: Canvas, x: number, y: number): void {
  // a tilted white ballot paper, 56x38, with a red tick and a yellow stripe
  const pts: Array<[number, number]> = [
    [x, y],
    [x + 50, y + 6],
    [x + 44, y + 38],
    [x - 6, y + 32],
  ];
  cv.poly(pts, [255, 255, 255]);
  cv.line(x + 2, y + 6, x + 48, y + 12, [180, 180, 180], 1);
  cv.line(x - 4, y + 30, x + 42, y + 36, [180, 180, 180], 1);
  cv.fillRect(x + 4, y + 12, 40, 5, [241, 191, 0]);
  cv.line(x + 12, y + 26, x + 17, y + 32, RED, 2);
  cv.line(x + 17, y + 32, x + 30, y + 16, RED, 2);
}

function drawVoter(cv: Canvas, cx: number, baseY: number, shirt: RGB, lift: number): void {
  const top = baseY - 66 + lift;
  cv.fillCircle(cx, top + 10, 11, [232, 184, 138]); // head
  cv.fillRect(cx - 11, top + 1, 22, 8, [60, 48, 40]); // hair
  cv.fillRect(cx - 14, top + 24, 28, 30, shirt); // body
  cv.fillRect(cx - 12, top + 54, 9, 14, [50, 50, 50]); // legs
  cv.fillRect(cx + 3, top + 54, 9, 14, [50, 50, 50]);
}

function drawDrone(cv: Canvas, cx: number, cy: number): void {
  const dark: RGB = [51, 51, 51];
  cv.line(cx - 16, cy - 8, cx + 16, cy + 8, dark, 2);
  cv.line(cx - 16, cy + 8, cx + 16, cy - 8, dark, 2);
  cv.fillCircle(cx - 18, cy - 10, 3, dark);
  cv.fillCircle(cx + 18, cy - 10, 3, dark);
  cv.fillCircle(cx - 18, cy + 10, 3, dark);
  cv.fillCircle(cx + 18, cy + 10, 3, dark);
  cv.fillRect(cx - 9, cy - 4, 18, 8, dark);
  cv.fillCircle(cx, cy + 8, 3, RED);
}

function drawStarburst(cv: Canvas, cx: number, cy: number, rOut: number, rIn: number, c: RGB): void {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < 24; i++) {
    const a = (i * Math.PI) / 12 - Math.PI / 2;
    const r = i % 2 === 0 ? rOut : rIn;
    pts.push([Math.round(cx + r * Math.cos(a)), Math.round(cy + r * Math.sin(a))]);
  }
  cv.poly(pts, c);
}

// ---------------- the front page ----------------
function drawFrontPage(): Canvas {
  const cv = new Canvas(1024, 1024, PAPER);
  const WHITE: RGB = [255, 255, 255];
  const SKY: RGB = [215, 230, 242];
  const SPAN_YELLOW: RGB = [241, 191, 0];
  const SPAN_RED: RGB = [200, 40, 30];

  // frame
  cv.strokeRect(16, 16, 992, 992, 3, INK);
  cv.strokeRect(22, 22, 980, 980, 1, INK);

  // masthead
  drawText(cv, "THE WORLD TODAY", 512, 40, 7, INK, "center");
  cv.fillRect(28, 98, 968, 3, RED);
  cv.fillRect(28, 104, 968, 1, INK);
  drawText(cv, "SUNDAY 29 NOVEMBER 2026", 512, 112, 3, INK, "center");

  // ---------- hero: Spain votes ----------
  const HX = 28;
  const HY = 146;
  const HW = 968;
  const HH = 306;
  cv.fillRect(HX + 2, HY + 2, HW - 4, HH - 4, SKY);
  cv.strokeRect(HX, HY, HW, HH, 2, INK);
  // sun
  cv.fillCircle(905, 205, 30, [242, 201, 76]);
  // clouds
  const CLOUD: RGB = [255, 255, 255];
  cv.fillCircle(300, 182, 18, CLOUD);
  cv.fillCircle(324, 172, 22, CLOUD);
  cv.fillCircle(348, 184, 16, CLOUD);
  cv.fillCircle(690, 172, 16, CLOUD);
  cv.fillCircle(712, 162, 20, CLOUD);
  cv.fillCircle(736, 174, 15, CLOUD);
  // Spanish flag on a pole
  cv.fillRect(94, 200, 6, 210, [58, 58, 58]);
  cv.fillRect(102, 200, 128, 24, SPAN_RED);
  cv.fillRect(102, 224, 128, 24, SPAN_YELLOW);
  cv.fillRect(102, 248, 128, 24, SPAN_RED);
  // ground
  cv.fillRect(HX + 2, 410, HW - 4, 40, [183, 194, 203]);
  // falling ballots
  drawBallot(cv, 430, 168);
  drawBallot(cv, 520, 158);
  drawBallot(cv, 596, 180);
  drawBallot(cv, 352, 190);
  // ballot box
  cv.poly([[392, 238], [632, 238], [620, 262], [404, 262]], [122, 31, 22]); // lid
  cv.fillRect(472, 242, 80, 8, [17, 17, 17]); // slot
  cv.fillRect(404, 262, 216, 148, SPAN_RED); // body
  cv.fillRect(404, 318, 216, 26, SPAN_YELLOW); // band
  cv.fillRect(436, 340, 152, 56, WHITE); // label
  cv.strokeRect(436, 340, 152, 56, 2, RED);
  drawText(cv, "VOTE", 512, 358, 3, INK, "center");
  // voters queuing on the right
  drawVoter(cv, 720, 410, [46, 94, 140], 0);
  drawVoter(cv, 790, 410, [122, 74, 43], -6);
  drawVoter(cv, 860, 410, [63, 107, 79], 0);
  drawVoter(cv, 930, 410, [107, 63, 107], -4);
  // caption strip
  cv.fillRect(HX + 2, 418, HW - 4, 32, NAVY);
  drawText(cv, "SPAIN VOTES TODAY", 512, 426, 3, WHITE, "center");

  // ---------- data bar ----------
  cv.fillRect(28, 462, 968, 38, RED);
  drawText(
    cv,
    "38.6M VOTERS  \u2022  350 SEATS  \u2022  176 TO WIN  \u2022  POLLS 09:00-20:00",
    512, 474, 2, WHITE, "center",
  );

  // ---------- headline ----------
  drawText(cv, "SPAIN VOTES IN SNAP ELECTION", 512, 516, 4, INK, "center");
  drawText(cv, "COULD END SANCHEZ'S 8-YEAR RULE", 512, 550, 4, INK, "center");
  drawText(
    cv,
    "POLLS PUT THE CONSERVATIVE PP FIRST; PP AND VOX PROJECTED AT 190-203 SEATS.",
    512, 592, 2, INK, "center",
  );
  cv.fillRect(28, 622, 968, 2, INK);

  // ---------- middle columns ----------
  cv.fillRect(512, 640, 1, 216, [153, 153, 153]);

  // left: Taiwan
  drawText(cv, "TAIWAN", 28, 640, 3, RED);
  const seatColors: RGB[] = [];
  for (let i = 0; i < 11; i++) seatColors.push([37, 99, 235]);
  for (let i = 0; i < 10; i++) seatColors.push([22, 163, 74]);
  seatColors.push([156, 163, 175]);
  for (let i = 0; i < 22; i++) {
    cv.fillRect(28 + i * 21, 670, 18, 18, seatColors[i]);
  }
  cv.fillRect(28, 700, 12, 12, [37, 99, 235]);
  drawText(cv, "KMT 11", 46, 700, 2, INK);
  cv.fillRect(124, 700, 12, 12, [22, 163, 74]);
  drawText(cv, "DPP 10", 142, 700, 2, INK);
  cv.fillRect(220, 700, 12, 12, [156, 163, 175]);
  drawText(cv, "IND 1", 238, 700, 2, INK);
  drawText(cv, "KMT HOLDS 11 OF 22", 28, 726, 3, INK);
  drawText(cv, "MAYOR POSTS IN TAIWAN", 28, 752, 3, INK);
  drawText(cv, "DPP DOUBLES ITS HAUL FROM 5 TO 10", 28, 782, 2, INK);
  drawText(cv, "AND FLIPS TAICHUNG; CHIANG WAN-AN", 28, 798, 2, INK);
  drawText(cv, "IS RE-ELECTED IN TAIPEI.", 28, 814, 2, INK);

  // right: Afghanistan
  drawText(cv, "AFGHANISTAN", 524, 640, 3, RED);
  drawStarburst(cv, 910, 690, 26, 12, [224, 120, 64]);
  cv.fillRect(520, 668, 280, 8, [122, 92, 46]); // roof band
  cv.fillRect(524, 676, 272, 38, [217, 201, 160]); // school walls
  cv.fillRect(544, 686, 18, 14, [51, 80, 107]);
  cv.fillRect(620, 686, 18, 14, [51, 80, 107]);
  cv.fillRect(700, 686, 18, 14, [51, 80, 107]);
  cv.fillRect(756, 686, 18, 14, [51, 80, 107]);
  cv.fillRect(660, 694, 16, 20, [91, 70, 50]); // door
  cv.line(724, 676, 732, 690, RED, 2);
  cv.line(732, 690, 726, 702, RED, 2);
  cv.line(726, 702, 734, 714, RED, 2);
  drawText(cv, "SCHOOL BLAST KILLS 10,", 524, 726, 3, INK);
  drawText(cv, "110 WOUNDED IN KUNAR", 524, 752, 3, INK);
  drawText(cv, "MOST OF THE WOUNDED ARE CHILDREN;", 524, 782, 2, INK);
  drawText(cv, "OFFICIALS BLAME A MINING-EXPLOSIVES", 524, 798, 2, INK);
  drawText(cv, "DEPOT BLAST IN ASADABAD.", 524, 814, 2, INK);

  // ---------- Ukraine strip ----------
  cv.fillRect(28, 868, 968, 72, [239, 233, 218]);
  cv.fillRect(28, 868, 10, 72, RED);
  drawDrone(cv, 80, 896);
  drawDrone(cv, 130, 884);
  drawDrone(cv, 180, 900);
  drawText(cv, "UKRAINE: 10 KILLED IN DRONE STRIKES", 230, 876, 3, INK);
  drawText(cv, "RUSSIA SAYS IT DOWNED 1,246 UKRAINIAN", 230, 906, 2, INK);
  drawText(cv, "DRONES OVERNIGHT, A NEAR RECORD.", 230, 922, 2, INK);

  // ---------- footer ----------
  cv.fillRect(28, 950, 968, 2, INK);
  drawText(
    cv,
    "KENYA: CULT LEADER GUILTY OVER 123 DEATHS  \u2022  WALL ST: BEST WEEK IN OVER A YEAR",
    512, 960, 2, INK, "center",
  );
  drawText(
    cv,
    "SOURCES: AP, REUTERS, CNA, EURONEWS - SUNDAY 29 NOVEMBER 2026",
    512, 984, 2, GREY, "center",
  );

  return cv;
}

// ---------------- main ----------------
const outDir = process.env.MAKEFUN_OUTPUT_DIR || "out";
mkdirSync(outDir, { recursive: true });
const png = encodePNG(1024, 1024, drawFrontPage().buf);
writeFileSync(join(outDir, "entry.png"), png);
