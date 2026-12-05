<template>
  <main>
    <transition-group
      tag="aside"
      class="notification-overlay"
      appear
      name="notification"
    >
      <OopsNotification key="oops" v-if="showCrashReport" />
    </transition-group>

    <section>
      <button
        v-if="local.hide_crash_reports_until ?? 0 > Date.now()"
        @click.stop="showCrashReports"
      >
        {{ $t("stopHidingCrashReports") }}
      </button>
    </section>

    <hr />

    <h4>{{ $t("behaviorTitle") }}</h4>

    <section>
      <label>{{ $t("whenToolbarClicked") }}</label>
      <ul>
        <li>
          <select id="browser_action_stash" v-model="sync.browser_action_stash">
            <option value="all">{{ $t("stashAllTabs") }}</option>
            <option value="single">{{ $t("stashActiveTab") }}</option>
            <option value="none">{{ $t("dontStashTabs") }}</option>
          </select>
          {{ $t("and") }}
          <select id="browser_action_show" v-model="sync.browser_action_show">
            <option v-if="model.hasSidebar()" value="sidebar">
              {{ $t("showInSidebar") }}
            </option>
            <option value="tab">{{ $t("showInTab") }}</option>
            <option value="none">{{ $t("dontShowStash") }}</option>
          </select>
        </li>
      </ul>
    </section>

    <section>
      <label>{{ $t("whenStashingFromMenu") }}</label>
      <ul>
        <li v-if="model.hasSidebar()">
          <label for="open_stash_in_sidebar">
            <input
              type="radio"
              name="open_stash_in"
              id="open_stash_in_sidebar"
              v-model="sync.open_stash_in"
              value="sidebar"
            />
            {{ $t("showStashInSidebar") }}
          </label>
        </li>
        <li>
          <label for="open_stash_in_tab">
            <input
              type="radio"
              name="open_stash_in"
              id="open_stash_in_tab"
              v-model="sync.open_stash_in"
              value="tab"
            />
            {{ $t("showStashInTab") }}
          </label>
        </li>
        <li>
          <label for="open_stash_in_none">
            <input
              type="radio"
              name="open_stash_in"
              id="open_stash_in_none"
              v-model="sync.open_stash_in"
              value="none"
            />
            {{ $t("dontShowStashOption") }}
          </label>
        </li>
      </ul>
    </section>

    <section>
      <label>{{ $t("whenStashingAllTabs") }}</label>
      <ul>
        <li>
          <label for="stash_include_pinned">
            <input
              type="checkbox"
              id="stash_include_pinned"
              v-model="sync.stash_include_pinned"
            />
            {{ $t("includePinnedTabs") }}
          </label>
        </li>
      </ul>
    </section>

    <section>
      <label>{{ $t("whenStashingSingleTab") }}</label>
      <ul>
        <li>
          <label
            for="new_folder_timeout_min"
            :title="$t('newFolderTimeoutTitle')"
          >
            {{ $t("appendToTopGroupPrefix") }}
            <input
              type="number"
              id="new_folder_timeout_min"
              v-model="sync.new_folder_timeout_min"
              min="0"
            />
            {{ $t("minutes") }}
          </label>
        </li>
      </ul>
    </section>

    <section>
      <label>{{ $t("whenRestoringGroups") }}</label>
      <ul>
        <li>
          <label for="restore_folders_into_tab_groups">
            <input
              type="radio"
              name="restore_folders_into"
              id="restore_folders_into_tab_groups"
              v-model="sync.restore_folders_into"
              value="tab-groups"
            />
            {{ $t("restoreGroupsIntoTabGroups") }}
          </label>
        </li>
        <li>
          <label for="restore_folders_into_target_window">
            <input
              type="radio"
              name="restore_folders_into"
              id="restore_folders_into_target_window"
              v-model="sync.restore_folders_into"
              value="target-window"
            />
            {{ $t("restoreGroupsIntoTargetWindow") }}
          </label>
        </li>
      </ul>
    </section>

    <hr />

    <h4>{{ $t("appearanceTitle") }}</h4>

    <section class="two-col">
      <label for="ui_metrics">{{ $t("spacingAndFonts") }}</label>
      <select id="ui_metrics" v-model="sync.ui_metrics">
        <option value="normal">{{ $t("themeNormal") }}</option>
        <option value="compact">{{ $t("themeCompact") }}</option>
      </select>

      <label for="ui_theme">{{ $t("themeLabel") }}</label>
      <select id="ui_theme" v-model="sync.ui_theme">
        <option value="system">{{ $t("themeSystem") }}</option>
        <option value="light">{{ $t("themeLight") }}</option>
        <option value="dark">{{ $t("themeDark") }}</option>
      </select>

      <label for="show_open_tabs">{{ $t("showWhichOpenTabs") }}</label>
      <select
        id="show_open_tabs"
        v-model="sync.show_open_tabs"
        :title="$t('showOpenTabsTitle')"
      >
        <option value="unstashed">{{ $t("unstashedTabsOnly") }}</option>
        <option value="all">{{ $t("stashedAndUnstashedTabs") }}</option>
      </select>

      <label for="show_new_folders">{{ $t("showNewGroups") }}</label>
      <select id="show_new_folders" v-model="sync.show_new_folders">
        <option value="expanded">{{ $t("expanded") }}</option>
        <option value="collapsed">{{ $t("collapsed") }}</option>
      </select>
    </section>

    <hr />

    <h4>{{ $t("privacyTitle") }}</h4>

    <section>
      <label>{{ $t("whenDeletingItems") }}</label>
      <ul>
        <li>
          <label for="deleted_items_expiration_days">
            {{ $t("rememberDeletedItemsPrefix") }}
            <input
              type="number"
              id="deleted_items_expiration_days"
              v-model="sync.deleted_items_expiration_days"
              min="1"
            />
            {{ $t("days") }}
          </label>
        </li>
      </ul>
    </section>

    <hr />

    <h4>{{ $t("confirmationsTitle") }}</h4>

    <section>
      <li>
        <label for="confirm_close_open_tabs">
          <input
            type="checkbox"
            id="confirm_close_open_tabs"
            v-model="local.confirm_close_open_tabs"
          />
          {{ $t("confirmCloseTabs") }}
        </label>
      </li>
    </section>
  </main>
