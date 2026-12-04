// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// The picture of every hat, pet and suit pattern, drawn with the canvas, in the game's inked
// style (a dark outline and flat colour). This is the art the game ships with. A player's
// browser uses it unless a painted picture is listed in assets/ui/cosmetics/manifest.json (see
// CosmeticManifest.ts), so painted art can be dropped in later with no change to the code.

/** The 2D canvas a picture is drawn on. */
export type Pen = CanvasRenderingContext2D;

/** The dark colour of every outline. */
export const INK = '#1b1730';

/** How thick an outline is, in picture pixels. */
const LINE = 7;

/**
 * Every picture is drawn this many times larger than its design size and shown scaled down, so
 * the outlines stay clean (the browser averages 2 by 2 pixels instead of stretching them).
 */
export const ART_RESOLUTION = 2;

/** A hat is designed on a square of this many picture pixels. */
export const HAT_SIZE = 256;

/** The row of a hat picture where the hat meets the head: its lower edge. */
export const HAT_BASE_Y = 226;

/** How a hat is fitted to the helmet. */
export interface HatFit {
  /** The width of the part of the hat that goes over the head, in design pixels */
  readonly fitWidth: number;
  /** How far the hat is moved down from its lower edge, in design pixels (negative: up) */
  readonly dy: number;
  /** The highest row of the hat's drawing, in design pixels (names leave this much room) */
  readonly topY: number;
  /** True for a hat worn over the whole helmet (the pumpkin): the antenna is not drawn */
  readonly hidesAntenna?: boolean;
}

/**
 * How each hat is fitted: its head-covering width is scaled to the helmet's width. Every hat
 * sits down on the dome so its edges meet the helmet's outline (it wraps the head instead of
 * resting on top); the brimmed hats also put the back of the brim behind it (see hatWrap).
 * topY is measured from
 * the painted pictures in assets/ui/cosmetics/hats.
 */
export const hatFit: Readonly<Record<string, HatFit>> = {
  witch: { fitWidth: 140, dy: 22, topY: 36 },
  pumpkin: { fitWidth: 150, dy: 118, topY: 89, hidesAntenna: true },
  crown: { fitWidth: 186, dy: 72, topY: 70 },
  beanie: { fitWidth: 196, dy: 70, topY: 49 },
  catears: { fitWidth: 158, dy: 56, topY: 88 },
  halo: { fitWidth: 150, dy: 78, topY: 113 },
  chef: { fitWidth: 130, dy: 40, topY: 51 },
  cowboy: { fitWidth: 148, dy: 22, topY: 105 },
  tophat: { fitWidth: 142, dy: 24, topY: 69 },
  headphones: { fitWidth: 162, dy: 104, topY: 73 },
  sprout: { fitWidth: 190, dy: 16, topY: 103 },
  party: { fitWidth: 146, dy: 4, topY: 70 },
};

/**
 * The part of a hat that is behind the helmet, so the hat wraps around the head instead of lying
 * on it like a sticker: the rows from `fromY` to `toY` (design pixels), except the middle
 * `gap` pixels either side of the centre line. For a brimmed hat that is the back half of the
 * brim either side of the crown; for the halo the back half of the ring (the antenna goes through
 * it).
 */
export interface HatWrap {
  readonly fromY: number;
  readonly toY: number;
  readonly gap: number;
}

/** The hats that wrap around the head, and which part of each goes behind it. */
export const hatWrap: Readonly<Record<string, HatWrap>> = {
  witch: { fromY: 188, toY: 216, gap: 60 },
  tophat: { fromY: 200, toY: 222, gap: 61 },
  cowboy: { fromY: 188, toY: 206, gap: 67 },
  halo: { fromY: 100, toY: 159, gap: 0 },
};

/**
 * @param x a column of a hat picture, in design pixels
 * @param y a row of a hat picture, in design pixels
 * @param wrap the hat's wrap rule
 * @returns true if that point of the hat is drawn behind the helmet
 */
