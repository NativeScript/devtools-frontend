// Copyright 2026 The NativeScript Authors
// Use of this source code is governed by a BSD-style license that can be
// found in the LICENSE file.

import {assert} from 'chai';
import sinon from 'sinon';

import * as Common from '../../core/common/common.js';
import * as SDK from '../../core/sdk/sdk.js';
import * as Protocol from '../../generated/protocol.js';
import {renderElementIntoDOM} from '../../testing/DOMHelpers.js';
import {createTarget, describeWithEnvironment} from '../../testing/EnvironmentHelpers.js';
import {createViewFunctionStub} from '../../testing/ViewFunctionHelpers.js';

import * as Screencast from './screencast.js';

const {ScreencastView, BORDERS_SIZE} = Screencast.ScreencastView;
const {LEFT, RIGHT} = {
  LEFT: Screencast.ScreencastRotation.TurnDirection.LEFT,
  RIGHT: Screencast.ScreencastRotation.TurnDirection.RIGHT,
};

const UDID = 'C67ADF66-B7EC-4A40-9CFF-346FAEFCC4A4';
const DEVICE_KEY = `ios-simulator:${UDID}`;
/** An iPhone 16 Pro in points; the framebuffer keeps this portrait shape in every orientation. */
const DEVICE_WIDTH = 393;
const DEVICE_HEIGHT = 852;

function portraitFrame(): string {
  const canvas = document.createElement('canvas');
  canvas.width = DEVICE_WIDTH;
  canvas.height = DEVICE_HEIGHT;
  return canvas.toDataURL('image/jpeg').replace(/^data:image\/jpeg;base64,/, '');
}

function frameMetadata(): Protocol.Page.ScreencastFrameMetadata {
  return {
    offsetTop: 0,
    pageScaleFactor: 1,
    deviceWidth: DEVICE_WIDTH,
    deviceHeight: DEVICE_HEIGHT,
    scrollOffsetX: 0,
    scrollOffsetY: 0,
  };
}

function mouseEvent(type: string, offsetX: number, offsetY: number): MouseEvent {
  const event = new MouseEvent(type);
  Object.defineProperty(event, 'offsetX', {value: offsetX});
  Object.defineProperty(event, 'offsetY', {value: offsetY});
  return event;
}

