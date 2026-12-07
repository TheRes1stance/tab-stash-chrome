/* c8 ignore start -- main entry point for the background service worker */

//
// Chrome MV3 background service worker.
//
// The worker is started on demand (when one of the events we listen for
// fires) and stopped again after ~30 seconds of inactivity.  Chrome only
// delivers the event which woke up the worker to listeners which were added
// synchronously while the worker's script was first being evaluated, so ALL
// top-level event listeners must be registered below, BEFORE any `await`.
// Handlers then wait for the model to finish loading (see whenReady()).
//

import type {Alarms, Menus, Tabs as BTabs} from "webextension-polyfill";
import browser from "webextension-polyfill";

import {
  isColorSchemeMessage,
  setActionIcon,
  watchColorScheme,
} from "./color-scheme/index.js";
import {copyIf, type Model} from "./model/index.js";
import type {ShowWhatOpt, StashWhatOpt} from "./model/options.js";
import type {Tab} from "./model/tabs.js";
import service_model from "./service-model.js";
import {
  backingOff,
  filterMap,
  isBrowserPageURL,
  nonReentrant,
  urlToOpen,
  $t,
} from "./util/index.js";
import {listenEarly} from "./util/nanoservice/index.js";
import {logError, logErrorsFrom} from "./util/oops.js";

/** Name of the alarm which periodically garbage-collects deleted items and
 * caches. */
const GC_ALARM = "gc";

// Accept connections from UI pages (to the KVS services) immediately; they are
// held until the services are ready.
listenEarly();

//
// Start our various services and set global variables used throughout the rest
// of this file.
//

let model: Model = undefined!; // set once `ready` resolves

const ready: Promise<Model> = logErrorsFrom(async () => {
  const m = await service_model();
  model = m;
  (<any>globalThis).model = m;
  return m;
});

/** Runs `fn` once the model has been loaded, logging any errors.  The returned
 * promise never rejects. */
function whenReady(
  fn: (model: Model) => Promise<unknown> | unknown,
): Promise<void> {
  return logErrorsFrom(async () => {
    await fn(await ready);
  }).catch(() => {
    // Already logged by logErrorsFrom()
  });
}

//
// User-triggered commands thru menu items, etc.  IDs in the menu items
// correspond to field names in the commands object.
//

const SHOW_TAB_NAME = browser.sidebarAction
  ? $t("showStashedTabsInTabMenu")
  : $t("showStashedTabsMenu");

const SHOW_SIDEBAR_OR_TAB = [
  "show_sidebar_or_tab",
  $t("showStashedTabsInSidebarMenu"),
];

function menu(
  idprefix: string,
  contexts: Menus.ContextType[],
  def: string[][],
) {
  // Only create menus in contexts this browser understands.
  const known_ctxs: string[] = Object.values(
    (<any>browser.contextMenus).ContextType ?? {},
  );
  if (known_ctxs.length > 0) {
    contexts = contexts.filter(x => known_ctxs.includes(x));
  }
  if (contexts.length === 0) return;

  // contextMenus.create() reports failures only via runtime.lastError, so
  // check it explicitly (otherwise errors are only visible as "Unchecked
  // runtime.lastError" console noise).
  const checkError = () => {
    const err = (<any>globalThis).chrome?.runtime?.lastError;
    if (err) logError(new Error(`contextMenus.create: ${err.message}`));
  };

  def.forEach(([id, title], index) => {
    if (id) {
      browser.contextMenus.create(
        {contexts, title, id: idprefix + id},
        checkError,
      );
    } else {
      // In MV3 (event pages/service workers), EVERY item needs an ID, even
      // separators.  These IDs are never clicked (separators are disabled).
      browser.contextMenus.create(
        {
          contexts,
          type: "separator",
          id: `${idprefix}separator-${index}`,
          enabled: false,
        },
        checkError,
      );
    }
  });
}

