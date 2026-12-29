import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8787";
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const A = await ctx.newPage(), B = await (await b.newContext({ viewport:{width:390,height:844} })).newPage();
await A.goto(BASE); await A.click("#new-game"); await A.waitForURL(/\/r\//); await B.goto(A.url());
await A.waitForTimeout(700);
for (const [hMul, topPct] of [[0.88,-10],[0.88,-14],[0.9,-12],[0.92,-12],[0.92,-16],[0.94,-14]]) {
  await A.evaluate(([hMul, topPct]) => {
    document.getElementById("stage").style.height = `calc(var(--board) * ${hMul})`;
    document.getElementById("plane").style.top = `${topPct}%`;
  }, [hMul, topPct]);
  await A.waitForTimeout(120);
  const r = await A.evaluate(() => {
    const g = (s) => document.querySelector(s).getBoundingClientRect();
    const st = g("#stage"), bd = g("#board"), a8 = g('.sq[data-sq="a8"]'), a1 = g('.sq[data-sq="a1"]');
    const pc8 = g('.sq[data-sq="a8"] .pc-wrap');
    return { stTop:+st.top.toFixed(0), stBot:+st.bottom.toFixed(0), stH:+st.height.toFixed(0),
             bdTop:+bd.top.toFixed(0), bdBot:+bd.bottom.toFixed(0), pcTop:+pc8.top.toFixed(0),
             padTop:+(bd.top-st.top).toFixed(0), padBot:+(st.bottom-bd.bottom).toFixed(0),
             padTopPc:+(Math.min(bd.top,pc8.top)-st.top).toFixed(0) };
  });
  console.log(hMul, topPct, JSON.stringify(r));
}
await b.close();