export function isBehindHead(x: number, y: number, wrap: HatWrap): boolean {
  const outsideGap = wrap.gap === 0 || Math.abs(x - HAT_SIZE / 2) > wrap.gap;
  return y >= wrap.fromY && y <= wrap.toY && outsideGap;
}

/** A pet is drawn on a square of this many picture pixels. */
export const PET_SIZE = 160;

/** The row of a pet picture where it stands on the floor. */
export const PET_GROUND_Y = 150;

/** Fills the path just built, then outlines it. */
function inked(pen: Pen, fill: string, width = LINE): void {
  pen.fillStyle = fill;
  pen.fill();
  pen.lineWidth = width;
  pen.strokeStyle = INK;
  pen.lineJoin = 'round';
  pen.lineCap = 'round';
  pen.stroke();
}

/** Starts a new path with a polygon from a list of corners. */
function polygon(pen: Pen, corners: ReadonlyArray<readonly [number, number]>): void {
  pen.beginPath();
  corners.forEach(([x, y], index) => (index === 0 ? pen.moveTo(x, y) : pen.lineTo(x, y)));
  pen.closePath();
}

/** Starts a new path with an ellipse. */
function oval(pen: Pen, x: number, y: number, rx: number, ry: number): void {
  pen.beginPath();
  pen.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
}

/** A plain filled ellipse with no outline, for eyes and small marks. */
function dot(pen: Pen, x: number, y: number, rx: number, ry: number, fill: string): void {
  oval(pen, x, y, rx, ry);
  pen.fillStyle = fill;
  pen.fill();
}

/** A heavy line along a curve, with an outline under it. */
function stroke(pen: Pen, colour: string, width: number, build: () => void): void {
  pen.lineCap = 'round';
  pen.lineJoin = 'round';
  [
    [INK, width + LINE],
    [colour, width],
  ].forEach(([style, lineWidth]) => {
    pen.beginPath();
    build();
    pen.strokeStyle = style as string;
    pen.lineWidth = lineWidth as number;
    pen.stroke();
  });
}

/** One hat's drawing, on a HAT_SIZE square with its lower edge at HAT_BASE_Y. */
type HatDrawing = (pen: Pen) => void;

