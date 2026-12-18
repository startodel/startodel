import { createCanvas, type Canvas, type Image, type SKRSContext2D } from "@napi-rs/canvas";
import type { Pen, PenImage, TextMeasure } from "../surface.ts";

export function createPen(width: number, height: number): NapiPen {
  const canvas = createCanvas(Math.max(1, width), Math.max(1, height));
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = true;
  return new NapiPen(canvas, ctx);
}

export class NapiPen implements Pen {
  canvas: Canvas;
  ctx: SKRSContext2D;
  fillColor = "#000000";
  strokeColor = "#000000";

  constructor(canvas: Canvas, ctx: SKRSContext2D) {
    this.canvas = canvas;
    this.ctx = ctx;
  }

  get width() {
    return this.canvas.width;
  }

  get height() {
    return this.canvas.height;
  }

  get font() {
    return this.ctx.font;
  }
  set font(value: string) {
    this.ctx.font = value;
  }
  get fillStyle() {
    return this.fillColor;
  }
  set fillStyle(value: string) {
    this.fillColor = value;
    this.ctx.fillStyle = value;
  }
  get strokeStyle() {
    return this.strokeColor;
  }
  set strokeStyle(value: string) {
    this.strokeColor = value;
    this.ctx.strokeStyle = value;
  }
  get lineWidth() {
    return this.ctx.lineWidth;
  }
  set lineWidth(value: number) {
    this.ctx.lineWidth = value;
  }
  get lineJoin() {
    return this.ctx.lineJoin;
  }
  set lineJoin(value: "round" | "miter" | "bevel") {
    this.ctx.lineJoin = value;
  }
  get lineCap() {
    return this.ctx.lineCap;
  }
  set lineCap(value: "round" | "butt" | "square") {
    this.ctx.lineCap = value;
  }
  get miterLimit() {
    return this.ctx.miterLimit;
  }
  set miterLimit(value: number) {
    this.ctx.miterLimit = value;
  }
  get textAlign() {
    return this.ctx.textAlign as "left" | "center" | "right";
  }
  set textAlign(value: "left" | "center" | "right") {
    this.ctx.textAlign = value;
  }
  get textBaseline() {
    return this.ctx.textBaseline as "alphabetic" | "middle" | "top";
  }
  set textBaseline(value: "alphabetic" | "middle" | "top") {
    this.ctx.textBaseline = value;
  }
  get globalAlpha() {
    return this.ctx.globalAlpha;
  }
  set globalAlpha(value: number) {
    this.ctx.globalAlpha = value;
  }
  get shadowColor() {
    return this.ctx.shadowColor;
  }
  set shadowColor(value: string) {
    this.ctx.shadowColor = value;
  }
  get shadowBlur() {
    return this.ctx.shadowBlur;
  }
  set shadowBlur(value: number) {
    this.ctx.shadowBlur = value;
  }
  get shadowOffsetX() {
    return this.ctx.shadowOffsetX;
  }
  set shadowOffsetX(value: number) {
    this.ctx.shadowOffsetX = value;
  }
  get shadowOffsetY() {
    return this.ctx.shadowOffsetY;
  }
  set shadowOffsetY(value: number) {
    this.ctx.shadowOffsetY = value;
  }

  save() {
    this.ctx.save();
  }
  restore() {
    this.ctx.restore();
  }
  translate(x: number, y: number) {
    this.ctx.translate(x, y);
  }
  rotate(radians: number) {
    this.ctx.rotate(radians);
  }
  scale(x: number, y: number) {
    this.ctx.scale(x, y);
  }
  clearRect(x: number, y: number, w: number, h: number) {
    this.ctx.clearRect(x, y, w, h);
  }
  fillRect(x: number, y: number, w: number, h: number) {
    this.ctx.fillRect(x, y, w, h);
  }
  beginPath() {
    this.ctx.beginPath();
  }
  moveTo(x: number, y: number) {
    this.ctx.moveTo(x, y);
  }
  lineTo(x: number, y: number) {
    this.ctx.lineTo(x, y);
  }
  roundRect(x: number, y: number, w: number, h: number, radius: number) {
    this.ctx.roundRect(x, y, w, h, radius);
  }
  ellipse(
    x: number,
    y: number,
    rx: number,
    ry: number,
    rotation: number,
    start: number,
    end: number,
  ) {
    this.ctx.ellipse(x, y, rx, ry, rotation, start, end);
  }
  rect(x: number, y: number, w: number, h: number) {
    this.ctx.rect(x, y, w, h);
  }
  fill() {
    this.ctx.fill();
  }
  stroke() {
    this.ctx.stroke();
  }
  clip() {
    this.ctx.clip();
  }
  fillText(text: string, x: number, y: number) {
    this.ctx.fillText(text, x, y);
  }
  strokeText(text: string, x: number, y: number) {
    this.ctx.strokeText(text, x, y);
  }
  measureText(text: string): TextMeasure {
    const metrics = this.ctx.measureText(text);
    return {
      width: metrics.width,
      actualBoundingBoxAscent: metrics.actualBoundingBoxAscent,
      actualBoundingBoxDescent: metrics.actualBoundingBoxDescent,
      actualBoundingBoxLeft: metrics.actualBoundingBoxLeft,
      actualBoundingBoxRight: metrics.actualBoundingBoxRight,
    };
  }
  drawImage(image: PenImage, x: number, y: number, w?: number, h?: number) {
    const source = image as Canvas | Image;
    if (w === undefined || h === undefined) this.ctx.drawImage(source, x, y);
    else this.ctx.drawImage(source, x, y, w, h);
  }
  getImageData(x: number, y: number, w: number, h: number) {
    const image = this.ctx.getImageData(x, y, w, h);
    return { data: image.data, width: image.width, height: image.height };
  }
  image(): PenImage {
    return this.canvas;
  }

  png() {
    return this.canvas.toBuffer("image/png");
  }

  /** Straight RGBA bytes for ffmpeg. `canvas.data()` is premultiplied and would darken the edges. */
  rgba() {
    return Buffer.from(this.getImageData(0, 0, this.width, this.height).data);
  }
}
