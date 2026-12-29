import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8787";
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true });
const A = await ctx.newPage(), B = await (await b.newContext({ viewport:{width:390,height:844} })).newPage();
A.on("console", m => console.log("A:", m.text()));
A.on("pageerror", e => console.log("ERR:", e.message));
await A.goto(BASE); await A.click("#new-game"); await A.waitForURL(/\/r\//); await B.goto(A.url());
await A.waitForTimeout(900);
await A.evaluate(() => {
  for (const t of ["pointerdown","pointerup","pointermove"]) {
    document.getElementById("stage").addEventListener(t, (e) => {
      if (t === "pointermove") return;
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const desc = (n) => n ? `${n.tagName}#${n.id}.${n.getAttribute("class")||""}` : "null";
      console.log(t, desc(e.target), "| hit:", desc(el), "| stack:", document.elementsFromPoint(e.clientX, e.clientY).slice(0,4).map(desc).join(" > "));
    }, true);
  }
});
const center = async (sq) => { const bx = await A.locator(`.sq[data-sq="${sq}"]`).boundingBox(); return { x: bx.x + bx.width/2, y: bx.y + bx.height/2 }; };
const p1 = await center("e2"); await A.mouse.click(p1.x, p1.y); await A.waitForTimeout(250);
const p2 = await center("e4"); await A.mouse.click(p2.x, p2.y); await A.waitForTimeout(500);
console.log("moves:", JSON.stringify(await A.locator("#moves").innerText()));
await b.close();