/** Creates all our context menus.  In MV3, menus persist across service
 * worker restarts (creating them again would fail with duplicate-ID errors),
 * so this is done only when the extension is installed or updated. */
async function createMenus() {
  await browser.contextMenus.removeAll();

  menu(
    "1:",
    ["page"],
    [
      ["show_tab", SHOW_TAB_NAME],
      ...(browser.sidebarAction ? [SHOW_SIDEBAR_OR_TAB] : []),
      ["", ""],
      ["stash_all", $t("stashTabsMenu")],
      ["stash_pinned", $t("stashPinnedTabsMenu")],
      ["stash_one", $t("stashThisTabMenu")],
      ["stash_one_newgroup", $t("stashThisTabToNewGroupMenu")],
      ["", ""],
      ["copy_all", $t("copyTabsToStashMenu")],
      ["copy_one", $t("copyThisTabToStashMenu")],
      ["", ""],
      ["options", $t("optionsMenu")],
    ],
  );

  // Chrome shows at most 6 top-level items in the toolbar button's menu.
  menu(
    "2:",
    ["action"],
    [
      ["show_tab", SHOW_TAB_NAME],
      ...(browser.sidebarAction ? [SHOW_SIDEBAR_OR_TAB] : []),
      ["", ""],
      ["stash_all", $t("stashTabsMenu")],
      ["stash_pinned", $t("stashPinnedTabsMenu")],
      ["copy_all", $t("copyTabsToStashMenu")],
    ],
  );
}

const commands: {[key: string]: (t?: Tab) => Promise<void>} = {
  // NOTE: Several of these commands open the sidebar (on browsers which have
  // one).  We have to open the sidebar before the first "await" call,
  // otherwise we won't actually have permission to do so.
  //
  // Chrome doesn't support the sidebar at all, so there we open the tab
  // instead.

  show_sidebar_or_tab: () =>
    browser.sidebarAction
      ? browser.sidebarAction.open().catch(console.log)
      : commands.show_tab(),

  async show_tab() {
    await show_page("Tab Stash", "stash-list.html");
  },

  async stash_all(tab?: Tab) {
    show_something(model.options.sync.state.open_stash_in);
    await stash_something({what: "all", copy: false, tab});
  },

  async stash_pinned(tab?: Tab) {
    show_something(model.options.sync.state.open_stash_in);
    if (!tab || tab.flattenedPosition === undefined) return;
    const pinnedTabs = model.pinnedTabsInWindow(tab.flattenedPosition.parent);
    if (pinnedTabs.length === 0) return;
    await model.putItemsInFolder({
      items: pinnedTabs,
      toFolder: await model.createStashFolder(),
    });
  },

  async stash_one(tab?: Tab) {
    show_something(model.options.sync.state.open_stash_in);
    await stash_something({what: "single", copy: false, tab});
  },

  async stash_one_newgroup(tab?: Tab) {
    show_something(model.options.sync.state.open_stash_in);
    if (!tab) return;
    await model.putItemsInFolder({
      items: [tab],
      toFolder: await model.createStashFolder(),
    });
  },

  async copy_all(tab?: Tab) {
    show_something(model.options.sync.state.open_stash_in);
    await stash_something({what: "all", copy: true, tab});
  },

  async copy_one(tab?: Tab) {
    show_something(model.options.sync.state.open_stash_in);
    await stash_something({what: "single", copy: true, tab});
  },

  async options() {
    await browser.runtime.openOptionsPage();
  },
};

// Shows the Tab Stash UI in the manner requested by /show_what/.  NOTE that to
// be able to open the sidebar, this function must be invoked in a
// user-initiated event handler context BEFORE any async operations are done.
function show_something(show_what?: ShowWhatOpt) {
  switch (show_what) {
    case "none":
      break;

    case "tab":
      model.attempt(commands.show_tab);
      break;

    case "sidebar":
      model.attempt(commands.show_sidebar_or_tab);
      break;

    default:
      show_setup_page();
      break;
  }
}

