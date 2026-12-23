import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const endpoint = process.env.CDP_ENDPOINT ?? 'http://127.0.0.1:9223';
const base = process.env.PREVIEW_URL ?? 'http://127.0.0.1:4173';
const out = path.resolve('..', 'design');
fs.mkdirSync(out, { recursive: true });

const target = await (await fetch(`${endpoint}/json/new?${encodeURIComponent(base)}`, { method: 'PUT' })).json();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve, { once: true });
  ws.addEventListener('error', reject, { once: true });
});
let nextId = 0;
const pending = new Map();
ws.addEventListener('message', (event) => {
  const message = JSON.parse(event.data);
  if (!message.id) return;
  const entry = pending.get(message.id);
  if (!entry) return;
  pending.delete(message.id);
  if (message.error) entry.reject(new Error(JSON.stringify(message.error)));
  else entry.resolve(message.result);
});
function call(method, params = {}) {
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
const wait = (ms = 250) => new Promise((resolve) => setTimeout(resolve, ms));
async function evaluate(expression) {
  const result = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
  return result.result.value;
}
async function navigate(url = base) {
  await call('Page.navigate', { url });
  let ready = false;
  for (let attempt = 0; attempt < 40; attempt++) {
    await wait(200);
    ready = await evaluate(`Boolean(document.querySelector('.week-band') && document.querySelector('.trow') && document.querySelector('.ambientField'))`);
    if (ready) break;
  }
  assert.ok(ready, `Preview did not load: ${url}`);
  await evaluate(`document.fonts.ready`);
  await evaluate(`window.scrollTo({top:0,behavior:'instant'})`);
  await wait(300);
}
async function move(x, y) {
  await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await wait(450);
}
async function screenshot(name) {
  const result = await call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(path.join(out, name), Buffer.from(result.data, 'base64'));
}
async function layout() {
  return evaluate(`Object.fromEntries(['.brandbar','.week-band','.week-head','.week-ticker','.week-cards','.week-heat','#deals','#stats'].map((selector) => {
    const rect = document.querySelector(selector).getBoundingClientRect();
    return [selector, [rect.x,rect.y,rect.width,rect.height].map((value) => Math.round(value * 100) / 100)];
  }))`);
}

await call('Page.enable');
await call('Runtime.enable');
await call('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
await navigate();
await evaluate(`localStorage.setItem('astralseek.theme','dark')`);
await navigate();

const initialLayout = await layout();
const initial = await evaluate(`(() => {
  const field = document.querySelector('.ambientField');
  const style = getComputedStyle(field);
  return {
    ariaHidden: field.getAttribute('aria-hidden'),
    pointerEvents: style.pointerEvents,
    position: style.position,
    disabled: field.dataset.disabled,
    oldNoiseCanvas: document.querySelectorAll('canvas.bgField').length,
    grain: getComputedStyle(document.body,'::after').content,
  };
})()`);
assert.equal(initial.ariaHidden, 'true');
assert.equal(initial.pointerEvents, 'none');
assert.equal(initial.position, 'fixed');
assert.equal(initial.disabled, 'false');
assert.equal(initial.oldNoiseCanvas, 0);
assert.equal(initial.grain, 'none');
console.log('PASS 环境光无画布、无颗粒层、不拦截指针且脱离布局');

await move(340, 330);
const transformA = await evaluate(`document.querySelector('.ambientField-orb').style.transform`);
await move(1030, 600);
const transformB = await evaluate(`document.querySelector('.ambientField-orb').style.transform`);
assert.notEqual(transformA, transformB);
assert.equal(await evaluate(`document.querySelector('.ambientField').dataset.active`), 'true');
console.log('PASS 指针光晕通过 transform 跟随');

await evaluate(`document.querySelector('.trow').click()`);
await wait(400);
assert.equal(await evaluate(`document.querySelector('.ambientField').dataset.disabled`), 'true');
assert.equal(await evaluate(`getComputedStyle(document.querySelector('.ambientField')).opacity`), '0');
await evaluate(`document.querySelector('.modal-close').click()`);
await wait();
assert.equal(await evaluate(`document.querySelector('.ambientField').dataset.disabled`), 'false');
console.log('PASS 弹窗打开时环境光退出，关闭后恢复');

await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await wait();
assert.equal(await evaluate(`document.querySelector('.ambientField').dataset.static`), 'true');
const staticTransform = await evaluate(`document.querySelector('.ambientField-orb').style.transform`);
await move(180, 700);
assert.equal(await evaluate(`document.querySelector('.ambientField-orb').style.transform`), staticTransform);
await call('Emulation.setEmulatedMedia', { features: [] });
console.log('PASS 减少动态效果时使用固定光晕，不跟随');

await navigate(`${base}/?glow=off`);
assert.equal(await evaluate(`document.querySelector('.ambientField').dataset.disabled`), 'true');
assert.equal(await evaluate(`getComputedStyle(document.querySelector('.ambientField')).opacity`), '0');
assert.equal(await evaluate(`new URLSearchParams(location.search).get('glow')`), 'off');
assert.deepEqual(await layout(), initialLayout);
console.log('PASS glow=off 可对照且开关前后卡片布局坐标完全一致');

await navigate();
await move(390, 355);
await screenshot('astralseek-local-ambient-dark.png');
await evaluate(`document.querySelector('.theme-btn').click()`);
await wait(350);
assert.equal(await evaluate(`document.documentElement.dataset.theme`), 'light');
await move(980, 335);
await screenshot('astralseek-local-ambient-light.png');
console.log('PASS 星夜与星昼主题实拍');

await evaluate(`document.querySelector('#deals').scrollIntoView({block:'start',behavior:'instant'})`);
await wait();
await move(720, 480);
await screenshot('astralseek-local-ambient-deals.png');
await evaluate(`document.querySelector('#stats').scrollIntoView({block:'start',behavior:'instant'})`);
await wait(400);
await move(920, 460);
await screenshot('astralseek-local-ambient-analytics.png');

await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 900, deviceScaleFactor: 1, mobile: true });
await call('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
await navigate();
assert.equal(await evaluate(`document.documentElement.scrollWidth`), 390);
assert.equal(await evaluate(`document.querySelector('.ambientField').dataset.static`), 'true');
assert.equal(await evaluate(`document.querySelector('.ambientField').dataset.auto`), 'true');
const mobileTransformA = await evaluate(`document.querySelector('.ambientField-orb').style.transform`);
await wait(500);
const mobileTransformB = await evaluate(`document.querySelector('.ambientField-orb').style.transform`);
assert.notEqual(mobileTransformA, mobileTransformB);
assert.match(mobileTransformB, /scale\((0\.[9-9]|1\.0)/);
await screenshot('astralseek-local-ambient-mobile.png');
console.log('PASS 手机端全屏呼吸慢漂、transform 合成且无横向溢出');

await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await wait();
assert.equal(await evaluate(`document.querySelector('.ambientField').dataset.auto`), 'false');
const mobileStaticTransform = await evaluate(`document.querySelector('.ambientField-orb').style.transform`);
await wait(400);
assert.equal(await evaluate(`document.querySelector('.ambientField-orb').style.transform`), mobileStaticTransform);
await call('Emulation.setEmulatedMedia', { features: [] });
console.log('PASS 手机端减少动态效果时停止自动漂移');

ws.close();
console.log(`Artifacts: ${out}`);
