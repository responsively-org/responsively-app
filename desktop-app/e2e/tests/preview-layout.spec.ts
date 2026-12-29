import {test, expect} from '../fixtures/electron-app';

test.describe('Preview Layout', () => {
  test('default layout is applied on launch', async ({app}) => {
    await app.dismissModals();

    // The previewer container should have a flex layout by default (COLUMN layout)
    const previewContainer = app.page.locator('.flex.gap-4.overflow-auto.p-4').first();
    await expect(previewContainer).toBeVisible({timeout: 10_000});
  });

  test('selecting "Flex" layout changes the previewer container class', async ({app}) => {
    await app.dismissModals();

    // Click the Flex layout button (inside ButtonGroup)
    const flexBtn = app.page.locator('[data-testid="layout-FLEX"]');
    await flexBtn.click();
    await app.page.waitForTimeout(300);

    // The container should now have flex-wrap class
    const previewContainer = app.page.locator('.flex.gap-4.overflow-auto.p-4.flex-wrap').first();
    await expect(previewContainer).toBeVisible({timeout: 5_000});
  });

  test('selecting "Column" layout stacks devices horizontally', async ({app}) => {
    await app.dismissModals();

    // Click the Column layout button
    const columnBtn = app.page.locator('[data-testid="layout-COLUMN"]');
    await columnBtn.click();
    await app.page.waitForTimeout(300);

    // The container should have flex without flex-wrap
    const previewContainer = app.page.locator('.flex.gap-4.overflow-auto.p-4').first();
    await expect(previewContainer).toBeVisible({timeout: 5_000});
  });

  test('keyboard shortcut Cmd/Ctrl+Shift+L cycles through layouts', async ({app}) => {
    await app.dismissModals();

    // Press the shortcut to cycle layout
    await app.page.keyboard.press(`${app.modifier}+Shift+l`);
    await app.page.waitForTimeout(500);

    // The layout should have changed — verify a previewer container still exists
    await expect(app.firstWebview).toBeAttached({timeout: 10_000});

    // Cycle back to column layout by pressing multiple times
    await app.page.keyboard.press(`${app.modifier}+Shift+l`);
    await app.page.waitForTimeout(300);
    await app.page.keyboard.press(`${app.modifier}+Shift+l`);
    await app.page.waitForTimeout(300);
    await app.page.keyboard.press(`${app.modifier}+Shift+l`);
    await app.page.waitForTimeout(300);
  });

  test('layout persists after navigating to a new URL', async ({app, testServerUrl}) => {
    await app.dismissModals();

    // Set layout to Flex

    const flexBtn = app.page.locator('[data-testid="layout-FLEX"]');
    await flexBtn.click();
    await app.page.waitForTimeout(300);

    // Navigate to a new URL
    await app.navigateTo(`${testServerUrl}/test-page.html`);

    // Verify flex-wrap is still present (Flex layout persisted)
    const previewContainer = app.page.locator('.flex.gap-4.overflow-auto.p-4.flex-wrap').first();
    await expect(previewContainer).toBeVisible({timeout: 5_000});

    // Reset to column layout
    const columnBtn = app.page.locator('[data-testid="layout-COLUMN"]');
    await columnBtn.click();
  });

  test('Focus layout keeps the whole scroll area reachable when the device overflows', async ({
    app,
  }) => {
    await app.dismissModals();
    await app.page.locator('[data-testid="layout-INDIVIDUAL"]').click();
    await app.page.getByRole('tab', {name: 'MacBook Pro'}).click();

    const zoomIn = app.page.locator('[data-testid="zoom-in"]');
    const scroller = app.page.locator('.flex.gap-4.overflow-auto.p-4').first();
    const overflowX = () => scroller.evaluate((el) => el.scrollWidth - el.clientWidth);
    let zoomSteps = 0;
    try {
      while ((await overflowX()) <= 0 && zoomSteps < 12) {
        // Dispatched, not clicked: a preview covering the status bar would
        // otherwise hang here instead of failing the assertions below.
        await zoomIn.dispatchEvent('click');
        zoomSteps += 1;
        await app.page.waitForTimeout(150);
      }
      expect(await overflowX()).toBeGreaterThan(0);

      // The horizontal scrollbar sits on the scroller's bottom edge, so that
      // edge must not be pushed underneath the status bar by the device tabs.
      const geometry = await scroller.evaluate((el) => {
        el.scrollLeft = 0;
        const rect = el.getBoundingClientRect();
        const device = el.querySelector('webview:not(.hidden *)')!.getBoundingClientRect();
        return {
          bottomIsVisible: el.contains(
            document.elementFromPoint(rect.left + rect.width / 2, rect.bottom - 2)
          ),
          deviceOffset: device.left - rect.left,
        };
      });
      expect(geometry.bottomIsVisible).toBe(true);
      // Centering must not push the device's left edge out of scroll range.
      expect(geometry.deviceOffset).toBeGreaterThanOrEqual(0);
    } finally {
      for (let i = 0; i < zoomSteps; i += 1) {
        await app.page.locator('[data-testid="zoom-out"]').dispatchEvent('click');
      }
      await app.page.locator('[data-testid="layout-COLUMN"]').dispatchEvent('click');
    }
  });
});