const hatDrawings: Readonly<Record<string, HatDrawing>> = {
  witch: pen => {
    oval(pen, 128, 214, 86, 20);
    inked(pen, '#3a2a66');
    pen.beginPath();
    pen.moveTo(72, 210);
    pen.bezierCurveTo(88, 140, 118, 92, 164, 28);
    pen.bezierCurveTo(166, 100, 176, 160, 186, 210);
    pen.closePath();
    inked(pen, '#4a357f');
    polygon(pen, [
      [78, 198],
      [182, 198],
      [180, 176],
      [84, 176],
    ]);
    inked(pen, '#e8a317', 6);
    polygon(pen, [
      [114, 200],
      [142, 200],
      [142, 174],
      [114, 174],
    ]);
    inked(pen, '#fff0a8', 5);
  },
  pumpkin: pen => {
    oval(pen, 128, 172, 90, 58);
    inked(pen, '#f08a24');
    [-46, 0, 46].forEach(dx => {
      pen.beginPath();
      pen.moveTo(128 + dx, 118);
      pen.quadraticCurveTo(128 + dx * 1.5, 172, 128 + dx, 226);
      pen.strokeStyle = INK;
      pen.lineWidth = 4;
      pen.stroke();
    });
    polygon(pen, [
      [112, 120],
      [144, 120],
      [140, 92],
      [118, 92],
    ]);
    inked(pen, '#4f8a2a');
    polygon(pen, [
      [88, 150],
      [112, 150],
      [100, 172],
    ]);
    inked(pen, INK, 2);
    polygon(pen, [
      [144, 150],
      [168, 150],
      [156, 172],
    ]);
    inked(pen, INK, 2);
    polygon(pen, [
      [92, 192],
      [108, 202],
      [122, 192],
      [136, 202],
      [150, 192],
      [166, 190],
      [150, 214],
      [108, 214],
    ]);
    inked(pen, '#ffd23f', 3);
  },
  crown: pen => {
    polygon(pen, [
      [38, 226],
      [38, 118],
      [84, 160],
      [128, 96],
      [172, 160],
      [218, 118],
      [218, 226],
    ]);
    inked(pen, '#f6c21a');
    polygon(pen, [
      [38, 226],
      [218, 226],
      [218, 192],
      [38, 192],
    ]);
    inked(pen, '#e0a406', 6);
    dot(pen, 128, 150, 11, 11, '#e23b3b');
    dot(pen, 70, 168, 8, 8, '#3bb3e2');
    dot(pen, 186, 168, 8, 8, '#3bb3e2');
  },
  beanie: pen => {
    pen.beginPath();
    pen.moveTo(40, 214);
    pen.bezierCurveTo(40, 96, 216, 96, 216, 214);
    pen.closePath();
    inked(pen, '#d94141');
    polygon(pen, [
      [32, 226],
      [224, 226],
      [224, 190],
      [32, 190],
    ]);
    inked(pen, '#f2e9d8');
    [64, 96, 128, 160, 192].forEach(x => {
      pen.beginPath();
      pen.moveTo(x, 194);
      pen.lineTo(x, 224);
      pen.strokeStyle = INK;
      pen.lineWidth = 3;
      pen.stroke();
    });
    oval(pen, 128, 92, 22, 22);
    inked(pen, '#f2e9d8');
  },
  catears: pen => {
    polygon(pen, [
      [46, 196],
      [52, 92],
      [108, 160],
    ]);
    inked(pen, '#2b2b3a');
    polygon(pen, [
      [210, 196],
      [204, 92],
      [148, 160],
    ]);
    inked(pen, '#2b2b3a');
    polygon(pen, [
      [62, 170],
      [66, 120],
      [94, 158],
    ]);
    inked(pen, '#f59ab8', 3);
    polygon(pen, [
      [194, 170],
      [190, 120],
      [162, 158],
    ]);
    inked(pen, '#f59ab8', 3);
    stroke(pen, '#2b2b3a', 14, () => {
      pen.moveTo(40, 218);
      pen.quadraticCurveTo(128, 150, 216, 218);
    });
  },
  halo: pen => {
    pen.shadowColor = '#fff3a0';
    pen.shadowBlur = 22;
    stroke(pen, '#ffe066', 12, () => pen.ellipse(128, 168, 76, 20, 0, 0, Math.PI * 2));
    pen.shadowBlur = 0;
  },
  chef: pen => {
    [
      [84, 150, 46],
      [172, 150, 46],
      [128, 108, 56],
    ].forEach(([x, y, r]) => {
      oval(pen, x, y, r, r);
      inked(pen, '#fffaf0');
    });
    polygon(pen, [
      [70, 226],
      [186, 226],
      [190, 172],
      [66, 172],
    ]);
    inked(pen, '#fffaf0');
    pen.beginPath();
    pen.moveTo(70, 196);
    pen.lineTo(186, 196);
    pen.strokeStyle = INK;
    pen.lineWidth = 3;
    pen.stroke();
  },
  cowboy: pen => {
    pen.beginPath();
    pen.moveTo(16, 206);
    pen.quadraticCurveTo(56, 240, 128, 238);
    pen.quadraticCurveTo(200, 240, 240, 206);
    pen.quadraticCurveTo(220, 190, 196, 204);
    pen.lineTo(60, 204);
    pen.quadraticCurveTo(36, 190, 16, 206);
    pen.closePath();
    inked(pen, '#8a5a2b');
    pen.beginPath();
    pen.moveTo(64, 208);
    pen.lineTo(76, 122);
    pen.quadraticCurveTo(100, 100, 128, 120);
    pen.quadraticCurveTo(156, 100, 180, 122);
    pen.lineTo(192, 208);
    pen.closePath();
    inked(pen, '#a06a32');
    polygon(pen, [
      [66, 202],
      [190, 202],
      [188, 178],
      [68, 178],
    ]);
    inked(pen, '#3b2a1a', 5);
  },
  tophat: pen => {
    oval(pen, 128, 220, 98, 16);
    inked(pen, '#1f1f2b');
    polygon(pen, [
      [72, 220],
      [184, 220],
      [178, 84],
      [78, 84],
    ]);
    inked(pen, '#2a2a3a');
    oval(pen, 128, 84, 50, 12);
    inked(pen, '#34344a');
    polygon(pen, [
      [74, 204],
      [182, 204],
      [180, 174],
      [76, 174],
    ]);
    inked(pen, '#c0392b', 5);
  },
  headphones: pen => {
    stroke(pen, '#2b2b3a', 14, () => {
      pen.moveTo(46, 206);
      pen.bezierCurveTo(46, 76, 210, 76, 210, 206);
    });
    [
      [22, 168],
      [190, 168],
    ].forEach(([x, y]) => {
      polygon(pen, [
        [x + 6, y],
        [x + 38, y],
        [x + 44, y + 56],
        [x, y + 56],
      ]);
      inked(pen, '#e04a4a');
      dot(pen, x + 22, y + 30, 8, 14, '#9c2b2b');
    });
  },
  sprout: pen => {
    oval(pen, 128, 224, 34, 9);
    inked(pen, '#6b4a2b', 5);
    stroke(pen, '#4f8a2a', 8, () => {
      pen.moveTo(128, 222);
      pen.quadraticCurveTo(122, 186, 128, 148);
    });
    pen.beginPath();
    pen.moveTo(128, 158);
    pen.bezierCurveTo(78, 164, 54, 122, 66, 96);
    pen.bezierCurveTo(112, 96, 132, 122, 128, 158);
    pen.closePath();
    inked(pen, '#6fcf3a');
    pen.beginPath();
    pen.moveTo(128, 146);
    pen.bezierCurveTo(176, 150, 204, 110, 190, 84);
    pen.bezierCurveTo(146, 84, 124, 110, 128, 146);
    pen.closePath();
    inked(pen, '#86e04c');
  },
  party: pen => {
    polygon(pen, [
      [80, 226],
      [128, 56],
      [176, 226],
    ]);
    inked(pen, '#7c4dff');
    const stripes: Array<ReadonlyArray<readonly [number, number]>> = [
      [
        [96, 184],
        [160, 160],
        [164, 178],
        [92, 204],
      ],
      [
        [108, 138],
        [150, 124],
        [154, 142],
        [102, 160],
      ],
    ];
    stripes.forEach(corners => {
      polygon(pen, corners);
      inked(pen, '#ffd23f', 4);
    });
    oval(pen, 128, 56, 16, 16);
    inked(pen, '#ff6bd6');
  },
};

