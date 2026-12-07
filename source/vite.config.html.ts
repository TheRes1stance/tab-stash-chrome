import base from "./vite.config.base";

base.build!.rollupOptions!.input = {
  "color-scheme": "src/color-scheme.html",
  "deleted-items": "src/deleted-items.html",
  restore: "src/restore.html",
  setup: "src/setup.html",
  "stash-list": "src/stash-list.html",
  options: "src/options.html",
};

export default base;
