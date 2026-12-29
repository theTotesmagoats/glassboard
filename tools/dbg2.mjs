import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8787";
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true });
const A = await ctx.newPage(), B = await (await b.newContext({ viewport:{width:390,height:844} })).newPage();
await A.goto(BASE); await A.click("#new-game"); await A.waitForURL(/\/r\//); await B.goto(A.url());
await A.waitForTimeout(900);
const center = async (sq) => { const bx = await A.locator(`.sq[data-sq="${sq}"]`).boundingBox(); return { x: bx.x + bx.width/2, y: bx.y + bx.height/2 }; };
const probe = async (label) => {
  const p = await center("e4");
  const r = await A.evaluate(([x,y]) => {
    const stack = document.elementsFromPoint(x,y);
    return stack.slice(0,3).map(n => `${n.tagName}.${n.getAttribute("class")||""}[${n.dataset?.sq||""}] pe=${getComputedStyle(n).pointerEvents}`);
  }, [p.x, p.y]);
  console.log(label, r);
};
await probe("fresh");
let p1 = await center("e2"); await A.mouse.click(p1.x, p1.y); await A.waitForTimeout(200);
await probe("after-select");
// try clicking e4 twice
let p2 = await center("e4"); await A.mouse.click(p2.x, p2.y); await A.waitForTimeout(400);
console.log("moves:", JSON.stringify(await A.locator("#moves").innerText()));
await probe("after-second");
await b.close();
