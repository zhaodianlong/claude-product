// 把「花瓣累加」查看器渲染出的画布导出成网站用的图片（调试用 PNG 副本 + 正式 WebP）
import { launch } from './cdp.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT_SITE = path.join(HERE, '..', '002.网站源码', 'assets') + path.sep;
const OUT_TMP = path.join(HERE, '_output', 'shots') + path.sep;
fs.mkdirSync(OUT_SITE, { recursive: true });
fs.mkdirSync(OUT_TMP, { recursive: true });

const url = pathToFileURL(path.join(HERE, '..', '003.生成艺术', '花瓣累加.html')).href;
const page = await launch({ width: 1400, height: 1000, dpr: 1, mobile: false });
try {
  await page.goto(url);
  await page.waitFor('typeof initializeSystem === "function" && !!document.querySelector("#canvas-container canvas")', 40000);
  await page.sleep(300);
  const logs1 = page.logs.slice();
  console.log('after load logs:', JSON.stringify(logs1));
  console.log('canvas:', await page.eval('[width, height, typeof params, params.seed, params.composition]'));

  // 花环：透明底
  await page.eval('setComposition("drift"); true');
  await page.eval('setComposition("wreath"); true');
  await page.sleep(200);
  console.log('wreath canvas:', await page.eval('[width, height, params.petalCount, params.trailLength]'));
  // 页面上插画按 240px 宽显示（3 倍屏 720px），缩到 900×675 足够清晰，文件更小
  const wreathWebp = await page.eval(`(() => {
    const src = document.querySelector("#canvas-container canvas");
    const c = document.createElement("canvas"); c.width = 900; c.height = 675;
    const g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(src, 0, 0, 900, 675);
    return c.toDataURL("image/webp", 0.86);
  })()`);
  fs.writeFileSync(OUT_SITE + 'empty-bills.webp', Buffer.from(wreathWebp.split(',')[1], 'base64'));
  const wreathPng = await page.eval('document.querySelector("#canvas-container canvas").toDataURL("image/png")');
  fs.writeFileSync(OUT_TMP + 'art-wreath.png', Buffer.from(wreathPng.split(',')[1], 'base64'));

  // 风带：pink-100 底
  await page.eval('setComposition("drift"); true');
  await page.sleep(200);
  console.log('drift canvas:', await page.eval('[width, height, params.petalCount, params.trailLength]'));
  // 概览卡片背景：按 2 倍屏约 900px 宽足够，从 1600 缩到 1200×390
  const driftWebp = await page.eval(`(() => {
    const src = document.querySelector("#canvas-container canvas");
    const c = document.createElement("canvas"); c.width = 1200; c.height = 390;
    const g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(src, 0, 0, 1200, 390);
    return c.toDataURL("image/webp", 0.88);
  })()`);
  fs.writeFileSync(OUT_SITE + 'overview-bg.webp', Buffer.from(driftWebp.split(',')[1], 'base64'));
  const driftPng = await page.eval('document.querySelector("#canvas-container canvas").toDataURL("image/png")');
  fs.writeFileSync(OUT_TMP + 'art-drift.png', Buffer.from(driftPng.split(',')[1], 'base64'));

  // 查看器整页截图
  await page.screenshot(OUT_TMP + 'art-viewer.png');
  console.log('sizes:', fs.readdirSync(OUT_SITE).map((f) => f + ' ' + fs.statSync(OUT_SITE + f).size));
  console.log('all logs:', JSON.stringify(page.logs));
} catch (e) {
  console.error('ERROR', e.message);
  console.log('logs:', JSON.stringify(page.logs));
  process.exitCode = 1;
} finally {
  await page.close();
}
