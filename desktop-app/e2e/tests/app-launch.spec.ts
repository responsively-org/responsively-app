import {test, expect} from '../fixtures/electron-app';

const targetPage = (server: string) => `${server}/test-page-2.html#page-heading`;
const deepLinkTest = test.extend({
  launchUrl: async ({testServerUrl}, use) => {
    await use(`responsively://${targetPage(testServerUrl)}`);
  },
});

deepLinkTest('opens the browser extension link on a cold start', async ({app, testServerUrl}) => {
  const target = targetPage(testServerUrl);
  await expect(app.addressBar).toHaveValue(target);
  await expect(app.firstWebview).toHaveAttribute('src', target);
});

test.describe('App Launch', () => {
  test('window is created and visible', async ({electronApp, mainWindow: _mainWindow}) => {
    const isVisible = await electronApp.evaluate(({BrowserWindow}) => {
      const win = BrowserWindow.getAllWindows()[0];
      return win?.isVisible() ?? false;
    });
    if (process.env.E2E_HEADLESS === 'true') {
      expect(isVisible).toBe(false);
    } else {
      expect(isVisible).toBe(true);
    }
  });

  test('app name is ResponsivelyApp', async ({electronApp, mainWindow: _mainWindow}) => {
    const name = await electronApp.evaluate(async ({app}) => {
      return app.getName();
    });
    expect(name).toBe('ResponsivelyApp');
  });

  test('toolbar renders with navigation buttons', async ({mainWindow}) => {
    await expect(mainWindow.locator('[data-testid="nav-back"]')).toBeVisible();
    await expect(mainWindow.locator('[data-testid="nav-forward"]')).toBeVisible();
    await expect(mainWindow.locator('[data-testid="nav-refresh"]')).toBeVisible();
  });

  test('address bar is visible with default homepage', async ({mainWindow}) => {
    const addressBar = mainWindow.locator('[data-testid="address-bar"]');
    await expect(addressBar).toBeVisible();

    const value = await addressBar.inputValue();
    expect(value.length).toBeGreaterThan(0);
  });

  test('at least one webview is attached', async ({mainWindow}) => {
    const webviews = mainWindow.locator('webview');
    await expect(webviews.first()).toBeAttached({timeout: 15_000});
  });
});
