// Copyright 2025 The Chromium Authors
// Use of this source code is governed by a BSD-style license that can be
// found in the LICENSE file.

import {assert} from 'chai';
import sinon from 'sinon';

import * as Platform from '../../../../core/platform/platform.js';
import * as SDK from '../../../../core/sdk/sdk.js';
import type * as Protocol from '../../../../generated/protocol.js';
import * as Bindings from '../../../../models/bindings/bindings.js';
import type * as CPUProfile from '../../../../models/cpu_profile/cpu_profile.js';
import * as Workspace from '../../../../models/workspace/workspace.js';
import {
  createTarget,
  deinitializeGlobalVars,
  describeWithEnvironment,
  initializeGlobalVars,
} from '../../../../testing/EnvironmentHelpers.js';
import {setupMockedUISourceCode} from '../../../../testing/UISourceCodeHelpers.js';

import * as PerfUI from './perf_ui.js';

const {urlString} = Platform.DevToolsPath;

describeWithEnvironment('LineLevelProfile', () => {
  before(async () => {
    await initializeGlobalVars();
  });
  after(async () => {
    await deinitializeGlobalVars();
  });

  describe('Helper', () => {
    it('should collect and apply performance decorations', async () => {
      const helper = new PerfUI.LineLevelProfile.Helper(Workspace.UISourceCode.DecoratorType.PERFORMANCE);
      const {sut: uiSourceCode} = setupMockedUISourceCode(urlString`file:///script.js`);

      const target = createTarget();
      const debuggerModel = target.model(SDK.DebuggerModel.DebuggerModel);
      if (!debuggerModel) {
        assert.fail('DebuggerModel not found');
      }

      const debuggerWorkspaceBinding =
          sinon.createStubInstance(Bindings.DebuggerWorkspaceBinding.DebuggerWorkspaceBinding);
      sinon.stub(Bindings.DebuggerWorkspaceBinding.DebuggerWorkspaceBinding, 'instance')
          .returns(debuggerWorkspaceBinding);

      sinon.stub(debuggerModel, 'createRawLocationByURL')
          .returns(new SDK.DebuggerModel.Location(debuggerModel, 'scriptId' as Protocol.Runtime.ScriptId, 4, 9));

      const uiLocation = new Workspace.UISourceCode.UILocation(uiSourceCode, 4, 9);
      debuggerWorkspaceBinding.rawLocationToUILocation.resolves(uiLocation);

      helper.addLocationData(target, urlString`file:///script.js`, {line: 5, column: 10}, 100);
      await helper.update();

      const decorations = uiSourceCode.getDecorationData(Workspace.UISourceCode.DecoratorType.PERFORMANCE);
      assert.isDefined(decorations, 'Decorations should be defined');
      const lineData = decorations.get(5);
      assert.isDefined(lineData, 'Line data should be defined');
      const columnData = lineData.get(10);
      assert.strictEqual(columnData, 100);
    });
  });

  describe('Performance', () => {
    it('maps the profile again on update(), for source maps that attached after initialize()', async () => {
      const {sut: placeholder} = setupMockedUISourceCode(urlString`file:///gen.js:sourcemap`);
      const {sut: authored} = setupMockedUISourceCode(urlString`file:///main.ts`);
      const target = createTarget();
      const debuggerModel = target.model(SDK.DebuggerModel.DebuggerModel);
      if (!debuggerModel) {
        assert.fail('DebuggerModel not found');
      }
      const debuggerWorkspaceBinding =
          sinon.createStubInstance(Bindings.DebuggerWorkspaceBinding.DebuggerWorkspaceBinding);
      sinon.stub(Bindings.DebuggerWorkspaceBinding.DebuggerWorkspaceBinding, 'instance')
          .returns(debuggerWorkspaceBinding);
      sinon.stub(debuggerModel, 'createRawLocationByURL')
          .returns(new SDK.DebuggerModel.Location(debuggerModel, 'scriptId' as Protocol.Runtime.ScriptId, 4, 9));
      debuggerWorkspaceBinding.rawLocationToUILocation.onFirstCall().resolves(
          new Workspace.UISourceCode.UILocation(placeholder, 4, 9));
      debuggerWorkspaceBinding.rawLocationToUILocation.resolves(new Workspace.UISourceCode.UILocation(authored, 1, 2));

      const profile = {
        lines: [0, 5],
        columns: [0, 10],
        samples: [1, 1],
        timestamps: [0, 100],
        nodeByIndex: () => ({scriptId: '0', url: 'file:///gen.js'}),
      } as unknown as CPUProfile.CPUProfileDataModel.CPUProfileDataModel;
      const performance = PerfUI.LineLevelProfile.Performance.instance({forceNew: true});
      performance.initialize([profile], target);
      await new Promise(resolve => setTimeout(resolve, 0));
      assert.isUndefined(authored.getDecorationData(Workspace.UISourceCode.DecoratorType.PERFORMANCE));

      await performance.update();
      const decorations = authored.getDecorationData(Workspace.UISourceCode.DecoratorType.PERFORMANCE);
      assert.strictEqual(decorations?.get(2)?.get(3), 100);
    });
  });
});
