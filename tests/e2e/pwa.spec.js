import { test, expect, open } from './fixtures.js';

function pngSize(data) {
  expect(data.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  return [data.readUInt32BE(16), data.readUInt32BE(20)];
}

test('install manifest, icons, screenshots and social preview are valid', async ({ page, request }) => {
  await open(page);
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', 'manifest.webmanifest');
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', /assets\/og\.png$/);

  const manifestResponse = await request.get(new URL('manifest.webmanifest', page.url()).toString());
  expect(manifestResponse.ok()).toBeTruthy();
  const manifest = await manifestResponse.json();
  expect(manifest.start_url).toBe('./');
  expect(manifest.display).toBe('standalone');
  expect(manifest.icons.some((icon) => icon.purpose === 'maskable')).toBeTruthy();

  const pngAssets = [
    ['assets/icon-192.png', [192, 192]],
    ['assets/icon-512.png', [512, 512]],
    ['assets/icon-maskable-512.png', [512, 512]],
    ['assets/apple-touch-icon.png', [180, 180]],
    ['assets/og.png', [1200, 630]],
    ...manifest.screenshots.map((shot) => [shot.src, shot.sizes.split('x').map(Number)]),
  ];
  for (const [path, expectedSize] of pngAssets) {
    const response = await request.get(new URL(path, page.url()).toString());
    expect(response.ok(), `${path} should be published`).toBeTruthy();
    expect(pngSize(await response.body()), path).toEqual(expectedSize);
  }
});

test('install button follows the browser install prompt lifecycle', async ({ page }) => {
  await open(page);
  await page.getByLabel('Settings and offline app').click();
  const install = page.locator('#install');
  await expect(install).toBeHidden();
  const prevented = await page.evaluate(() => {
    const event = new Event('beforeinstallprompt', { cancelable: true });
    event.prompt = () => {};
    event.userChoice = Promise.resolve({ outcome: 'accepted' });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  });
  expect(prevented).toBe(true);
  await expect(install).toBeVisible();
  await install.click();
  await expect(install).toBeHidden();
});
