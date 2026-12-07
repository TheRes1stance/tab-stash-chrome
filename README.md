# Tab Stash for Chrome

**English** | [Русский](README.ru.md)

A port of [Tab Stash](https://github.com/josh-berry/tab-stash) (by Joshua J.
Berry) from Firefox to Chrome. The port is tested in Chrome 158 and moved to
Manifest V3.

**Versions.** This fork is numbered from **1.0.0**; the current version is
**1.0.1**. It is based on Tab Stash **3.5.1** for Firefox.

The original Firefox version is available on
[Mozilla Add-Ons](https://addons.mozilla.org/firefox/addon/tab-stash/).

Tab Stash saves tabs to bookmarks (in a "Tab Stash" folder), grouped, and shows
everything you've saved as a tree on a separate page. From there you can open
the tabs again, one at a time or a whole group at once.

## How this fork differs from the original

The original already had some groundwork for Chrome. Most of the work was
moving the background part to Manifest V3, fixing what broke in Chrome, and
removing UI that doesn't work in Chrome.

Firefox-only code (hiding tabs, containers, the sidebar) is still in the model.
It doesn't run in Chrome, because it first checks whether the API it needs
exists. Most of the unit tests rely on it: they emulate Firefox.

### Dropped

- **Hiding tabs.** Chrome has no API for hiding tabs, so a stashed tab is
  always **closed**. In the original it was only hidden by default and reopened
  instantly on restore. The "Tab and Memory Management" settings section is
  gone entirely: "hide" / "hide and unload" / "close", automatic unloading of
  hidden tabs, and "load tabs opened from the stash immediately or on demand"
  changed nothing in Chrome. The default for "once a tab has been stashed" is
  now "close" (it was "hide" in the original), so the setting matches what
  actually happens.
- **Sidebar.** Chrome has no equivalent of `sidebarAction`, and Chrome's Side
  Panel isn't implemented. The "show in the sidebar" choices are hidden in the
  settings.
- **The "Show advanced settings" toggle.** It hid a single setting, "When
  stashing a single tab" (for how many minutes new tabs still go into the top
  group). That setting is now always shown.
- **Popup mode** (the stash in a popup when you click the icon) and the "open
  in a tab" (pop-out) button, which existed only there. Showing the stash in a
  tab remains.
- **Address bar button** ("stash this tab", page action). Chrome has no such
  button, and an extension gets only one toolbar button. A keyboard shortcut
  and the context menu replace it (see below). Mentions of the address bar
  were removed from the settings.
- **Firefox containers** (`contextualIdentities`): Chrome doesn't have them.
- **Reading browser settings** (`browserSettings`). Chrome doesn't expose the
  home page and new tab page addresses, so only the standard `chrome://newtab/`
  counts as a new tab. If another extension replaces it, Tab Stash won't
  recognize that tab.
- **The "What's New" page** and update notifications in the stash. They held
  the original's Firefox release history, which doesn't apply to this fork.
- **Links to the original's website:** the main menu items "Tips and Tricks",
  "Wiki", "Help and Support" and "Sponsor", and the extension's homepage
  (`homepage_url`). The documentation there is written for Firefox. In Chrome,
  the homepage opened from the item with the extension's name in the icon menu
  and from the website link in the extension's details on
  `chrome://extensions`.
- **Links to the original's issues and wiki.** The crash notification no longer
  has the "Report Crash", "Search for Similar Issues" and "Show Troubleshooting
  Guide" buttons: they led to the original's issues and website, and problems
  with this version shouldn't be reported there (see below). The crash details
  and the "Hide Crash Reports" buttons remain. The "About Formats..." wiki link
  was removed from the export dialog. The warning about multiple "Tab Stash"
  bookmark folders used to lead to the wiki. Now clicking it opens the bookmark
  manager searching for those folders, and the text says what to do: rename or
  merge the extra ones.