</template>

<script lang="ts">
import {
  computed,
  defineComponent,
  type PropType,
  type WritableComputedRef,
} from "vue";

import * as Options from "../model/options.js";
import {required, $t} from "../util/index.js";
import {logErrorsFrom} from "../util/oops.js";

import OopsNotification from "../components/oops-notification.vue";

function prop<
  M extends Options.SyncModel | Options.LocalModel,
  N extends keyof M["state"],
>(model: M, name: N): WritableComputedRef<M["state"][N]> {
  return computed({
    get(): M["state"][N] {
      return model.state[name as keyof typeof model.state];
    },
    set(v: M["state"][N]) {
      logErrorsFrom(() => model.set({[name]: v}));
    },
  });
}

function options(model: Options.Model): {
  sync: Options.SyncState;
  local: Options.LocalState;
} {
  const ret = {sync: {} as any, local: {} as any};

  for (const k of Object.keys(Options.SYNC_DEF)) {
    ret.sync[k] = prop(model.sync, k as keyof Options.SyncState);
  }
  for (const k of Object.keys(Options.LOCAL_DEF)) {
    ret.local[k] = prop(model.local, k as keyof Options.LocalState);
  }

  return ret;
}

export default defineComponent({
  components: {OopsNotification},

  props: {
    model: required(Object as PropType<Options.Model>),
  },

  data() {
    return options(this.model);
  },

  computed: {
    showCrashReport(): boolean {
      return this.model.showCrashReport.value;
    },
  },

  // The toolbar button has to do *something*, so if the user turns off both
  // stashing and showing the stash, turn the other one back on.  (Upstream
  // disabled the conflicting choice instead, which left users wondering why
  // e.g. "Don't stash any tabs" couldn't be selected.)
  watch: {
    "sync.browser_action_stash"(val: Options.StashWhatOpt) {
      if (
        val === "none" &&
        this.model.sync.state.browser_action_show === "none"
      ) {
        logErrorsFrom(() => this.model.sync.set({browser_action_show: "tab"}));
      }
    },

    "sync.browser_action_show"(val: Options.ShowWhatOpt) {
      if (
        val === "none" &&
        this.model.sync.state.browser_action_stash === "none"
      ) {
        logErrorsFrom(() =>
          this.model.sync.set({browser_action_stash: "single"}),
        );
      }
    },
  },

  methods: {
    $t,

    local_def() {
      return Options.LOCAL_DEF;
    },
    sync_def() {
      return Options.SYNC_DEF;
    },

    showCrashReports() {
      logErrorsFrom(() =>
        this.model.local.set({hide_crash_reports_until: undefined}),
      );
    },
  },
});
</script>

<style></style>
