import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8787";
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const A = await ctx.newPage(), B = await (await b.newContext({ viewport:{width:390,height:844} })).newPage();
await A.goto(BASE); await A.click("#new-game"); await A.waitForURL(/\/r\//); await B.goto(A.url());
await A.waitForTimeout(800);
const r = await A.evaluate(() => {
  const box = (sel) => { const e = document.querySelector(sel); if (!e) return null; const b = e.getBoundingClientRect(); return {x:+b.x.toFixed(0), y:+b.y.toFixed(0), w:+b.width.toFixed(0), h:+b.height.toFixed(0), bottom:+b.bottom.toFixed(0), right:+b.right.toFixed(0)}; };
  return {
    stage: box("#stage"), board: box("#board"),
    a8: box('.sq[data-sq="a8"]'), a1: box('.sq[data-sq="a1"]'),
    h1: box('.sq[data-sq="h1"]'), h8: box('.sq[data-sq="h8"]'),
    pcA8: box('.sq[data-sq="a8"] .pc-wrap'), pcA1: box('.sq[data-sq="a1"] .pc-wrap'),
    hud: box("#hud"), vh: innerHeight, vw: innerWidth,
  };
});
console.log(JSON.stringify(r, null, 1));
await b.close();
