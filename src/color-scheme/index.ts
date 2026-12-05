/* c8 ignore start -- Chrome-only glue; needs a real browser to do anything */

//
// Toolbar icon which follows the browser's light/dark mode.
//
// Firefox does this by itself (the "theme_icons" manifest key).  Chrome has no
// such thing, and the service worker can't find out the color scheme on its own
// (there's no matchMedia() in workers).  So the service worker keeps a tiny
// offscreen document open (color-scheme.html, see ./page.ts), which tells it
// the current color scheme and every change to it.  The service worker then
// switches the toolbar icon.
//
// Caveat (checked in Chrome 158): an offscreen document sees the OS color
// scheme, not Chrome's own light/dark mode setting (which regular tabs see).
// They're the same unless the user picked a mode in Chrome explicitly.
//
// The icon stays set for the rest of the browser session even while the
// service worker is asleep; a change of color scheme wakes it up again.
//

import browser from "webextension-polyfill";

export type ColorScheme = "dark" | "light";

/** Sent by the offscreen document to the service worker. */
export type ColorSchemeMessage = {colorScheme: ColorScheme};

const PAGE = "color-scheme.html";

export function isColorSchemeMessage(msg: unknown): msg is ColorSchemeMessage {
  if (typeof msg !== "object" || msg === null) return false;
  const scheme = (<any>msg).colorScheme;
  return scheme === "dark" || scheme === "light";
}

/** Switch the toolbar icon to the one made for the given color scheme. */
export async function setActionIcon(scheme: ColorScheme): Promise<void> {
  await browser.action.setIcon({
    path: {
      16: `icons/action-${scheme}-16.png`,
      32: `icons/action-${scheme}-32.png`,
    },
  });
}

/** Open the offscreen document which reports the color scheme, if it isn't
 * open already.  Call this every time the service worker starts. */
export async function watchColorScheme(): Promise<void> {
  // #cast The polyfill's types don't know about these Chrome-only APIs.
  const chrome = (<any>globalThis).chrome;
  if (!chrome?.offscreen || !chrome.runtime?.getContexts) return;

  const open = await chrome.runtime.getContexts({
    contextTypes: ["OFFSCREEN_DOCUMENT"],
    documentUrls: [chrome.runtime.getURL(PAGE)],
  });
  if (open.length > 0) return;

  try {
    await chrome.offscreen.createDocument({
      url: PAGE,
      reasons: ["MATCH_MEDIA"],
      justification:
        "Follow the browser's light/dark mode to show a matching toolbar icon.",
    });
  } catch (e) {
    // Chrome allows only one offscreen document; if it already exists (e.g.
    // it was created while we were checking), there's nothing to do.
    if (!/single offscreen document/i.test(String(e))) throw e;
  }
}