async function stash_something(options: {
  what?: StashWhatOpt;
  copy?: boolean;
  tab?: Tab;
}) {
  if (!options.tab || options.tab.flattenedPosition === undefined) return;

  switch (options.what) {
    case "all":
      await model.stashAllTabsInWindow(options.tab.flattenedPosition.parent, {
        copy: !!options.copy,
      });
      break;

    case "single":
      await model.putItemsInFolder({
        items: copyIf(!!options.copy, [options.tab]),
        toFolder: await model.ensureDefaultStashDestFolder(),
      });
      break;

    case "none":
    default:
      break;
  }
}

function show_setup_page() {
  model.attempt(() => show_page($t("setupTabTitle"), "setup.html"));
}

/** Opens one of our pages as a tab in the target window (or switches to it if
 * it's open there already).  If there's no target window because no browser
 * window is open at all (see ensureTargetWindow()), the page gets a new window
 * of its own. */
async function show_page(title: string, path: string) {
  const url = browser.runtime.getURL(path);
  if (model.tabs.targetWindow.value === undefined) {
    await browser.windows.create({url});
    return;
  }
  await model.restoreTabs([{title, url}], {});
}

/** The model opens the stash (and other pages) in the window which has the
 * focus.  But while another app is in front, Chrome reports no focused window
 * at all--e.g. when the shortcut is set to "Global" in
 * chrome://extensions/shortcuts--and showing the stash would then fail with "No
 * target window".  In that case, use the window the user acted in, or else the
 * last-focused one.
 *
 * On macOS, Chrome keeps running after the last window is closed, so there may
 * be no window at all; getLastFocused() fails then, and the target window stays
 * unset (show_page() opens a new window instead). */
async function ensureTargetWindow(model: Model, windowId?: number) {
  if (model.tabs.targetWindow.value !== undefined) return;
  if (windowId === undefined) {
    const win = await browser.windows.getLastFocused().catch(() => undefined);
    windowId = win?.id;
  }
  if (windowId !== undefined) model.tabs.whenWindowFocusChanged(windowId);
}

//
// Top-level/user facing event bindings, which mostly just call commands.  These
// MUST all be registered synchronously (see the comment at the top of this
// file).
//

const handlers = {
  installed() {
    logErrorsFrom(createMenus).catch(() => {});

    // The background page used to GC on every load; keep doing it on install
    // and update.
    return whenReady(m => m.gc());
  },

  startup() {
    // Make sure GC happens at least once per browser session.
    return whenReady(m => m.gc());
  },

  alarm(alarm: Alarms.Alarm) {
    if (alarm.name === GC_ALARM) return whenReady(m => m.gc());
  },

  menuClicked(info: Menus.OnClickData, tab?: BTabs.Tab) {
    return whenReady(async model => {
      // #cast We only ever create menu items with string IDs
      const cmd = (<string>info.menuItemId).replace(/^[^:]*:/, "");
      console.assert(!!commands[cmd]);
      await ensureTargetWindow(model, tab?.windowId);
      const t = tab?.id ? model.tabs.tab(tab.id) : undefined;
      await commands[cmd](t);
    });
  },

  command(command: string) {
    return whenReady(async model => {
      await ensureTargetWindow(model);
      switch (command) {
        case "show_stash":
          await commands.show_tab();
          break;
      }
    });
  },

  actionClicked(tab: BTabs.Tab) {
    return whenReady(async model => {
      await ensureTargetWindow(model, tab.windowId);
      const opts = model.options.sync.state;
      // Special case so the user doesn't think Tab Stash is broken
      if (!opts.browser_action_show || !opts.browser_action_stash) {
        show_setup_page();
        return;
      }

      // There's no point in stashing one of the browser's own pages (new tab,
      // settings, extension pages, including the stash itself), so on those,
      // the button just shows the stash.
      const url = tab.url || tab.pendingUrl || "";
      if (opts.browser_action_stash === "single" && isBrowserPageURL(url)) {
        await commands.show_tab();
        return;
      }

      show_something(opts.browser_action_show);
      await stash_something({
        what: opts.browser_action_stash,
        tab: tab.id !== undefined ? model.tabs.tab(tab.id) : undefined,
      });
    });
  },

  message(msg: unknown) {
    // Sent by the offscreen document which watches the browser's color scheme
    // (see color-scheme/index.ts).  Doesn't need the model.
    if (isColorSchemeMessage(msg)) {
      return logErrorsFrom(() => setActionIcon(msg.colorScheme));
    }
    return undefined; // not ours; don't respond
  },
};