- **Files of the original repository the fork doesn't need:** the website and
  documentation (`docs/`), GitHub issue templates and CI (`.github/`),
  `install-deps.sh`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, `AGENTS.md`,
  `CLAUDE.md`, `.vscode/` settings, and the author's helper scripts
  (`issues-top-10.bash`, `test-detect-leaks.mjs`, `missing-translations.md`).
- **Firefox build.** The manifest is now Chrome-only. `patch-manifest-for-chrome.js`,
  the `dist-chrome` directory and the `web-ext lint` check were removed. For
  Firefox, use the original.
- **Inkscape** is no longer needed to build (see "Building").
- **Unneeded permissions.** `tabHide`, `browserSettings`, `contextualIdentities`,
  `sessions` and `cookies` were removed: in Chrome they either don't exist or
  aren't used.

### Added and reworked

- **Manifest V3.** A service worker instead of a background page.
  `browser_action` is replaced by `action`. The `alarms` permission was added.
- **The background part is rewritten for a service worker that goes to
  sleep.** Chrome stops it after about 30 seconds of inactivity and wakes it up
  on an event ([src/index.ts](source/src/index.ts)).
  - All handlers (icon click, context menu, keyboard shortcuts, install,
    browser startup, alarms) are registered right at startup. Otherwise the
    event that woke the background up would be lost.
  - Extension pages store data (deleted items, site icons, metadata) through
    the background. If it's asleep, their connections and requests are now
    held until it's ready instead of being lost
    ([src/util/nanoservice/live.ts](source/src/util/nanoservice/live.ts),
    `listenEarly()`).
  - While any extension page is open (stash, settings, deleted items), it pings
    the background every 20 seconds, so the background doesn't fall asleep and
    reload the model every 30 seconds.
  - The daily cleanup (deleted items, site icon cache) moved from `setTimeout`
    to `chrome.alarms`. It also runs at browser startup and when the extension
    is installed or updated.
  - Context menus are created once, on install. In MV3 they persist across
    background restarts, and creating them again would cause errors.
  - Fixed the `navigator.storage.persist()` call: the method doesn't exist in a
    service worker, and storage crashed when opened.
- **Toolbar button settings.** In the original you couldn't choose "Don't stash
  any tabs" while the second list said "don't show the stash" (the button
  would do nothing), and the option was just greyed out with no explanation.
  Now everything can be selected, and the second list switches to "show the
  stash in a tab" on its own (and the other way round).
- **Restoring a group goes straight into the window by default.** The "When
  restoring a stashed group" setting had no default in the original: the first
  time you restored a group you were asked, and until then nothing was
  selected in the settings. Now the default is "Restore tabs directly into the
  window" and there's no question. Holding Shift does the opposite: the group
  opens in a new Chrome tab group named after the stashed group. Both options
  are tested in Chrome.
- **Clicking the icon on a browser page shows the stash.** If the button is set
  to "Stash the active tab" and the current page belongs to the browser
  (`chrome://`, the new tab page, `about:blank`, extension pages including the
  stash itself), the tab isn't saved and the stash opens instead. There's no
  point in saving such pages. The "Stash all (or selected) tabs" mode is
  unchanged.
- **Clean console.** While a Tab Stash page loads the list of tabs, Chrome
  sends events about tabs that aren't in it yet (for example, the page's own
  tab). The original logged a warning for each of them: "Got onUpdated event
  for an unknown tab". During loading these events are harmless, because the
  list is re-read anyway, and they're no longer logged.
- **Showing the stash when Chrome isn't focused.** The model opens pages in the
  focused window. While another app is in front, Chrome reports that there's
  no such window, and showing the stash failed with "No target window". This
  happens, for example, with a keyboard shortcut set to global. Now the window
  where you clicked, or the last active one, is used.
