import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8787";
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true });
const A = await ctx.newPage(), B = await (await b.newContext({ viewport:{width:390,height:844} })).newPage();
await A.goto(BASE); await A.click("#new-game"); await A.waitForURL(/\/r\//); await B.goto(A.url());
await A.waitForTimeout(800);
const r = await A.evaluate(() => {
  const sq = document.querySelector('.sq[data-sq="e2"]');
  const wrap = sq.querySelector(".pc-wrap:not(.refl)");
  const refl = sq.querySelector(".pc-wrap.refl");
  const cs = getComputedStyle(wrap);
  const rs = getComputedStyle(refl);
  return {
    stageRx: getComputedStyle(document.getElementById("stage")).getPropertyValue("--rx"),
    stageRy: getComputedStyle(document.getElementById("stage")).getPropertyValue("--ry"),
    wrapTransform: cs.transform, wrapOrigin: cs.transformOrigin,
    reflTransform: rs.transform, reflOrigin: rs.transformOrigin,
    reflOpacity: rs.opacity,
    planeTransform: getComputedStyle(document.getElementById("plane")).transform,
  };
});
console.log(JSON.stringify(r, null, 1));
await b.close();
