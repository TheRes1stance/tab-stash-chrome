/* c8 ignore start -- runs only in Chrome's offscreen document */

// Reports the browser's color scheme (and every change to it) to the service
// worker, which picks a matching toolbar icon.  See ./index.ts.

import browser from "webextension-polyfill";

import type {ColorScheme, ColorSchemeMessage} from "./index.js";

/** How often to re-check the color scheme, in milliseconds.  An offscreen
 * document is never rendered, so its MediaQueryList "change" events don't fire
 * (checked in Chrome 158), even though `matches` itself is kept up to date. */
const POLL_MS = 2000;

const dark = matchMedia("(prefers-color-scheme: dark)");
let reported: ColorScheme | undefined;

function check() {
  const scheme: ColorScheme = dark.matches ? "dark" : "light";
  if (scheme === reported) return;
  reported = scheme;

  const msg: ColorSchemeMessage = {colorScheme: scheme};
  browser.runtime.sendMessage(msg).catch(e => {
    console.warn("Couldn't report the color scheme:", e);
    reported = undefined; // try again next time
  });
}

dark.addEventListener("change", check); // in case Chrome ever does fire it
setInterval(check, POLL_MS);
check();
