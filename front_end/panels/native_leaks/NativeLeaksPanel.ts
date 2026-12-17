// Copyright 2026 The NativeScript Authors
// Use of this source code is governed by a BSD-style license that can be
// found in the LICENSE file.

import * as SDK from '../../core/sdk/sdk.js';
import * as UI from '../../ui/legacy/legacy.js';

/** Per class: `wrappers` everywhere, then `strong` (iOS), `canaries` (Android) and `states`. */
type ClassCounts = Record<string, Record<string, number>>;

interface Cycle {
  signature: string;
  path: string;
  members: string[];
  uncertain: boolean;
  reasons: string[];
}

interface Report {
  summary: string[];
  cycles: Cycle[];
  hint: string|null;
}

const RUNTIME = 'require("ns:runtime")';
const COUNT_COLUMNS = ['wrappers', 'strong', 'canaries', 'states'];

/**
 * The leak probe of debug NativeScript runtimes (`ns:runtime`): live native object wrappers per
 * class, compared with a baseline, and the JS <-> native reference cycles that keep native
 * objects alive. iOS and Android report in different shapes; both are shown the same way.
 */
export class NativeLeaksPanel extends UI.Panel.Panel implements SDK.TargetManager.Observer {
  #target: SDK.Target.Target|null = null;
  #counts: ClassCounts = {};
  #baseline: ClassCounts|null = null;
  #filter = '';
  readonly #status: HTMLElement;
  readonly #countsTable: HTMLTableElement;
  readonly #cyclesElement: HTMLElement;
  readonly #strict: HTMLInputElement;
  readonly #buttons: HTMLButtonElement[] = [];

