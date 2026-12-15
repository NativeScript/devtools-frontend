/**
 * @license
 * Copyright Google LLC All Rights Reserved.
 *
 * Use of this source code is governed by an MIT-style license that can be
 * found in the LICENSE file at https://angular.dev/license
 */

import createConfig from '../../../../tools/esbuild/esbuild-base.config.mjs';

export default {
  ...(await createConfig({enableLinker: false, optimize: false})),
  format: 'iife',
  // Relative to the Bazel bin directory, which is esbuild's working directory.
  inject: ['devtools/projects/shell-nativescript/src/backend/dom-shim.js'],
};
