import http from 'http';
import type {AddressInfo} from 'net';
import {test as baseTest, expect} from '../fixtures/electron-app';

// The same server reached as `localhost` and `127.0.0.1` gives two origins that
// are both secure contexts, so a page can embed a cross-origin iframe.
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
const test = baseTest.extend<{}, {origins: {page: string; iframe: string}}>({
  origins: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      const server = http.createServer((req, res) => {
        const {port} = server.address() as AddressInfo;
        res.writeHead(200, {'Content-Type': 'text/html'});
        res.end(
          req.url === '/iframe'
            ? `<script>
                 navigator.geolocation.getCurrentPosition(() => {}, () => {});
               </script>`
            : `<h1>Page</h1>
               <iframe allow="geolocation" src="http://127.0.0.1:${port}/iframe"></iframe>`
        );
      });
      await new Promise<void>((resolve) => {
        server.listen(0, '127.0.0.1', () => resolve());
      });
      const {port} = server.address() as AddressInfo;

      await use({page: `http://localhost:${port}`, iframe: `http://127.0.0.1:${port}`});

      server.close();
    },
    {scope: 'worker'},
  ],
});

test.describe('Site permissions', () => {
  test('a cross-origin iframe is asked about separately from its page', async ({app, origins}) => {
    await app.dismissModals();
    await app.page.evaluate(
      (origin) =>
        (window as any).electron.ipcRenderer.invoke('update-site-permission', {
          origin,
          type: 'geolocation',
          state: 'GRANTED',
        }),
      origins.page
    );

    await app.navigateTo(`${origins.page}/`);

    const prompt = app.page.getByText('requests permission for');
    await expect(prompt).toContainText(`${origins.iframe} requests permission for`);
    await expect(prompt).toContainText('geolocation');

    await app.page.getByRole('button', {name: 'Block'}).click();
    await expect(prompt).toBeHidden();
  });
});