/** One pet's drawing, on a PET_SIZE square standing on PET_GROUND_Y. */
type PetDrawing = (pen: Pen) => void;

/** A soft shadow under a pet on the floor. */
function shadow(pen: Pen, rx: number): void {
  dot(pen, 80, PET_GROUND_Y + 2, rx, 6, 'rgba(0, 0, 0, 0.25)');
}

const petDrawings: Readonly<Record<string, PetDrawing>> = {
  ghostling: pen => {
    shadow(pen, 34);
    pen.beginPath();
    pen.moveTo(34, 146);
    pen.lineTo(34, 84);
    pen.bezierCurveTo(34, 30, 126, 30, 126, 84);
    pen.lineTo(126, 146);
    pen.lineTo(108, 130);
    pen.lineTo(92, 146);
    pen.lineTo(76, 130);
    pen.lineTo(60, 146);
    pen.lineTo(46, 130);
    pen.closePath();
    inked(pen, '#f3f1ff');
    dot(pen, 62, 82, 6, 9, INK);
    dot(pen, 98, 82, 6, 9, INK);
    dot(pen, 50, 100, 8, 5, 'rgba(255, 120, 160, 0.55)');
    dot(pen, 110, 100, 8, 5, 'rgba(255, 120, 160, 0.55)');
  },
  bat: pen => {
    shadow(pen, 26);
    [1, -1].forEach(side => {
      pen.save();
      pen.translate(80, 0);
      pen.scale(side, 1);
      pen.translate(-80, 0);
      pen.beginPath();
      pen.moveTo(88, 96);
      pen.bezierCurveTo(112, 60, 142, 64, 152, 100);
      pen.bezierCurveTo(140, 94, 130, 98, 122, 112);
      pen.bezierCurveTo(114, 102, 104, 104, 96, 118);
      pen.closePath();
      inked(pen, '#4a2f6b');
      pen.restore();
    });
    polygon(pen, [
      [62, 84],
      [66, 56],
      [78, 76],
    ]);
    inked(pen, '#5b3a82', 5);
    polygon(pen, [
      [98, 84],
      [94, 56],
      [82, 76],
    ]);
    inked(pen, '#5b3a82', 5);
    oval(pen, 80, 100, 24, 26);
    inked(pen, '#5b3a82');
    dot(pen, 71, 96, 5, 6, '#fff');
    dot(pen, 89, 96, 5, 6, '#fff');
    dot(pen, 71, 97, 2.5, 3.5, INK);
    dot(pen, 89, 97, 2.5, 3.5, INK);
    polygon(pen, [
      [74, 110],
      [78, 120],
      [82, 110],
    ]);
    inked(pen, '#fff', 2);
  },
  blackcat: pen => {
    shadow(pen, 36);
    stroke(pen, '#1d1b2e', 8, () => {
      pen.moveTo(108, 136);
      pen.bezierCurveTo(146, 136, 150, 96, 128, 90);
    });
    oval(pen, 80, 120, 34, 28);
    inked(pen, '#1d1b2e');
    oval(pen, 80, 78, 28, 26);
    inked(pen, '#1d1b2e');
    polygon(pen, [
      [56, 66],
      [58, 38],
      [76, 56],
    ]);
    inked(pen, '#1d1b2e', 5);
    polygon(pen, [
      [104, 66],
      [102, 38],
      [84, 56],
    ]);
    inked(pen, '#1d1b2e', 5);
    dot(pen, 69, 78, 6, 7, '#ffd23f');
    dot(pen, 91, 78, 6, 7, '#ffd23f');
    dot(pen, 69, 78, 1.8, 6, INK);
    dot(pen, 91, 78, 1.8, 6, INK);
    polygon(pen, [
      [76, 88],
      [84, 88],
      [80, 94],
    ]);
    inked(pen, '#f59ab8', 2);
  },
  pumpkinpal: pen => {
    shadow(pen, 36);
    dot(pen, 62, 142, 11, 7, '#5b3a82');
    dot(pen, 98, 142, 11, 7, '#5b3a82');
    oval(pen, 80, 100, 42, 38);
    inked(pen, '#f08a24');
    [-20, 0, 20].forEach(dx => {
      pen.beginPath();
      pen.moveTo(80 + dx, 64);
      pen.quadraticCurveTo(80 + dx * 1.5, 100, 80 + dx, 136);
      pen.strokeStyle = INK;
      pen.lineWidth = 3;
      pen.stroke();
    });
    polygon(pen, [
      [72, 64],
      [88, 64],
      [86, 46],
      [74, 46],
    ]);
    inked(pen, '#4f8a2a', 5);
    polygon(pen, [
      [58, 92],
      [70, 92],
      [64, 104],
    ]);
    inked(pen, INK, 2);
    polygon(pen, [
      [90, 92],
      [102, 92],
      [96, 104],
    ]);
    inked(pen, INK, 2);
    polygon(pen, [
      [60, 114],
      [70, 120],
      [80, 114],
      [90, 120],
      [100, 114],
      [94, 126],
      [66, 126],
    ]);
    inked(pen, '#ffd23f', 2);
  },
  skullpup: pen => {
    shadow(pen, 30);
    oval(pen, 80, 82, 36, 34);
    inked(pen, '#f4efe3');
    polygon(pen, [
      [58, 104],
      [102, 104],
      [98, 134],
      [62, 134],
    ]);
    inked(pen, '#f4efe3');
    dot(pen, 66, 82, 9, 11, INK);
    dot(pen, 94, 82, 9, 11, INK);
    polygon(pen, [
      [76, 98],
      [84, 98],
      [80, 106],
    ]);
    inked(pen, INK, 2);
    [68, 76, 84, 92].forEach(x => {
      pen.beginPath();
      pen.moveTo(x, 116);
      pen.lineTo(x, 132);
      pen.strokeStyle = INK;
      pen.lineWidth = 2.5;
      pen.stroke();
    });
    oval(pen, 40, 70, 10, 18);
    inked(pen, '#e6dfcf', 5);
    oval(pen, 120, 70, 10, 18);
    inked(pen, '#e6dfcf', 5);
  },
  spider: pen => {
    shadow(pen, 36);
    [-1, 1].forEach(side => {
      [0, 1, 2, 3].forEach(i => {
        pen.beginPath();
        pen.moveTo(80 + side * 16, 98 + i * 6);
        pen.lineTo(80 + side * (40 + i * 4), 70 + i * 16);
        pen.lineTo(80 + side * (56 + i * 5), 130 + i * 4);
        pen.strokeStyle = INK;
        pen.lineWidth = 5;
        pen.lineJoin = 'round';
        pen.lineCap = 'round';
        pen.stroke();
      });
    });
    oval(pen, 80, 104, 28, 24);
    inked(pen, '#2a1f3d');
    oval(pen, 80, 78, 17, 15);
    inked(pen, '#2a1f3d');
    dot(pen, 73, 76, 4, 4, '#ff4a4a');
    dot(pen, 87, 76, 4, 4, '#ff4a4a');
    dot(pen, 80, 68, 2.5, 2.5, '#ff4a4a');
    polygon(pen, [
      [72, 100],
      [88, 100],
      [80, 112],
    ]);
    inked(pen, '#c0392b', 3);
  },
};

