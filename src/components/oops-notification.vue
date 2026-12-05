<template>
  <Notification inactive @dismiss="clearErrorLog">
    <div :class="$style.msg">
      {{ $t("crashRecoverMsg") }}
    </div>

    <details :class="$style.details" @click.stop="">
      <summary>{{ $t("crashDetailsSummary") }}</summary>

      <p>
        {{ $t("crashDetailsHelp") }}
      </p>

      <p>
        <output :class="$style.err_details_list">
          <p :class="$style.environment">
            {{ $t("crashBrowserLabel") }} {{ aboutBrowser }} ({{
              aboutPlatform
            }})<br />
            {{ $t("crashExtensionLabel") }} {{ aboutExtension }}
          </p>

          <p v-for="err of errorLog">
            <span :class="$style.err_summary">{{ err.summary }}</span>
            <br />
            <span :class="$style.err_details">{{ err.details }}</span>
          </p>
        </output>
      </p>
    </details>

    <details :class="$style.details" @click.stop="">
      <summary>{{ $t("crashHideReportsSummary") }}</summary>

      <p>
        {{ $t("crashHideReportsHelp") }}
      </p>

      <p>
        <button @click.stop="hideCrashReports(5 * 60 * 1000)">
          {{ $t("crashHide5Min") }}
        </button>
        <button @click.stop="hideCrashReports(60 * 60 * 1000)">
          {{ $t("crashHide1Hour") }}
        </button>
        <button @click.stop="hideCrashReports(24 * 60 * 60 * 1000)">
          {{ $t("crashHide1Day") }}
        </button>
        <button @click.stop="hideCrashReports(7 * 24 * 60 * 60 * 1000)">
          {{ $t("crashHide1Week") }}
        </button>
      </p>

      <p>{{ $t("crashHideSettingsNote") }}</p>
    </details>
  </Notification>
</template>

<script lang="ts">
import {ref} from "vue";
import browser from "webextension-polyfill";

const aboutBrowser = ref("<Unknown Browser>");
if (browser.runtime.getBrowserInfo) {
  browser.runtime.getBrowserInfo().then(info => {
    aboutBrowser.value = `${info.vendor} ${info.name} ${info.version} ${info.buildID}`;
  });
}

const aboutPlatform = ref("<Unknown Platform>");
if (browser.runtime.getPlatformInfo) {
  browser.runtime.getPlatformInfo().then(info => {
    aboutPlatform.value = `${info.os} ${info.arch}`;
  });
}

const aboutExtension = ref("<Unknown Extension>");
if (browser.management.getSelf) {
  browser.management.getSelf().then(info => {
    aboutExtension.value = `${info.name} ${info.version} (${info.installType})`;
  });
}
</script>

<script setup lang="ts">
import the from "../globals-ui.js";
import {clearErrorLog, errorLog, logErrorsFrom} from "../util/oops.js";
import Notification from "./notification.vue";
import {$t} from "../util/index.js";

const hideCrashReports = (ms: number) =>
  logErrorsFrom(async () => {
    await the.model.options.local.set({
      hide_crash_reports_until: Date.now() + ms,
    });
    clearErrorLog();
  });
</script>

<style module>
.msg {
  margin-bottom: 1em;
}

.details > *:not(summary) {
  margin-left: var(--ctrl-mw);
}

.details > summary {
  border-radius: var(--ctrl-border-radius);
}

.details > summary:hover {
  background-color: var(--userlink-hover-fg);
}

.details > summary:active {
  background-color: var(--userlink-active-fg);
}

.err_details_list {
  user-select: text;
  -moz-user-select: text;
}

.error_log {
  user-select: text;
  -moz-user-select: text;
  cursor: text;
  margin: 0;
}

.environment {
  font-style: italic;
}
.err_summary {
  font-weight: bold;
  white-space: pre-wrap;
}
.err_details {
  padding-left: var(--ctrl-pw);
  border-left: 2px solid var(--ctrl-border-clr);
  white-space: pre-wrap;
}
</style>
