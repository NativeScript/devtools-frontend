#!/usr/bin/env bash
# Copyright 2026 The NativeScript Authors. All rights reserved.
# Use of this source code is governed by a BSD-style license that can be
# found in the LICENSE file.
#
# Rebuilds package/ from angular/angular at the Revision in README.chromium,
# with shell-nativescript/ added as devtools/projects/shell-nativescript and
# patches/ applied. Needs git, and bazelisk on PATH (or npx to fetch it).
#
# The checkout lives in out/angular-devtools-src and is reset on every run;
# set ANGULAR_DEVTOOLS_SRC to put it elsewhere.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
root="$(cd "$here/../../.." && pwd)"
src="${ANGULAR_DEVTOOLS_SRC:-$root/out/angular-devtools-src}"
revision="$(sed -n 's/^Revision: //p' "$here/README.chromium")"
[[ "$revision" =~ ^[0-9a-f]{40}$ ]] || { echo "README.chromium has no 40-hex Revision" >&2; exit 1; }

if command -v bazelisk >/dev/null; then
  bazel=(bazelisk)
else
  bazel=(npx --yes @bazel/bazelisk)
fi

if [ ! -d "$src/.git" ]; then
  mkdir -p "$src"
  git -C "$src" init -q
  git -C "$src" remote add origin https://github.com/angular/angular.git
fi
git -C "$src" fetch -q --depth 1 origin "$revision"
git -C "$src" checkout -q --force --detach "$revision"
git -C "$src" clean -q -ffdx

shopt -s nullglob
for patch in "$here"/patches/*.patch; do
  git -C "$src" apply "$patch"
done
cp -R "$here/shell-nativescript" "$src/devtools/projects/shell-nativescript"

(
  cd "$src"
  "${bazel[@]}" build //devtools/projects/shell-nativescript/src/ui:angular-devtools-ui
  # The debug build keeps the backend readable in the app's Sources panel.
  "${bazel[@]}" build --//devtools:debug=true //devtools/projects/shell-nativescript/src/backend:backend_bundle
)

out="$src/dist/bin/devtools/projects/shell-nativescript/src"
# Bazel's outputs are read-only, and so is a package/ an interrupted run copied.
[ ! -e "$here/package" ] || chmod -R u+w "$here/package"
rm -rf "$here/package"
cp -R "$out/ui/angular-devtools-ui" "$here/package"
chmod -R u+w "$here/package"
cp "$out/backend/backend_bundle.js" "$here/package/ns-backend.js"
chmod u+w "$here/package/ns-backend.js"
find "$here/package" -name '*.map' -delete

# BUILD.gn and config/gni/devtools_grd_files.gni list every file the build ships.
built="$(cd "$here" && find package -type f | LC_ALL=C sort)"
listed="$(sed -n 's/^ *"\(package\/[^"]*\)",$/\1/p' "$here/BUILD.gn" | LC_ALL=C sort)"
if [ "$built" != "$listed" ]; then
  echo "package/ no longer matches BUILD.gn; update it and config/gni/devtools_grd_files.gni:" >&2
  diff <(printf '%s\n' "$listed") <(printf '%s\n' "$built") >&2 || true
  exit 1
fi
echo "package/ rebuilt from angular/angular $revision"
