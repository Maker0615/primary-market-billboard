import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const endpoint = process.env.CDP_ENDPOINT ?? 'http://127.0.0.1:9223';
const base = process.env.PREVIEW_URL ?? 'http://127.0.0.1:4174';
const artifactDir = base.includes('astralseek.ai') ? 'ui-refinements-production' : 'ui-refinements-preview';
const out = path.resolve('..', 'research', 'dealroom-2026-12-22', artifactDir);
fs.mkdirSync(out, { recursive: true });
const targets = await (await fetch(`${endpoint}/json/list`)).json();
const target = targets.find((item) => item.url.startsWith(base));
if (!target) throw new Error(`No preview target at ${base}`);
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
async function navigate(search = '', width = 1440, height = 1000, mobile = false) {
  await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  await call('Page.navigate', { url: `${base}/${search}` });
  await wait(500);
  let ready = false;
  for (let attempt = 0; attempt < 32; attempt++) {
    ready = await evaluate(`!!document.querySelector('.week-band .week-card') && !!document.querySelector('.trow')`);
    if (ready) break;
    await wait(250);
  }
  assert.ok(ready, `Preview did not finish loading: ${base}`);
  await wait(250);
}
async function screenshot(name) {
  const result = await call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(path.join(out, name), Buffer.from(result.data, 'base64'));
}
const results = [];
function pass(name) { results.push(name); console.log(`PASS ${name}`); }

await call('Page.enable');
await call('Runtime.enable');
await call('Network.enable');
await call('Network.setCacheDisabled', { cacheDisabled: true });

await navigate('?eventType=financing');
let state = await evaluate(`({
  deals: document.querySelector('#deals')?.textContent ?? '',
  summary: document.querySelector('.week-band')?.textContent ?? '',
  exMaxLabels: [...document.querySelectorAll('.week-label,.amount-overview > span')].filter((el)=>el.textContent.includes('剔除最大单笔')).map((el)=>el.textContent.trim()),
  rhythmOptions: [...document.querySelectorAll('select[aria-label="交易板块"] option')].map((el)=>el.textContent),
  radii: [...document.querySelectorAll('.fnkey,.more-btn,.info-btn,.q-range-select,.status-version')].map((el)=>getComputedStyle(el).borderTopLeftRadius),
  countMetaInline: (() => { const count=document.querySelector('.deal-desktop-filters .deal-result-count'); const meta=document.querySelector('.deal-list-meta-desktop'); if (!count || !meta) return false; const c=count.getBoundingClientRect(); const m=meta.getBoundingClientRect(); return m.left >= c.right && Math.abs(m.top-c.top) < 2; })(),
})`);
assert.doesNotMatch(state.deals, /743 条计入统计|787 条记录/);
assert.doesNotMatch(state.summary, /截至 12\/21|18\/18 有金额/);
assert.equal(state.exMaxLabels.length, 2);
assert.ok(state.exMaxLabels.every((text) => text.includes('剔除最大单笔后金额')));
assert.ok(state.rhythmOptions.includes('全部板块'));
assert.ok(!state.rhythmOptions.includes('全部赛道'));
assert.ok(state.radii.length > 0 && state.radii.every((radius) => radius === '9px'));
assert.equal(state.countMetaInline, true);
assert.equal(await evaluate(`[...document.querySelectorAll('.c-amt')].filter((el)=>el.textContent.includes('（')||el.textContent.includes('(')).length`), 0);
pass('文案删减、全部板块与胶囊圆角统一');

await evaluate(`document.querySelector('.heat-row').scrollIntoView({block:'center',behavior:'instant'})`);
await wait();
const child = await evaluate(`(() => { const row=document.querySelector('.heat-row'); const r=row.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2,label:row.querySelector('.heat-row-label')?.textContent ?? '其他',change:row.querySelector('.heat-change')?.textContent ?? ''}; })()`);
await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: child.x, y: child.y });
await wait();
const childTip = await evaluate(`document.querySelector('.heat-tooltip')?.textContent ?? ''`);
const childTipHead = await evaluate(`document.querySelector('.heat-tooltip-head')?.textContent ?? ''`);
assert.match(childTip, new RegExp(`· ${child.label}`));
assert.match(childTip, /本周.*上周.*环比/s);
assert.ok(childTip.includes(child.change));
assert.doesNotMatch(childTipHead, /0 笔/);
await screenshot('desktop-child-tooltip.png');
pass('子板块独立悬停提示包含笔数、本周、上周和环比');

await evaluate(`(() => { document.querySelector('[aria-label="展开全部交易"]').click(); document.querySelector('[aria-label="展开全部机构"]').click(); })()`);
await wait();
state = await evaluate(`(() => { const exportStyle=getComputedStyle(document.querySelector('.deal-export-action')); return { count:document.querySelectorAll('.collapse-fab').length, buttons:[...document.querySelectorAll('.collapse-fab')].map((el)=>({background:getComputedStyle(el).backgroundColor,color:getComputedStyle(el).color,radius:getComputedStyle(el).borderTopLeftRadius})), exportBackground:exportStyle.backgroundColor }; })()`);
assert.equal(state.count, 2);
assert.ok(state.buttons.every((button) => button.background === state.exportBackground && button.radius === '9px'));
pass('交易与机构收起浮钮使用导出按钮同款背景色');