- **Chrome with no windows open.** On macOS, Chrome keeps running after its
  last window is closed, and the background service worker can start then too
  (when the browser starts, or when an event wakes it up). Chrome then fails
  `windows.getCurrent()` and even `tabGroups.query({})` with "No current
  window", so the background couldn't load the list of tabs. Until it
  restarted, nothing worked, not even the toolbar button in a newly opened
  window, and the console showed `No current window` and
  `Uncaught (in promise)`. Now the list loads without windows, and
  `Alt+Shift+T` set to global opens the stash in a new window. Also fixed a
  bug in the original: after the focused window was closed, the model kept
  treating it as the target window.
- **Keyboard shortcuts** (change them at `chrome://extensions/shortcuts`):
  - `Alt+Shift+S`: same as clicking the icon;
  - `Alt+Shift+T`: open the stash in a tab (new command).
- **The toolbar icon follows the light/dark theme**: light on a dark toolbar,
  dark on a light one, in the colors of Chrome's own icons. Firefox does this
  with the `theme_icons` manifest key, which Chrome doesn't have, and a service
  worker can't see the theme. So the background keeps a tiny invisible
  document open (`chrome.offscreen`, the `offscreen` permission). The document
  checks the theme every 2 seconds and tells the background when it changes,
  and the background switches the icon ([src/color-scheme/](source/src/color-scheme/)).
  Until the first message (a fraction of a second after the browser starts)
  the icon is grey.

  Limitation: that document sees the **system** theme, not Chrome's mode. By
  default Chrome follows the system, so they match. But if a mode is chosen
  explicitly in `chrome://settings/appearance` and differs from the system one
  (or a browser theme with a different toolbar color is installed), the icon
  will match the system theme.

- **Chrome is stricter than Firefox about API arguments**, and some of the
  original's calls failed in it:
  - `tabs.create` rejects the Firefox containers field even when it's
    `undefined`, so tabs didn't open;
  - `bookmarks.create` rejects a position past the end of the folder, and
    "Stash tabs" left such a gap when the window had a tab that can't be
    stashed (for example, an open stash page). The cause is fixed, and the
    position is clamped as well;
  - context menu items in MV3 must have an `id`, separators included.
- **Localization.** Chrome refuses to load an extension whose message names
  contain `$`, so the plural keys were renamed: `tab$one` → `tab__one`.
  Updated `en`, `ru`, [src/util/i18n.ts](source/src/util/i18n.ts) and
  `check-i18n.js`. `check-i18n.js` also skips anything in `_locales` that
  isn't a folder (such as `.DS_Store` left by Finder).
- **PNG icons** are rendered by the [render-icon.js](source/render-icon.js) script
  with the `@resvg/resvg-js` npm package, without external programs.
- **Fixed a bug in the original:** the deleted items page referred to a
  nonexistent `favicon.svg`.
- **Tests** for the new behavior of connections to the background
  (`src/util/nanoservice/live.test.ts`) and for the fixes above. The bookmarks
  test mock now rejects a position past the end of a folder, like Chrome, and
  the tabs and windows mock behaves like Chrome when no window is open.

### Unchanged from the original

- **Restoring large groups.** Chrome can't create tabs that start out
  unloaded. So when you restore a large group, the tabs load in batches, which
  is noticeably slower than in Firefox. That's how the original behaves in
  Chrome too.

## Installation

1. Download `tab-stash-chrome-<version>.zip` from
   [Releases](../../releases/latest) and unzip it, or build the extension
   yourself: `make build` in the `source` folder (see "Building"). The built
   extension will appear in `source/build/tab-stash-chrome/`.
2. Open `chrome://extensions` and turn on "Developer mode".
3. Click "Load unpacked" and select the unzipped folder (or
   `source/build/tab-stash-chrome`).

Don't delete or rename the folder after installing: Chrome loads the extension
straight from it. After a rebuild, just click the extension's reload button on
`chrome://extensions`.