/**
 * A small deterministic random number generator, so a pattern looks the same on every machine.
 *
 * @param seed any whole number
 * @returns a function that gives a number from 0 up to 1 each time
 */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One suit pattern's drawing: dark marks over a w by h frame, laid on the white suit mask. */
type SkinDrawing = (pen: Pen, width: number, height: number) => void;

const skinDrawings: Readonly<Record<string, SkinDrawing>> = {
  stripes: (pen, w, h) => {
    pen.fillStyle = 'rgba(0, 0, 0, 0.42)';
    for (let y = 6; y < h; y += 28) pen.fillRect(0, y, w, 13);
  },
  spots: (pen, w, h) => {
    const random = seededRandom(11);
    pen.fillStyle = 'rgba(0, 0, 0, 0.42)';
    for (let i = 0; i < 18; i += 1) {
      pen.beginPath();
      pen.arc(random() * w, random() * h, 7 + random() * 9, 0, Math.PI * 2);
      pen.fill();
    }
  },
  camo: (pen, w, h) => {
    const random = seededRandom(23);
    [0.24, 0.45].forEach(alpha => {
      pen.fillStyle = `rgba(0, 0, 0, ${alpha})`;
      for (let i = 0; i < 12; i += 1) {
        pen.beginPath();
        pen.ellipse(
          random() * w,
          random() * h,
          14 + random() * 22,
          9 + random() * 14,
          random() * Math.PI,
          0,
          Math.PI * 2,
        );
        pen.fill();
      }
    });
  },
  checker: (pen, w, h) => {
    pen.fillStyle = 'rgba(0, 0, 0, 0.4)';
    const size = 18;
    for (let y = 0; y < h; y += size) {
      for (let x = 0; x < w; x += size) {
        if ((x / size + y / size) % 2 === 0) pen.fillRect(x, y, size, size);
      }
    }
  },
  hazard: (pen, w, h) => {
    pen.fillStyle = 'rgba(0, 0, 0, 0.55)';
    for (let i = -h; i < w + h; i += 36) {
      pen.beginPath();
      pen.moveTo(i, 0);
      pen.lineTo(i + 18, 0);
      pen.lineTo(i + 18 - h, h);
      pen.lineTo(i - h, h);
      pen.closePath();
      pen.fill();
    }
  },
  gradient: (pen, w, h) => {
    const fade = pen.createLinearGradient(0, h * 0.3, 0, h * 0.95);
    fade.addColorStop(0, 'rgba(0, 0, 0, 0)');
    fade.addColorStop(1, 'rgba(0, 0, 0, 0.7)');
    pen.fillStyle = fade;
    pen.fillRect(0, 0, w, h);
  },
  stars: (pen, w, h) => {
    const random = seededRandom(37);
    pen.fillStyle = 'rgba(0, 0, 0, 0.5)';
    for (let i = 0; i < 12; i += 1) {
      const cx = random() * w;
      const cy = random() * h;
      const r = 9 + random() * 7;
      pen.beginPath();
      for (let k = 0; k < 10; k += 1) {
        const radius = k % 2 === 0 ? r : r * 0.42;
        const angle = (Math.PI / 5) * k - Math.PI / 2;
        pen.lineTo(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius);
      }
      pen.closePath();
      pen.fill();
    }
  },
  bones: (pen, w, h) => {
    const random = seededRandom(53);
    pen.strokeStyle = 'rgba(0, 0, 0, 0.5)';
    pen.lineWidth = 6;
    pen.lineCap = 'round';
    for (let i = 0; i < 12; i += 1) {
      const cx = random() * w;
      const cy = random() * h;
      const a = random() * Math.PI;
      const dx = Math.cos(a) * 14;
      const dy = Math.sin(a) * 14;
      pen.beginPath();
      pen.moveTo(cx - dx, cy - dy);
      pen.lineTo(cx + dx, cy + dy);
      pen.stroke();
      [-1, 1].forEach(end => {
        pen.beginPath();
        pen.arc(cx + end * dx, cy + end * dy, 4, 0, Math.PI * 2);
        pen.fill();
      });
    }
  },
};

