/** A Canvas2D surface. Node and a future browser preview both implement this. */
export interface PenImage {
  readonly width: number;
  readonly height: number;
}

export interface TextMeasure {
  width: number;
  actualBoundingBoxAscent: number;
  actualBoundingBoxDescent: number;
  actualBoundingBoxLeft: number;
  actualBoundingBoxRight: number;
}

export interface Pen {
  readonly width: number;
  readonly height: number;
  font: string;
  fillStyle: string;
  strokeStyle: string;
  lineWidth: number;
  lineJoin: "round" | "miter" | "bevel";
  lineCap: "round" | "butt" | "square";
  miterLimit: number;
  textAlign: "left" | "center" | "right";
  textBaseline: "alphabetic" | "middle" | "top";
  globalAlpha: number;
  shadowColor: string;
  shadowBlur: number;
  shadowOffsetX: number;
  shadowOffsetY: number;
  save(): void;
  restore(): void;
  translate(x: number, y: number): void;
  rotate(radians: number): void;
  scale(x: number, y: number): void;
  clearRect(x: number, y: number, w: number, h: number): void;
  fillRect(x: number, y: number, w: number, h: number): void;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  roundRect(x: number, y: number, w: number, h: number, radius: number): void;
  ellipse(
    x: number,
    y: number,
    rx: number,
    ry: number,
    rotation: number,
    start: number,
    end: number,
  ): void;
  rect(x: number, y: number, w: number, h: number): void;
  fill(): void;
  stroke(): void;
  clip(): void;
  fillText(text: string, x: number, y: number): void;
  strokeText(text: string, x: number, y: number): void;
  measureText(text: string): TextMeasure;
  drawImage(image: PenImage, x: number, y: number, w?: number, h?: number): void;
  getImageData(
    x: number,
    y: number,
    w: number,
    h: number,
  ): { data: Uint8ClampedArray; width: number; height: number };
  /** The bitmap this pen draws on, for `drawImage` of another pen. */
  image(): PenImage;
}

export interface PenFactory {
  create(width: number, height: number): Pen;
}
