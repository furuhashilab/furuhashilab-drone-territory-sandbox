// page.src.html に dji-summary.mjs を埋め込んで index.html を作る（解析コードを二重に持たないため）
import { readFileSync, writeFileSync } from "node:fs";

const parser = readFileSync(new URL("./dji-summary.mjs", import.meta.url), "utf8").replace(/^export /gm, "");
const page = readFileSync(new URL("./page.src.html", import.meta.url), "utf8");
if (!page.includes("/*@@PARSER@@*/")) throw new Error("placeholder missing");
writeFileSync(new URL("./index.html", import.meta.url), page.replace("/*@@PARSER@@*/", () => parser));
console.log("built index.html");
