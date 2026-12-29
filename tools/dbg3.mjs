import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8787";
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true });
const A = await ctx.newPage(), B = await (await b.newContext({ viewport:{width:390,height:844} })).newPage();
await A.goto(BASE); await A.click("#new-game"); await A.waitForURL(/\/r\//); await B.goto(A.url());
await A.waitForTimeout(900);
const center = async (sq) => { const bx = await A.locator(`.sq[data-sq="${sq}"]`).boundingBox(); return { x: bx.x + bx.width/2, y: bx.y + bx.height/2 }; };
const hit = async (label) => {
  const p = await center("e4");
  const r = await A.evaluate(([x,y]) => {
    const el = document.elementFromPoint(x,y);
    return `${el.tagName}.${el.getAttribute("class")||""}[${el.dataset?.sq||""}]`;
  }, [p.x, p.y]);
  console.log(label, "->", r);
};
await hit("fresh");
let p1 = await center("e2"); await A.mouse.click(p1.x, p1.y); await A.waitForTimeout(200);
await hit("after-select");
await A.evaluate(() => {
  const s = document.createElement("style");
  s.id = "kill";
  s.textContent = "* { will-change: auto !important; }";
  document.head.appendChild(s);
});
await A.waitForTimeout(200);
await hit("no-will-change");
await b.close();