async function waitFor(condition: () => boolean): Promise<void> {
  for (let i = 0; i < 100 && !condition(); i++) {
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  assert.isTrue(condition());
}

function rotationSetting(): Common.Settings.Setting<Record<string, number>> {
  return Common.Settings.Settings.instance().createSetting<Record<string, number>>('ns-screencast-rotation', {});
}

describeWithEnvironment('ScreencastView rotation', () => {
  beforeEach(() => {
    rotationSetting().set({});
  });

  function createView(targetId = `ios-simulator:${UDID}:org.nativescript.recipebox#1`) {
    const target = createTarget({id: targetId as Protocol.Target.TargetID});
    const screenCaptureModel = target.model(SDK.ScreenCaptureModel.ScreenCaptureModel);
    const domModel = target.model(SDK.DOMModel.DOMModel);
    const overlayModel = target.model(SDK.OverlayModel.OverlayModel);
    assert.exists(screenCaptureModel);
    assert.exists(domModel);
    assert.exists(overlayModel);
    const startScreencast = sinon.stub(screenCaptureModel, 'startScreencast').resolves(1);
    sinon.stub(screenCaptureModel, 'stopScreencast');
    sinon.stub(overlayModel.defaultHighlighter(), 'setInspectMode').resolves();
    sinon.stub(overlayModel.defaultHighlighter(), 'highlightInOverlay');
    const view = createViewFunctionStub(ScreencastView);
    const widget = new ScreencastView(screenCaptureModel, undefined, view);
    return {widget, view, startScreencast, domModel};
  }

  async function showFrame(widget: Screencast.ScreencastView.ScreencastView,
                           view: ReturnType<typeof createViewFunctionStub<typeof ScreencastView>>,
                           startScreencast: sinon.SinonStub) {
    widget.initialize();
    renderElementIntoDOM(widget, {width: 800, height: 600});
    widget.element.style.width = '800px';
    widget.element.style.height = '600px';
    await waitFor(() => startScreencast.called);
    const onFrame = startScreencast.lastCall.args[5];
    onFrame(portraitFrame(), frameMetadata());
    await waitFor(() => Boolean(view.input?.viewportWidth));
  }

  it('shows the rotate buttons for apps', async () => {
    const {widget, view} = createView();
    widget.requestUpdate();
    await widget.updateComplete;
    assert.isTrue(view.input.showRotate);
    assert.isFalse(view.input.showNavigation);
    assert.strictEqual(view.input.rotation, 0);
  });

  it('turns right clockwise and left counter-clockwise, persisting the angle for the device', async () => {
    const {widget, view} = createView();
    widget.requestUpdate();
    await widget.updateComplete;

    view.input.onRotateClick(RIGHT);
    await widget.updateComplete;
    assert.strictEqual(view.input.rotation, 90);
    assert.deepEqual(rotationSetting().get(), {[DEVICE_KEY]: 90});

    view.input.onRotateClick(LEFT);
    view.input.onRotateClick(LEFT);
    await widget.updateComplete;
    assert.strictEqual(view.input.rotation, 270);
    assert.deepEqual(rotationSetting().get(), {[DEVICE_KEY]: 270});

    view.input.onRotateClick(RIGHT);
    await widget.updateComplete;
    assert.strictEqual(view.input.rotation, 0);
    assert.deepEqual(rotationSetting().get(), {});
  });

  it('restores the angle for the same device after an app restart or for another app', async () => {
    rotationSetting().set({[DEVICE_KEY]: 270});
    for (const targetId
             of [`ios-simulator:${UDID}:org.nativescript.recipebox#2`, `ios-simulator:${UDID}:org.other#1`]) {
      const {widget, view} = createView(targetId);
      widget.requestUpdate();
      await widget.updateComplete;
      assert.strictEqual(view.input.rotation, 270, targetId);
    }
    const {widget, view} = createView('ios-simulator:OTHER-UDID:org.nativescript.recipebox#1');
    widget.requestUpdate();
    await widget.updateComplete;
    assert.strictEqual(view.input.rotation, 0);
  });

  it('lays a quarter-turned frame out landscape and asks for frames that fit it', async () => {
    const {widget, view, startScreencast} = createView();
    await showFrame(widget, view, startScreencast);
    const portrait = {
      width: parseFloat(view.input.viewportWidth ?? ''),
      height: parseFloat(view.input.viewportHeight ?? ''),
    };
    assert.isAbove(portrait.height, portrait.width);
    const [, , portraitMaxWidth, portraitMaxHeight] = startScreencast.lastCall.args;

    startScreencast.resetHistory();
    view.input.onRotateClick(RIGHT);
    await widget.updateComplete;
    const landscape = {
      width: parseFloat(view.input.viewportWidth ?? ''),
      height: parseFloat(view.input.viewportHeight ?? ''),
    };
    assert.isAbove(landscape.width, landscape.height);
    const zoom = (landscape.width - BORDERS_SIZE) / DEVICE_HEIGHT;
    assert.closeTo((landscape.height - BORDERS_SIZE) / DEVICE_WIDTH, zoom, 1e-6);

    await waitFor(() => startScreencast.called);
    const [, , maxWidth, maxHeight] = startScreencast.lastCall.args;
    assert.strictEqual(maxWidth, portraitMaxHeight);
    assert.strictEqual(maxHeight, portraitMaxWidth);
  });

  for (const rotation of [90, 270] as const) {
    it(`hit-tests inspect clicks in the app's landscape points at ${rotation}°`, async () => {
      rotationSetting().set({[DEVICE_KEY]: rotation});
      const {widget, view, startScreencast, domModel} = createView();
      await showFrame(widget, view, startScreencast);
      const zoom = (parseFloat(view.input.viewportWidth ?? '') - BORDERS_SIZE) / DEVICE_HEIGHT;
      const nodeForLocation = sinon.stub(domModel, 'nodeForLocation').resolves(null);
      await widget.setInspectMode(Protocol.Overlay.InspectMode.SearchForNode, {});

      // Near the right edge of the landscape preview: beyond the portrait width.
      view.input.onCanvasMouseEvent(mouseEvent('click', 800 * zoom, 300 * zoom));
      await waitFor(() => nodeForLocation.called);
      const [x, y] = nodeForLocation.lastCall.args;
      assert.closeTo(x, 800, 1);
      assert.closeTo(y, 300, 1);
    });
  }

  it('draws the app\'s landscape box model on the landscape preview', async () => {
    rotationSetting().set({[DEVICE_KEY]: 90});
    const {widget, view, startScreencast} = createView();
    await showFrame(widget, view, startScreencast);
    const zoom = (parseFloat(view.input.viewportWidth ?? '') - BORDERS_SIZE) / DEVICE_HEIGHT;
    const quad = [700, 100, 840, 100, 840, 380, 700, 380];
    const node = {
      boxModel: () => Promise.resolve(
          {content: [...quad], padding: [...quad], border: [...quad], margin: [...quad], width: 140, height: 280}),
      localName: () => 'button',
      nodeName: () => 'Button',
      getAttribute: () => undefined,
    } as unknown as SDK.DOMModel.DOMNode;

    widget.highlightInOverlay({node}, {});
    await waitFor(() => Boolean(view.input.highlightModel));
    assert.exists(view.input.highlightModel);
    assert.deepEqual(view.input.highlightModel.margin.map(v => Math.round(v / zoom)), quad);
  });
});
