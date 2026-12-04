// Rend icons/icon.svg en PNG 16, 32, 48 et 128 px avec Chrome (playwright-core).
// Usage : PLAYWRIGHT_CORE=/chemin/vers/playwright-core node scripts/icons.cjs
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

(async () => {
    const svg = fs.readFileSync(path.join(__dirname, '../icons/icon.svg'), 'utf8');
    const browser = await chromium.launch({ channel: 'chrome' });
    for (const size of [16, 32, 48, 128]) {
        const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
        await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
        await page.screenshot({ path: path.join(__dirname, `../icons/icon-${size}.png`), omitBackground: true });
        await page.close();
    }
    await browser.close();
    console.log('icônes ok');
})();
