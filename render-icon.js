// Renders an SVG icon to a square PNG of the given size.  (Replaces the
// Inkscape-based rendering used upstream, so no system dependencies are needed
// to build the PNG icons Chrome requires.)
//
// Run it like:
//    node render-icon.js <icon.svg> <icon.png> <size> [<fill>]
//
// If <fill> is given (a hex color without the "#", e.g. "c7c7c7"), the icon's
// gray (#808080) is replaced with that color.

import {Resvg} from "@resvg/resvg-js";
import {readFileSync, writeFileSync} from "node:fs";

const [src, dest, size, fill] = process.argv.slice(2);
if (!src || !dest || !size || (fill && !/^[0-9a-f]{6}$/i.test(fill))) {
  console.error(
    "Usage: node render-icon.js <icon.svg> <icon.png> <size> [<fill>]",
  );
  process.exit(1);
}

let svg = readFileSync(src, {encoding: "utf8"});
if (fill) svg = svg.replaceAll("#808080", `#${fill}`);

const resvg = new Resvg(svg, {
  fitTo: {mode: "width", value: Number(size)},
  background: "rgba(0, 0, 0, 0)",
});
writeFileSync(dest, resvg.render().asPng());