The extension ID is always `dbjgngcdhcibdpagilahlnemlnifbnjp`, wherever it's
loaded from: it's set by the public key in the manifest's `key` field. Without
that field Chrome derives an unpacked extension's ID from the folder path, so
loading it from another folder changes the ID. Settings, the trash (deleted
tabs) and which folders are collapsed are tied to the ID; the tabs themselves
live in bookmarks and don't depend on it. An unpacked extension doesn't need
the private key, and it isn't stored anywhere. If you ever want to publish to
the Chrome Web Store, remove the `key` field from the manifest.

There's no `.crx` file. Stable Chrome disables `.crx` extensions not installed
from the Chrome Web Store (except through enterprise policies), so for personal
use "Load unpacked" is the way to go.

## Recommended setup

The first time you click the icon, a setup page opens. To make the button
close the current tab and save it to the stash:

- "What would you like to save…" → **Save the active tab to the stash**;
- "What would you like to see…" → **Don't show me anything**;
- "If you stash a tab using the context menu…" → your choice: **Show my
  stashed tabs in a tab** or **Don't show me anything**.

On the browser's own pages (new tab, `chrome://…`, the stash itself), clicking
the icon saves nothing and opens the stash instead.

To see what you've saved:

- right-click the icon → **Show Stashed Tabs**;
- or press `Alt+Shift+T`.

Other ways to save tabs (all tabs in the window, into a new group, as a copy,
without closing) are in the page's right-click menu → Tab Stash and in the
icon's right-click menu. You can change all of this later in the extension's
settings.

If you'd rather have the icon just open the stash, choose **Don't stash any
tabs** and **show the stash in a tab** in the settings ("When the toolbar
button is clicked"). You can then save tabs through the context menu.

**"All Synced Browsers" and "This Browser" in the settings** show where the
settings are stored. Sections marked "All Synced Browsers" live in
`storage.sync` and sync through your Google account to every computer where
Chrome sync is on and this extension is installed. "This Browser" sections are
stored locally only. The extension ID is pinned by the key in the manifest and
doesn't depend on the folder it's loaded from (see "Installation"), so sync
works on any computer. The stashed tabs themselves are ordinary Chrome
bookmarks and sync along with your other bookmarks.

## Building

You need macOS or Linux, GNU `make`, `git`, `zip`, and Node.js with `npm`
(tested on Node 26).

All the sources live in the `source` folder, and every command below is run
from there (`cd source`). Dependencies are installed automatically before the
first build (`npm clean-install`).

- `make build`: a release build ready to install. All checks run first, then
  the result goes to `build/`:
  - `build/tab-stash-chrome/`: the unpacked extension for "Load unpacked";
  - `build/tab-stash-chrome-<version>.zip`: the same as an archive. To upload
    it to the Chrome Web Store, first remove the `key` field from the manifest
    (see "Installation").
- `make`: a debug build in `dist/` (with source maps) plus type checking,
  tests, and formatting and translation checks. Handy during development:
  install `dist/` as an unpacked extension.
- `make rel`: a release with a git tag. Needs a clean working tree
  (`git status` shows no changes). It creates the `v<version>` tag and puts a
  zip of the extension and a source archive in `releases/`.
- `make check`: checks only, no build.

GitHub Actions builds the extension on every push and pull request. When the
version in `source/assets/manifest.json` changes on `master`, the workflow
creates a `v<version>` tag and a release named after the version, with the zip
of the extension attached.

## License and upstream

The code is licensed under [MPL-2.0](LICENSE), like the original.

This is an unofficial build. The original's author doesn't support modified
builds, so please don't report problems with this version to the
[josh-berry/tab-stash](https://github.com/josh-berry/tab-stash) repository.

If you want to send something from this fork to the original: it doesn't
accept changes written with AI without the maintainer's prior written approval
(a comment by `josh-berry` in the relevant issue). The commit message and the
PR description must include a `Co-Authored-By:` line naming the agent. See
`AGENTS.md` in the original repository for details.
