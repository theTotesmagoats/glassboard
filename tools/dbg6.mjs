import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8787";
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true });
const A = await ctx.newPage(), B = await (await b.newContext({ viewport:{width:390,height:844} })).newPage();
await A.goto(BASE); await A.click("#new-game"); await A.waitForURL(/\/r\//); await B.goto(A.url());
await A.waitForTimeout(800);
const r = await A.evaluate(() => {
  const sq = document.querySelector('.sq[data-sq="a1"]');
  const rect = (e) => { const b = e.getBoundingClientRect(); return [Math.round(b.x),Math.round(b.y),Math.round(b.width),Math.round(b.height)]; };
  return {
    children: [...sq.children].map(n => n.className + ":" + n.tagName),
    pcpos: sq.querySelectorAll(".pc-pos").length,
    svgCount: sq.querySelectorAll("svg").length,
    sq: rect(sq),
    pos: rect(sq.querySelector(".pc-pos")),
    wrap: rect(sq.querySelector(".pc-wrap")),
    svg: rect(sq.querySelector("svg")),
    shadow: rect(sq.querySelector(".shadow")),
  };
});
console.log(JSON.stringify(r, null, 1));
await b.close();
