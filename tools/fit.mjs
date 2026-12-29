import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8787";
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const A = await ctx.newPage(), B = await (await b.newContext({ viewport:{width:390,height:844} })).newPage();
await A.goto(BASE); await A.click("#new-game"); await A.waitForURL(/\/r\//); await B.goto(A.url());
await A.waitForTimeout(700);
const combos = process.argv[2] ? JSON.parse(process.argv[2]) : [];
for (const [tilt, persp, pw, piece, hMul, topPct] of combos) {
  await A.evaluate(([tilt, persp, pw, piece, hMul, topPct]) => {
    const st = document.getElementById("stage");
    st.style.setProperty("--tilt", tilt+"deg");
    st.style.setProperty("--rx", tilt+"deg");
    st.style.setProperty("--persp", persp+"px");
    st.style.setProperty("--piece", String(piece));
    st.style.height = `calc(var(--board) * ${hMul})`;
    const pl = document.getElementById("plane");
    pl.style.top = topPct + "%"; pl.style.left = "0"; pl.style.width = pw + "%";
  }, [tilt, persp, pw, piece, hMul, topPct]);
  await A.waitForTimeout(200);
  const r = await A.evaluate(() => {
    const g = (s) => document.querySelector(s).getBoundingClientRect();
    const st = g("#stage"), bd = g("#board");
    const a1 = g('.sq[data-sq="a1"]'), h1 = g('.sq[data-sq="h1"]');
    const a8 = g('.sq[data-sq="a8"]'), h8 = g('.sq[data-sq="h8"]');
    const pc = g('.sq[data-sq="a8"] .pc-wrap');
    return { nearW: Math.round(h1.right - a1.left), farW: Math.round(h8.right - a8.left),
      h: Math.round(bd.height), padTop: Math.round(Math.min(bd.top, pc.top) - st.top), padBot: Math.round(st.bottom - bd.bottom),
      over: Math.round(Math.max(0, h1.right - innerWidth)), left: Math.round(a1.left) };
  });
  console.log([tilt,persp,pw,piece,hMul,topPct].join("/"), JSON.stringify(r));
}
await b.close();
