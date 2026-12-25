// 临时测试工具：通过 Chrome DevTools Protocol 驱动本机无头 Chrome（Node 内置 WebSocket，不安装任何依赖）
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function launch(opts = {}) {
  const { width = 390, height = 844, dpr = 2, mobile = true, ua } = opts;
  const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ledger-cdp-'));
  const proc = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--remote-debugging-port=0', '--user-data-dir=' + userDir,
    '--window-size=' + width + ',' + height, 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });

  const browserWs = await new Promise((resolve, reject) => {
    let buf = '';
    const timer = setTimeout(() => reject(new Error('Chrome 启动超时\n' + buf)), 30000);
    proc.stderr.on('data', (d) => {
      buf += d;
      const m = /DevTools listening on (ws:\/\/\S+)/.exec(buf);
      if (m) { clearTimeout(timer); resolve(m[1]); }
    });
    proc.on('exit', (code) => { clearTimeout(timer); reject(new Error('Chrome 提前退出 ' + code + '\n' + buf)); });
  });
  const port = new URL(browserWs).port;
  const target = await (await fetch('http://127.0.0.1:' + port + '/json/new?about:blank', { method: 'PUT' })).json();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.addEventListener('open', resolve); ws.addEventListener('error', reject); });

  let seq = 0;
  const pending = new Map();
  const waiters = [];
  const logs = [];
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id) {
      const p = pending.get(msg.id);
      if (!p) return;
      pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message + (msg.error.data ? ' ' + msg.error.data : '')));
      else p.resolve(msg.result);
      return;
    }
    if (msg.method === 'Runtime.consoleAPICalled') {
      logs.push('[console.' + msg.params.type + '] ' + msg.params.args.map((a) => (a.value !== undefined ? a.value : (a.description || a.type))).join(' '));
    } else if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails;
      logs.push('[exception] ' + (d.exception ? d.exception.description : d.text));
    } else if (msg.method === 'Log.entryAdded') {
      logs.push('[log.' + msg.params.entry.level + '] ' + msg.params.entry.text + (msg.params.entry.url ? ' ' + msg.params.entry.url : ''));
    }
    for (let i = waiters.length - 1; i >= 0; i--) {
      if (waiters[i].method === msg.method) { waiters[i].resolve(msg.params); waiters.splice(i, 1); }
    }
  });

  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const waitEvent = (method, timeout = 15000) => new Promise((resolve, reject) => {
    const w = { method, resolve };
    waiters.push(w);
    setTimeout(() => {
      const i = waiters.indexOf(w);
      if (i !== -1) { waiters.splice(i, 1); reject(new Error('等待事件超时 ' + method)); }
    }, timeout);
  });

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Log.enable');
  const setViewport = (o = {}) => send('Emulation.setDeviceMetricsOverride', {
    width: o.width || width, height: o.height || height, deviceScaleFactor: o.dpr || dpr,
    mobile: o.mobile !== undefined ? o.mobile : mobile,
  });
  await setViewport();
  if (ua) await send('Emulation.setUserAgentOverride', { userAgent: ua });

  const KEYS = {
    Enter: { code: 'Enter', keyCode: 13, text: '\r' },
    Escape: { code: 'Escape', keyCode: 27 },
    Tab: { code: 'Tab', keyCode: 9 },
    Backspace: { code: 'Backspace', keyCode: 8 },
  };

  const page = {
    send, logs, setViewport, sleep,
    async eval(expression, awaitPromise = false) {
      const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise, userGesture: true });
      if (r.exceptionDetails) {
        const d = r.exceptionDetails;
        throw new Error('eval 失败: ' + (d.exception ? d.exception.description : d.text) + '\n  ' + expression.slice(0, 160));
      }
      return r.result.value;
    },
    async goto(url) {
      const loaded = waitEvent('Page.loadEventFired');
      await send('Page.navigate', { url });
      await loaded;
    },
    async reload() {
      const loaded = waitEvent('Page.loadEventFired');
      await send('Page.reload');
      await loaded;
    },
    async waitFor(expression, timeout = 8000) {
      const t0 = Date.now();
      for (;;) {
        if (await page.eval(expression)) return true;
        if (Date.now() - t0 > timeout) throw new Error('等待超时: ' + expression);
        await sleep(60);
      }
    },
    async rect(selector) {
      return page.eval(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null;
        el.scrollIntoView({ block: 'center', inline: 'center' }); const r = el.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; })()`);
    },
    async click(selector) {
      // 等元素位置稳定（弹层滑入动画结束）后再点，避免点偏
      let last = null;
      for (let i = 0; i < 16; i++) {
        const r = await page.rect(selector);
        if (!r) { await sleep(80); last = null; continue; }
        if (last && Math.abs(last.x - r.x) < 0.6 && Math.abs(last.y - r.y) < 0.6) {
          await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y });
          await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', clickCount: 1 });
          await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', clickCount: 1 });
          await sleep(60);
          return;
        }
        last = r;
        await sleep(70);
      }
      throw new Error('元素位置不稳定，无法点击: ' + selector);
    },
    async type(selector, text) {
      await page.click(selector);
      await send('Input.insertText', { text });
      await sleep(40);
    },
    async press(key) {
      const k = KEYS[key];
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: k.code, windowsVirtualKeyCode: k.keyCode, nativeVirtualKeyCode: k.keyCode, ...(k.text ? { text: k.text } : {}) });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: k.code, windowsVirtualKeyCode: k.keyCode, nativeVirtualKeyCode: k.keyCode });
      await sleep(40);
    },
    async text(selector) {
      return page.eval(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); return el ? el.innerText : null; })()`);
    },
    async setFile(selector, filePath) {
      const { root } = await send('DOM.getDocument');
      const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector });
      await send('DOM.setFileInputFiles', { nodeId, files: [filePath] });
      await sleep(80);
    },
    async screenshot(file, o = {}) {
      let clip;
      if (o.fullPage) {
        const m = await send('Page.getLayoutMetrics');
        const size = m.cssContentSize || m.contentSize;
        clip = { x: 0, y: 0, width: size.width, height: size.height, scale: 1 };
      }
      const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: !!o.fullPage, ...(clip ? { clip } : {}) });
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
    },
    async close() {
      try { ws.close(); } catch (e) { /* ignore */ }
      proc.kill();
      await sleep(300);
      fs.rmSync(userDir, { recursive: true, force: true });
    },
  };
  return page;
}

/** 极简断言：记录失败但不中断整轮测试 */
export function checker() {
  const results = [];
  const check = (name, cond, detail) => {
    results.push({ name, ok: !!cond, detail: cond ? '' : (detail === undefined ? '' : String(detail)) });
    console.log((cond ? '  ok   ' : '  FAIL ') + name + (cond || detail === undefined ? '' : '  → ' + detail));
  };
  const eq = (name, actual, expected) => check(name, JSON.stringify(actual) === JSON.stringify(expected), 'got ' + JSON.stringify(actual) + ', want ' + JSON.stringify(expected));
  const done = () => {
    const failed = results.filter((r) => !r.ok);
    console.log('\n' + (results.length - failed.length) + '/' + results.length + ' 通过' + (failed.length ? '，失败：' + failed.map((f) => f.name).join('；') : ''));
    if (failed.length) process.exitCode = 1;
  };
  return { check, eq, done, results };
}