/**
 * Draws a hat on a HAT_SIZE square, its lower edge on HAT_BASE_Y.
 *
 * @param pen where to draw
 * @param id the hat's id
 * @returns true if there is such a hat
 */
export function drawHat(pen: Pen, id: string): boolean {
  const drawing = hatDrawings[id];
  drawing?.(pen);
  return drawing !== undefined;
}

/**
 * Draws a pet on a PET_SIZE square, standing on PET_GROUND_Y.
 *
 * @param pen where to draw
 * @param id the pet's id
 * @returns true if there is such a pet
 */
export function drawPet(pen: Pen, id: string): boolean {
  const drawing = petDrawings[id];
  drawing?.(pen);
  return drawing !== undefined;
}

/**
 * Draws a suit pattern: dark marks to lay over a white suit mask frame.
 *
 * @param pen where to draw
 * @param id the skin's id
 * @param width the frame's width, in pixels
 * @param height the frame's height, in pixels
 * @returns true if there is such a pattern
 */
export function drawSkin(pen: Pen, id: string, width: number, height: number): boolean {
  const drawing = skinDrawings[id];
  drawing?.(pen, width, height);
  return drawing !== undefined;
}

/**
 * Makes a canvas of a hat or a pet, or undefined where there is no canvas (a test without one).
 *
 * @param kind a hat or a pet
 * @param id the item's id
 * @returns the canvas with the picture drawn, or undefined
 */
export function itemCanvas(kind: 'hat' | 'pet', id: string): HTMLCanvasElement | undefined {
  if (typeof document === 'undefined') {
    return undefined;
  }
  const canvas = document.createElement('canvas');
  const size = kind === 'hat' ? HAT_SIZE : PET_SIZE;
  canvas.width = size * ART_RESOLUTION;
  canvas.height = size * ART_RESOLUTION;
  const pen = canvas.getContext('2d');
  if (!pen) {
    return undefined;
  }
  pen.scale(ART_RESOLUTION, ART_RESOLUTION);
  const drawn = kind === 'hat' ? drawHat(pen, id) : drawPet(pen, id);
  return drawn ? canvas : undefined;
}
