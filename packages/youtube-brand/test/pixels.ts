// Match solid fills exactly so nearby shades and antialiased edges cannot mask palette drift.
export function countPixels(pixels: Uint8ClampedArray, rgb: number) {
  const r = rgb >> 16;
  const g = (rgb >> 8) & 255;
  const b = rgb & 255;
  let count = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i] === r && pixels[i + 1] === g && pixels[i + 2] === b && pixels[i + 3] === 255) {
      count++;
    }
  }
  return count;
}
