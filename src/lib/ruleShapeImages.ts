// The small pictures that the map needs for a RAD rule: markers of points, stripes for areas, arrow heads. They are drawn
// here on a canvas, so that their colours come from the one table in `ruleShapes`.

import { LEGEND, LEGEND_KEYS, type LegendKey } from "@/lib/ruleShapes";

type Picture = { id: string; width: number; height: number; data: Uint8ClampedArray };

const RATIO = 2; // drawn at twice the size, for sharp edges on dense screens
const MARK = 22;
const TILE = 12;
const ARROW = 16;
const DARK = "#0f172a";
/** Looks that connect points of a route, so they need an arrow head. */
const LINKED: LegendKey[] = ["banned", "only", "compulsory", "via", "except"];

export const SHAPE_PIXEL_RATIO = RATIO;

export function stripesId(key: LegendKey): string {
  return `rad-stripes-${key}`;
}

export function arrowId(key: LegendKey): string {
  return `rad-arrow-${key}`;
}

function canvas(width: number, height: number): CanvasRenderingContext2D | null {
  const element = document.createElement("canvas");
  element.width = width * RATIO;
  element.height = height * RATIO;
  const context = element.getContext("2d");
  context?.scale(RATIO, RATIO);
  return context;
}

function picture(id: string, context: CanvasRenderingContext2D): Picture {
  const { width, height } = context.canvas;
  return { id, width, height, data: context.getImageData(0, 0, width, height).data };
}

/** Stripes that go on without a seam when the tile is repeated; crossed for what is closed. */
function hatch(context: CanvasRenderingContext2D, size: number, color: string, crossed: boolean, width: number) {
  context.strokeStyle = color;
  context.lineWidth = width;
  context.lineCap = "square";
  for (const shift of [-size, 0, size]) {
    context.beginPath();
    context.moveTo(shift, size);
    context.lineTo(shift + size, 0);
    context.stroke();
    if (!crossed) continue;
    context.beginPath();
    context.moveTo(shift, 0);
    context.lineTo(shift + size, size);
    context.stroke();
  }
}

function outline(context: CanvasRenderingContext2D, square: boolean, inset: number) {
  const size = MARK - 2 * inset;
  context.beginPath();
  if (square) context.roundRect(inset, inset, size, size, 3);
  else context.arc(MARK / 2, MARK / 2, size / 2, 0, 2 * Math.PI);
}

/** One marker: a disc for a point, a square for an aerodrome. */
function marker(key: LegendKey, square: boolean, letter: string): CanvasRenderingContext2D | null {
  const context = canvas(MARK, MARK);
  if (!context) return null;
  const { color } = LEGEND[key];
  const striped = key === "banned" || key === "only";
  const hollow = key === "via" || key === "except" || key === "area";
  // a dark edge keeps the marker apart from the lines under it
  outline(context, square, 1);
  context.fillStyle = DARK;
  context.fill();
  outline(context, square, 2.5);
  context.fillStyle = striped || hollow ? DARK : color;
  context.fill();
  if (striped) {
    context.save();
    outline(context, square, 2.5);
    context.clip();
    hatch(context, 5.5, color, key === "banned", 1.6);
    context.restore();
  }
  outline(context, square, 3.4);
  context.strokeStyle = color;
  context.lineWidth = key === "compulsory" ? 1 : 2;
  context.stroke();
  if (key === "compulsory") {
    // a ring inside the disc: the sign for "must"
    outline(context, square, 6);
    context.strokeStyle = "#ffffff";
    context.lineWidth = 1.6;
    context.stroke();
  }
  if (hollow) {
    context.beginPath();
    context.arc(MARK / 2, MARK / 2, 2.2, 0, 2 * Math.PI);
    context.fillStyle = color;
    context.fill();
  }
  if (letter) {
    context.fillStyle = "#ffffff";
    context.font = `700 ${letter.length > 1 ? 8 : 10.5}px ui-sans-serif, system-ui, "Segoe UI", sans-serif`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(letter, MARK / 2, MARK / 2 + 0.6);
  }
  return context;
}

/** Every picture of the rule layers. Empty where there is no canvas (tests, an old browser). */
export function shapePictures(): Picture[] {
  if (typeof document === "undefined") return [];
  const out: Picture[] = [];
  const add = (id: string, context: CanvasRenderingContext2D | null) => {
    if (context) out.push(picture(id, context));
  };
  for (const key of LEGEND_KEYS) {
    const { color, letter, fill } = LEGEND[key];
    const letters = key === "connecting" ? ["A", "D", "AD"] : [letter];
    for (const text of letters) {
      const end = key === "connecting" ? `-${text}` : "";
      add(`rad-mark-${key}-pt${end}`, marker(key, false, text));
      add(`rad-mark-${key}-ad${end}`, marker(key, true, text));
    }
    if (fill === "cross" || fill === "stripe") {
      const tile = canvas(TILE, TILE);
      if (tile) hatch(tile, TILE, color, fill === "cross", 1.4);
      add(stripesId(key), tile);
    }
  }
  for (const key of LINKED) {
    const context = canvas(ARROW, ARROW);
    if (context) {
      // points along the line, which runs to the right of the picture
      context.beginPath();
      context.moveTo(ARROW - 1.5, ARROW / 2);
      context.lineTo(3, 2.5);
      context.lineTo(6, ARROW / 2);
      context.lineTo(3, ARROW - 2.5);
      context.closePath();
      context.fillStyle = LEGEND[key].color;
      context.strokeStyle = DARK;
      context.lineWidth = 1.2;
      context.lineJoin = "round";
      context.fill();
      context.stroke();
    }
    add(arrowId(key), context);
  }
  return out;
}