  constructor() {
    super('native-leaks');
    const root = this.contentElement;
    root.style.cssText = 'display: block; overflow: auto; padding: 8px 12px; font-size: 12px; user-select: text;';
    const style = document.createElement('style');
    style.textContent = `
      .nl-bar { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-bottom: 8px; }
      .nl-bar button { padding: 3px 10px; }
      .nl-status { color: var(--sys-color-token-subtle); margin: 4px 0 8px; white-space: pre-wrap; }
      .nl-status.error { color: var(--sys-color-error); }
      h3 { font-size: 13px; margin: 14px 0 6px; }
      .nl-filter { display: block; width: 100%; max-width: 320px; box-sizing: border-box; margin-bottom: 6px; }
      table { border-collapse: collapse; width: 100%; max-width: 720px; }
      td:first-child { overflow-wrap: break-word; }
      th, td { text-align: left; padding: 2px 0 2px 8px; border-bottom: 1px solid var(--sys-color-divider); }
      th { font-weight: 600; cursor: default; }
      td.num, th.num { width: 1%; white-space: nowrap; text-align: right; font-variant-numeric: tabular-nums; }
      td.grew { color: var(--sys-color-error); font-weight: 600; }
      td.shrank { color: var(--sys-color-green); }
      .nl-cycle { border: 1px solid var(--sys-color-divider); border-radius: 4px; padding: 6px 8px; margin: 6px 0; }
      .nl-cycle .sig { font-weight: 600; word-break: break-all; }
      .nl-cycle .badge { font-size: 11px; padding: 0 5px; border-radius: 3px; margin-left: 6px;
        background: var(--sys-color-surface-yellow); color: var(--sys-color-on-surface-yellow); }
      .nl-cycle .members { margin: 4px 0; display: flex; gap: 4px; flex-wrap: wrap; }
      .nl-cycle .members span { background: var(--sys-color-neutral-container); border-radius: 3px; padding: 0 5px; }
      .nl-cycle pre { margin: 4px 0 0; white-space: pre-wrap; word-break: break-all; color: var(--sys-color-token-subtle); }
    `;
    root.appendChild(style);

    const bar = root.createChild('div', 'nl-bar');
    this.#addButton(bar, 'Refresh counts', () => this.#refreshCounts());
    this.#addButton(bar, 'Set baseline', async () => {
      await this.#refreshCounts();
      this.#baseline = this.#counts;
      this.#renderCounts();
    });
    this.#addButton(bar, 'Find leak cycles', () => this.#findCycles());
    const strictLabel = bar.createChild('label');
    this.#strict = strictLabel.createChild('input');
    this.#strict.type = 'checkbox';
    strictLabel.append(' Strict');
    strictLabel.title = 'iOS: also report cycles through objects whose retains the probe can only partly explain';

    this.#status = root.createChild('div', 'nl-status');
    root.createChild('h3').textContent = 'Live wrappers per class';
    const filter = root.createChild('input', 'nl-filter');
    filter.type = 'search';
    filter.placeholder = 'Filter classes';
    filter.addEventListener('input', () => {
      this.#filter = filter.value.toLowerCase();
      this.#renderCounts();
    });
    this.#countsTable = root.createChild('table');
    root.createChild('h3').textContent = 'Leak cycles';
    this.#cyclesElement = root.createChild('div');
    this.#cyclesElement.textContent = 'Not searched yet. Searching takes a full heap snapshot and pauses the app meanwhile.';

    SDK.TargetManager.TargetManager.instance().observeTargets(this);
  }

  targetAdded(target: SDK.Target.Target): void {
    if (target === SDK.TargetManager.TargetManager.instance().primaryPageTarget()) {
      this.#target = target;
      this.#counts = {};
      this.#baseline = null;
      if (this.isShowing()) {
        void this.#refreshCounts();
      }
    }
  }

  targetRemoved(target: SDK.Target.Target): void {
    if (target === this.#target) {
      this.#target = null;
    }
  }

  override wasShown(): void {
    super.wasShown();
    void this.#refreshCounts();
  }

  #addButton(parent: Element, label: string, action: () => Promise<void>): void {
    const button = parent.createChild('button');
    button.textContent = label;
    button.addEventListener('click', async () => {
      for (const each of this.#buttons) {
        each.disabled = true;
      }
      try {
        await action();
      } finally {
        for (const each of this.#buttons) {
          each.disabled = false;
        }
      }
    });
    this.#buttons.push(button);
  }

  #setStatus(text: string, error = false): void {
    this.#status.textContent = text;
    this.#status.classList.toggle('error', error);
  }

  async #evaluate(expression: string): Promise<{value?: unknown, error?: string}> {
    if (!this.#target) {
      return {error: 'No app is attached.'};
    }
    const response = await this.#target.runtimeAgent().invoke_evaluate(
        {expression, returnByValue: true, silent: true, includeCommandLineAPI: true});
    if (response.getError()) {
      return {error: response.getError()};
    }
    if (response.exceptionDetails) {
      const description = response.exceptionDetails.exception?.description ?? response.exceptionDetails.text;
      return {error: description.split('\n')[0]};
    }
    return {value: response.result?.value};
  }

  async #refreshCounts(): Promise<void> {
    const {value, error} = await this.#evaluate(`${RUNTIME}.getWrapperClassCounts()`);
    if (error) {
      this.#setStatus(`${error}\nThe leak probe ships in debug builds only.`, true);
      return;
    }
    this.#counts = (value ?? {}) as ClassCounts;
    const total = Object.values(this.#counts).reduce((sum, counts) => sum + (counts.wrappers ?? 0), 0);
    this.#setStatus(`${total} wrappers of ${Object.keys(this.#counts).length} classes` +
        (this.#baseline ? '; changes are since the baseline.' : '. Set a baseline, repeat a journey, then refresh.'));
    this.#renderCounts();
  }

  #renderCounts(): void {
    const table = this.#countsTable;
    table.removeChildren();
    const columns = COUNT_COLUMNS.filter(column => Object.values(this.#counts).some(counts => column in counts));
    const header = table.createChild('tr');
    header.createChild('th').textContent = 'Class';
    for (const column of columns) {
      const cell = header.createChild('th', 'num');
      cell.textContent = column[0].toUpperCase() + column.slice(1);
    }
    if (this.#baseline) {
      header.createChild('th', 'num').textContent = 'Δ';
    }
    const delta = (name: string): number =>
        (this.#counts[name]?.wrappers ?? 0) - (this.#baseline?.[name]?.wrappers ?? 0);
    const names = new Set([...Object.keys(this.#counts), ...Object.keys(this.#baseline ?? {})]);
    const rows = [...names]
                     .filter(name => !this.#filter || name.toLowerCase().includes(this.#filter))
                     .sort((a, b) => delta(b) - delta(a) || (this.#counts[b]?.wrappers ?? 0) - (this.#counts[a]?.wrappers ?? 0) ||
                               a.localeCompare(b));
    for (const name of rows) {
      const row = table.createChild('tr');
      row.createChild('td').textContent = name;
      for (const column of columns) {
        row.createChild('td', 'num').textContent = String(this.#counts[name]?.[column] ?? 0);
      }
      if (this.#baseline) {
        const change = delta(name);
        const cell = row.createChild('td', `num ${change > 0 ? 'grew' : change < 0 ? 'shrank' : ''}`);
        cell.textContent = change > 0 ? `+${change}` : String(change);
      }
    }
  }

  async #findCycles(): Promise<void> {
    this.#cyclesElement.textContent = 'Searching…';
    const options = this.#strict.checked ? '{strict: true}' : '';
    const started = Date.now();
    const {value, error} = await this.#evaluate(`${RUNTIME}.findLeakCycles(${options})`);
    if (error) {
      this.#cyclesElement.textContent = error;
      return;
    }
    const report = normalizeReport(value as Record<string, unknown>);
    this.#cyclesElement.removeChildren();
    const summary = this.#cyclesElement.createChild('div', 'nl-status');
    summary.textContent = [...report.summary, `${Date.now() - started} ms round trip`].join(' · ');
    if (report.hint) {
      this.#cyclesElement.createChild('div', 'nl-status').textContent = report.hint;
    }
    if (!report.cycles.length) {
      this.#cyclesElement.createChild('div').textContent = 'No leak cycles found.';
    }
    for (const cycle of report.cycles) {
      const element = this.#cyclesElement.createChild('div', 'nl-cycle');
      const title = element.createChild('div');
      title.createChild('span', 'sig').textContent = cycle.signature;
      if (cycle.uncertain) {
        const badge = title.createChild('span', 'badge');
        badge.textContent = 'uncertain';
        badge.title = cycle.reasons.join('\n');
      }
      const members = element.createChild('div', 'members');
      for (const member of cycle.members) {
        members.createChild('span').textContent = member;
      }
      element.createChild('pre').textContent = cycle.path;
    }
    void this.#refreshCounts();
  }
}

function normalizeReport(raw: Record<string, unknown>): Report {
  const memberName = (member: unknown): string => {
    if (typeof member === 'string') {
      return member;
    }
    const {className, address} = member as {className: string, address: string};
    return `${className} ${address}`;
  };
  const rawCycles = (raw.cycles ?? []) as Array<Record<string, unknown>>;
  const cycles = rawCycles.map(cycle => ({
                                 signature: String(cycle.signature ?? ''),
                                 // Android gives the path as alternating node and edge labels.
                                 path: Array.isArray(cycle.path) ? cycle.path.join(' → ') : String(cycle.path ?? ''),
                                 members: ((cycle.members ?? []) as unknown[]).map(memberName),
                                 uncertain: Boolean(cycle.uncertain),
                                 reasons: (cycle.reasons ?? []) as string[],
                               }));
  const summary = [`${cycles.length} cycle${cycles.length === 1 ? '' : 's'}`, `mode ${raw.mode}${raw.strict ? ' (strict)' : ''}`];
  let hint: string|null = null;
  if ('nativeObjects' in raw) {
    summary.push(`${raw.nativeObjects} native objects`);
    if (raw.changedNativeObjects) {
      summary.push(`${raw.changedNativeObjects} freed while probing`);
    }
    summary.push(`snapshot ${Math.round(Number(raw.snapshotMs))} ms, analysis ${Math.round(Number(raw.analysisMs))} ms`);
    const cutOffs = raw.cutOffs as Record<string, number>| undefined;
    const cut = Object.entries(cutOffs ?? {}).filter(([, count]) => count > 0);
    if (raw.truncated || cut.length) {
      hint = 'The walk stopped short' + (raw.truncated ? ' (object limit)' : '') +
          (cut.length ? ` (${cut.map(([what, count]) => `${what} ${count}`).join(', ')})` : '') +
          '; cycles past those limits are not seen.';
    }
  } else {
    summary.push(`${raw.leaked ?? 0} leaked Java objects (${raw.leakedOutsideCycles ?? 0} outside cycles)`);
    if (raw.probed !== undefined) {
      summary.push(`${raw.probed} probed`);
    }
    if (raw.durationMs !== undefined) {
      summary.push(`${Math.round(Number(raw.durationMs))} ms`);
    }
    if (raw.truncated) {
      hint = 'The search hit its limits; some leaked objects are not on a reported cycle.';
    }
    if (raw.mode === 'resurrecting') {
      hint = 'In "resurrecting" mode the runtime breaks JS <-> Java cycles itself, so there is nothing to report.';
    }
  }
  return {summary, cycles, hint};
}