await navigate('', 390, 1000, true);
await evaluate(`document.querySelector('.deal-mobile-actions .m-filter-btn').click()`);
await wait();
assert.equal(await evaluate(`document.querySelectorAll('#m-filter-sheet select').length`), 0);
assert.equal(await evaluate(`document.querySelectorAll('#m-filter-sheet .responsive-select-filter').length`), 3);
for (const label of ['时间范围', '金额范围', '金额口径']) {
  await evaluate(`(() => { const trigger=[...document.querySelectorAll('#m-filter-sheet .responsive-select-trigger')].find((el)=>el.getAttribute('aria-label').startsWith('${label}，')); trigger.click(); })()`);
  await wait(100);
  assert.equal(await evaluate(`document.querySelector('.responsive-select-pop .q-range-pop-title')?.textContent`), label);
  assert.equal(await evaluate(`document.querySelectorAll('.responsive-select-pop .q-range-opt-on').length`), 1);
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('.responsive-select-pop .q-range-opt-on')).backgroundColor`), 'rgb(188, 255, 47)');
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('.responsive-select-pop')).zIndex`), '360');
  if (label === '金额口径') {
    await screenshot('mobile-filter-dropdown.png');
    // Chrome 截图会触发 resize 事件收起浮层（环境行为，非站点缺陷）：等 resize 结束后按实际状态重开，避免重复点击反而收起。
    await wait(350);
    await evaluate(`(() => { if (!document.querySelector('.responsive-select-pop')) { const trigger=[...document.querySelectorAll('#m-filter-sheet .responsive-select-trigger')].find((el)=>el.getAttribute('aria-label').startsWith('${label}，')); trigger.click(); } })()`);
    await wait(100);
  }
  await evaluate(`(() => { const options=[...document.querySelectorAll('.responsive-select-pop .q-range-opt')]; if (!options.length) throw new Error('下拉选项未打开: ${label}'); options[Math.min(1,options.length-1)].click(); })()`);
  await wait(100);
}
await evaluate(`document.querySelector('.m-filter-sheet-actions .export-primary').click()`);
await wait();
pass('手机筛选三类下拉统一浮层、选中高亮和层级');

await navigate('', 390, 1000, true);
await evaluate(`(() => { [...document.querySelectorAll('button.chart-toggle')].find((el)=>el.textContent.includes('轮次分布')).click(); })()`);
await wait();
await evaluate(`document.querySelector('button[aria-label^="轮次分布时间范围"]').scrollIntoView({block:'center',behavior:'instant'})`);
await wait();
await evaluate(`document.querySelector('button[aria-label^="轮次分布时间范围"]').click()`);
await wait(100);
assert.equal(await evaluate(`document.querySelector('.q-range-pop[aria-label="轮次分布时间范围"] .q-range-opt-on')?.textContent`), '近1年');
await evaluate(`(() => { [...document.querySelectorAll('.q-range-pop[aria-label="轮次分布时间范围"] .q-range-opt')].find((el)=>el.textContent==='近6个月').click(); })()`);
await wait();
assert.match(await evaluate(`document.querySelector('button[aria-label^="轮次分布时间范围"]')?.textContent`), /近6个月/);
pass('轮次分布手机下拉与交易节奏同款');

await evaluate(`(() => { [...document.querySelectorAll('button.chart-toggle')].find((el)=>el.textContent.includes('交易节奏')).click(); })()`);
await wait();
await evaluate(`document.querySelector('button[aria-label^="交易板块"]').scrollIntoView({block:'center',behavior:'instant'})`);
await wait();
assert.match(await evaluate(`document.querySelector('button[aria-label^="交易板块"]')?.textContent`), /全部板块/);
await evaluate(`document.querySelector('button[aria-label^="交易板块"]').click()`);
await wait(100);
assert.equal(await evaluate(`document.querySelector('.q-range-pop[aria-label="交易板块"] .q-range-opt-on')?.textContent`), '全部板块');
await screenshot('mobile-rhythm-dropdown.png');
pass('交易节奏显示全部板块并保留原选中模式');

for (const width of [320, 390, 430]) {
  await navigate('', width, 900, true);
  assert.equal(await evaluate(`document.documentElement.scrollWidth`), width);
}
pass('320、390、430px 手机视口无横向溢出');

fs.writeFileSync(path.join(out, 'verification.json'), JSON.stringify({ passed: results, checkedAt: new Date().toISOString() }, null, 2));
console.log(`\n${results.length} checks passed. Artifacts: ${out}`);
ws.close();
