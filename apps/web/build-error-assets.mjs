import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

// Public 404s have no Nuxt payload or client bundle. Expose only the reading
// face and the base design styles needed by that static HTML.
export async function errorAssets(buildDir) {
  const dir = join(buildDir, "error-assets");
  await mkdir(join(dir, "files"), { recursive: true });
  const face = import.meta.resolve("@fontsource-variable/literata/opsz.css");
  const fonts = await readFile(new URL(face), "utf8");
  for (const [, file] of fonts.matchAll(/url\(\.\/files\/([\w.-]+\.woff2)\)/g)) {
    await copyFile(new URL("./files/" + file, face), join(dir, "files", file));
  }
  const styles = await Promise.all(
    ["tokens", "reset", "base"].map((name) =>
      readFile(new URL("./app/assets/design/" + name + ".css", import.meta.url), "utf8"),
    ),
  );
  await writeFile(join(dir, "page.css"), [fonts, ...styles].join("\n"));
  return { dir, baseURL: "/error-assets", maxAge: 3600 };
}
