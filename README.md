# NativeScript DevTools frontend

This is the NativeScript fork of the Chrome DevTools frontend, used by
[NativeScript DevTools](https://github.com/NativeScript/devtools). It adds an `ns_app` entrypoint
(`ns_app.html`) with panels for NativeScript apps, next to the stock entrypoints.

### What the fork changes

- NativeScript code lives in its own directories: `front_end/entrypoints/ns_app`,
  `front_end/panels/angular_devtools`, `front_end/panels/native_leaks`, and Angular DevTools in
  `front_end/third_party/angular-devtools`: the build in `package/`, and its NativeScript shell and
  `build.sh`, which builds it from upstream angular/angular (see its `README.chromium`).
  New files there carry `Copyright 2026 The NativeScript Authors`.
- Edits to upstream files are kept small, and the generic ones are worth sending upstream:
  every one of them is a potential conflict at the next sync.
- Each change lands as one squashed commit on `main`.

### Syncing with upstream

`main` follows a Chromium release branch, `chromium/<n>`, matching the Chromium of the Electron
that NativeScript DevTools ships, not upstream `main`. To move to a new branch:

1. On a `repo-sync` branch, `git merge chromedevtools/chromium/<n>` (with `chromedevtools` the
   upstream remote) and resolve the conflicts.
2. Build (see below), then open NativeScript DevTools against an iOS and an Android app.
3. Merge the pull request with a merge commit, never squashed, so `main` keeps upstream's
   history and later merges stay small.
4. Tag the merge commit `sync-chromium-<n>`. `git tag --merged main 'sync-chromium-*'` shows the
   branches synced so far.

### Building and releasing

Builds need a gclient checkout with [depot_tools](https://commondatastorage.googleapis.com/chrome-infra-docs/flat/depot_tools/docs/html/depot_tools_tutorial.html) on `PATH`:

```sh
gn gen out/Release --args='is_official_build=true'
autoninja -C out/Release   # output: out/Release/gen/front_end
```

Pushing a `release-<n>.<build>` tag (for example `release-8078.1`) runs
`.github/workflows/ns-release.yml`, which makes that build and attaches it to a GitHub
release as `devtools-frontend.tar.gz`, with its SHA-256 and a `BUILD_INFO` naming the commit.
NativeScript DevTools pins a release by tag and checksum.

## Chrome DevTools frontend

<!-- [START badges] -->

[![npm package](https://img.shields.io/npm/v/chrome-devtools-frontend.svg)](https://npmjs.org/package/chrome-devtools-frontend)

<!-- [END badges] -->

The client-side of the Chrome DevTools, including all TypeScript & CSS to run the DevTools webapp.

### Source code and documentation

The frontend is available on [chromium.googlesource.com]. Check out the [Chromium DevTools
documentation] for instructions to [set up], use, and maintain a DevTools front-end checkout,
as well as design guidelines, and architectural documentation.

- DevTools user documentation: [devtools.chrome.com](https://devtools.chrome.com)
- Debugger protocol documentation: [chromedevtools.github.io/devtools-protocol](https://chromedevtools.github.io/devtools-protocol)
- Awesome Chrome DevTools: [github.com/paulirish/awesome-chrome-devtools](https://github.com/paulirish/awesome-chrome-devtools)
- Contributing to Chrome DevTools: [goo.gle/devtools-contribution-guide](http://goo.gle/devtools-contribution-guide)
- Contributing To Chrome DevTools Protocol: [goo.gle/devtools-contribution-guide-cdp](https://goo.gle/devtools-contribution-guide-cdp)

### Source mirrors

DevTools frontend repository is mirrored on [GitHub](https://github.com/ChromeDevTools/devtools-frontend).

DevTools frontend is also available on NPM as the [chrome-devtools-frontend](https://www.npmjs.com/package/chrome-devtools-frontend) package. It's not currently available via CJS or ES modules, so consuming this package in other tools may require [some effort](https://github.com/paulirish/devtools-timeline-model/blob/master/index.js).

The version number of the npm package (e.g. `1.0.373466`) refers to the Chromium commit position of latest frontend git commit. It's incremented with every Chromium commit, however the package is updated roughly daily.

### Getting in touch

- [@ChromeDevTools] on Twitter
- Chrome DevTools mailing list: [g/google-chrome-developer-tools]
- File a new DevTools ticket: [goo.gle/devtools-bug]

There are a few options to keep an eye on the latest and greatest of DevTools development:

- Follow [What's new in DevTools].
- Follow [Umar's Dev Tips].
- Follow these individual Twitter accounts:
  [@umaar](https://x.com/umaar),
  [@malyw](https://x.com/malyw),
  [@kdzwinel](https://x.com/kdzwinel),
  [@addyosmani](https://x.com/addyosmani),
  [@paul_irish](https://x.com/paul_irish),
  [@samccone](https://x.com/samccone),
  [@mathias](https://x.com/ziyunfei),
  [@mattzeunert](https://x.com/mattzeunert),
  [@PrashantPalikhe](https://x.com/PrashantPalikhe),
  [@ziyunfei](https://x.com/ziyunfei), and
  [@bmeurer](https://x.com/bmeurer).
- Follow to [g/devtools-reviews@chromium.org] mailing list for all reviews of pending code,
  and [view the log], or follow [@DevToolsCommits] on Twitter.
- Checkout [all open DevTools tickets] on crbug.com
- Use Chrome Canary and poke around the experiments.

  [Chromium DevTools documentation]: http://goo.gle/chromium-devtools
  [set up]: https://chromium.googlesource.com/devtools/devtools-frontend/+/main/docs/get_the_code.md
  [chromium.googlesource.com]: https://chromium.googlesource.com/devtools/devtools-frontend
  [What's new in DevTools]: https://developer.chrome.com/docs/devtools/news
  [Umar's Dev Tips]: https://umaar.com/dev-tips
  [g/devtools-reviews@chromium.org]: https://groups.google.com/a/chromium.org/forum/#!forum/devtools-reviews
  [view the log]: https://chromium.googlesource.com/devtools/devtools-frontend/+log/main
  [@ChromeDevTools]: http://x.com/ChromeDevTools
  [@DevToolsCommits]: http://x.com/DevToolsCommits
  [all open DevTools tickets]: http://goo.gle/devtools-bugs
  [g/google-chrome-developer-tools]: https://groups.google.com/forum/#!forum/google-chrome-developer-tools
  [goo.gle/devtools-bug]: http://goo.gle/devtools-bug
