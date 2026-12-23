import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const css = readFileSync("app/globals.css", "utf8");
const dark = css.slice(css.search(/:root\.dark/));
const hex = (name: string) => new RegExp(`${name}:\\s*(#[0-9a-f]{6})`, "i").exec(dark)![1];
const luminance = (h: string) =>
  [1, 3, 5]
    .map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);

it("red text is readable on dark surfaces (WCAG AA)", () => {
  const ratio = (luminance(hex("--primary-text")) + 0.05) / (luminance("#3f3130") + 0.05);
  expect(ratio).toBeGreaterThanOrEqual(4.5);
});