browser.runtime.onInstalled.addListener(handlers.installed);
browser.runtime.onMessage.addListener(handlers.message);
browser.runtime.onStartup.addListener(handlers.startup);
browser.alarms.onAlarm.addListener(handlers.alarm);
browser.contextMenus.onClicked.addListener(handlers.menuClicked);
browser.commands.onCommand.addListener(handlers.command);
browser.action.onClicked.addListener(handlers.actionClicked);

// Exposed for debugging and end-to-end testing from the service worker's
// console: e.g. `handlers.actionClicked(tab)` does exactly what clicking the
// toolbar button in that tab does.
(<any>globalThis).handlers = handlers;

// Make sure the toolbar icon follows the browser's light/dark mode (the
// offscreen document doing this is closed when the browser restarts or the
// extension is updated).
logErrorsFrom(watchColorScheme).catch(() => {});

//
// Everything else needs the model, but isn't triggered by an event which could
// wake up the service worker.
//

logErrorsFrom(async () => {
  const model = await ready;

  //
  // Migrations
  //

  // Delete old DBs that are in the wrong format
  indexedDB.deleteDatabase("cache:favicons");
  indexedDB.deleteDatabase("cache:bookmarks");

  // Tag hidden tabs which were hidden before upgrading to a version of Tab
  // Stash that keeps track of which tabs it was responsible for hiding.
  if (!model.options.local.state.migrated_tab_markers_applied) {
    logErrorsFrom(async () => {
      if (!!browser.tabs.hide && model.bookmarks.stash_root.value) {
        const tabs = await browser.tabs.query({hidden: true});

        await model.bookmarks.loadedStash();

        const stashed_hidden_tabs = tabs.filter(t =>
          model.bookmarks.isURLLoadedInStash(t.url!),
        );

        // This applies the tag as a side effect
        await model.tabs.hide(
          filterMap(stashed_hidden_tabs, t => model.tabs.tab(t.id!)),
        );
      }

      await model.options.local.set({migrated_tab_markers_applied: true});
    }).catch(() => {}); // already logged
  }

  //
  // Make sure the periodic GC alarm exists.  Alarms survive service-worker
  // restarts, but not necessarily browser restarts.
  //

  if (!(await browser.alarms.get(GC_ALARM))) {
    // Hard-coded to a day for now, for people who don't restart their
    // browsers regularly.  If this ever needs to be changed, we can always add
    // an option for it later.
    await browser.alarms.create(GC_ALARM, {
      delayInMinutes: 24 * 60,
      periodInMinutes: 24 * 60,
    });
  }

  //
  // Configure the toolbar button according to the user's settings.
  //

  // Change the toolbar button's title to reflect what it does.
  function setupTitle() {
    model.attempt(async () => {
      let title: string;
      switch (model.options.sync.state.browser_action_stash) {
        case "all":
          title = $t("stashAllTabs");
          break;
        case "single":
          title = $t("stashThisTab");
          break;
        case "none":
          title = $t("showStashedTabsTooltip");
          break;
        default:
          title = $t("setUpTabStashTooltip");
          break;
      }
      await browser.action.setTitle({title});
    });
  }

  setupTitle();
  model.options.sync.onChanged.addListener(setupTitle);

  // The rest of this file deals with hidden tabs, which only exist in browsers
  // that support hiding tabs (i.e. not Chrome, where stashed tabs are simply
  // closed).
  if (!browser.tabs.hide) return;

  //
  // Setup GC events to close hidden tabs which are removed from the stash.
  // This GC is triggered by any bookmark event which could possibly change the
  // set of URLs stored in the stash.
  //
  // We garbage-collect (close) hidden tabs with URLs that correspond to
  // bookmarks which are removed from the stash.  Unfortunately, because
  // Firefox doesn't provide a comprehensive accounting of all bookmarks that
  // are removed (in particular, if a subtree is removed, we only get one
  // notification for the top-level folder and NO information about the
  // children that were deleted), the only way we can reliably identify which
  // hidden tabs to throw away is by diffing the bookmark trees.
  //

  logErrorsFrom(async () => {
    let managed_urls = await model.bookmarks.urlsInStash();

    const close_removed_bookmarks = backingOff(() =>
      model.attempt(async () => {
        // Garbage-collect hidden tabs by diffing the old and new sets of URLs
        // in the tree.
        const new_urls = await model.bookmarks.urlsInStash();

        let removed_urls = new Set();
        for (let url of managed_urls) {
          if (!new_urls.has(url)) removed_urls.add(url);
        }

        await model.tabs.remove(
          model.tabs
            .allTabs()
            .filter(t => t.hidden && removed_urls.has(urlToOpen(t.url))),
        );

        managed_urls = new_urls;
      }),
    );

    browser.bookmarks.onChanged.addListener(close_removed_bookmarks);
    browser.bookmarks.onMoved.addListener(close_removed_bookmarks);
    browser.bookmarks.onRemoved.addListener(close_removed_bookmarks);
  }).catch(() => {}); // already logged

  //
  // Setup a background job to discard (unload, but keep open) hidden tabs that
  // haven't been touched in a while.  See the upstream (Firefox) version of
  // this file for a detailed explanation of the algorithm.
  //

  const discard_old_hidden_tabs = nonReentrant(async function () {
    // We setTimeout() first because the enable/disable flag could change at
    // runtime.
    setTimeout(
      discard_old_hidden_tabs,
      model.options.local.state.autodiscard_interval_min * 60 * 1000,
    );

    if (!model.options.local.state.autodiscard_hidden_tabs) return;

    let now = Date.now();
    let tabs = await browser.tabs.query({discarded: false});
    let tab_count = tabs.length;
    let candidate_tabs = tabs
      .filter(t => t.hidden && t.id !== undefined)
      .filter(t => !t.audible || t.mutedInfo?.muted)
      .sort((a, b) => (a.lastAccessed ?? 0) - (b.lastAccessed ?? 0));

    const min_keep_tabs = model.options.local.state.autodiscard_min_keep_tabs;
    const target_tab_count =
      model.options.local.state.autodiscard_target_tab_count;
    const target_age_ms =
      model.options.local.state.autodiscard_target_age_min * 60 * 1000;

    while (tab_count > min_keep_tabs) {
      let age_cutoff =
        ((target_tab_count - min_keep_tabs) * target_age_ms) /
        (tab_count - min_keep_tabs);

      let oldest_tab = candidate_tabs.pop();
      if (!oldest_tab) break;

      const age = now - (oldest_tab.lastAccessed ?? 0);
      if (age > age_cutoff) {
        --tab_count;
        // #undef We filter no-id tabs out of /candidate_tabs/ above
        await browser.tabs.discard([oldest_tab.id!]);
      } else {
        break;
      }
    }
  });

  setTimeout(
    discard_old_hidden_tabs,
    model.options.local.state.autodiscard_interval_min * 60 * 1000,
  );
}).catch(() => {
  // Already logged by logErrorsFrom(); don't report it again as "Uncaught (in
  // promise)".
});
