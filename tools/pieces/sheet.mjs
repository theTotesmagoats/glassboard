import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const kinds = process.argv[2] ? process.argv[2].split(",") : ["p","n","b","r","q","k"];
const one = (c,k,s) => readFileSync(`public/pieces/${c}${k}.svg`,"utf8").replace("<svg ", `<svg width="${s}" height="${s}" `);
const cell = (c,k,s,bg) => `<div style="background:${bg};padding:6px;display:grid;place-items:center">${one(c,k,s)}</div>`;
const row = (c,s,bg) => `<div style="display:flex;gap:8px">${kinds.map(k=>cell(c,k,s,bg)).join("")}</div>`;
const html = `<body style="margin:0;background:#0f1216;padding:20px;font-family:system-ui">
${row("w",150,"#33383e")}
${row("b",150,"#33383e")}
<div style="height:14px"></div>
<div style="display:flex;gap:8px;background:#33383e;padding:6px">${kinds.map(k=>one("w",k,40)).join("")}${kinds.map(k=>one("b",k,40)).join("")}</div>
<div style="display:flex;gap:8px;background:#22262b;padding:6px;margin-top:8px">${kinds.map(k=>one("w",k,40)).join("")}${kinds.map(k=>one("b",k,40)).join("")}</div>
</body>`;
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1000, height: 480 }, deviceScaleFactor: 2 });
await p.setContent(html);
await p.screenshot({ path: "shots/pieces.png" });
await b.close();
