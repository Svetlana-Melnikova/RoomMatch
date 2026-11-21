import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { Script, createContext } from "node:vm";

// git show 43c31d8:js/data.js | node --expose-gc tests/benchmark-catalog.mjs
if (typeof global.gc !== "function") throw new Error("Запустите Node с --expose-gc");
const baseline = readFileSync(0, "utf8");
if (!baseline.trim()) throw new Error("Передайте исходный js/data.js через stdin");
const current = readFileSync(new URL("../js/data.js", import.meta.url), "utf8");
const matching = readFileSync(new URL("../js/matching.js", import.meta.url), "utf8");
const fixture = JSON.parse(readFileSync(new URL("./fixtures/roommatch-integration.json", import.meta.url)));

function insertBefore(source, anchor, insertion) {
  assert.equal(source.split(anchor).length, 2, `Изменилась точка измерения: ${anchor}`);
  return source.replace(anchor, insertion + anchor);
}

// Временно измеряем две части фактического алгоритма в VM. Файлы проекта не меняются.
let measured = insertBefore(matching, "    const blockerCodes = [];", "    const started = now();\n");
measured = insertBefore(measured, "    const blockers = blockerCodes.map",
  "    timing.filterMs += now() - started;\n");
measured = insertBefore(measured, "    eligible.sort(", "    const sortStarted = now();\n");
measured = insertBefore(measured, "    return { eligible, excluded };",
  "    timing.sortMs += now() - sortStarted;\n");
const matchingScript = new Script(matching);
const measuredScript = new Script(measured);
const evaluate = new Script("window.RoomMatchMatching.evaluateCandidates(user, window.RoomMatchData)");
const userJson = JSON.stringify({ ...fixture.user, cityId: "moscow", districtSelection: { mode: "all", districtIds: [] },
  preferredAgeMin: 18, preferredAgeMax: 100, preferredSex: "any", budgetMin: 5000, budgetMax: 700000 });

function sample(source, expectedCount) {
  const timing = { filterMs: 0, sortMs: 0 };
  const context = createContext({ window: {}, now: () => performance.now(), timing, userJson });
  new Script("globalThis.user = JSON.parse(userJson)").runInContext(context);
  matchingScript.runInContext(context);
  global.gc();
  const before = process.memoryUsage().heapUsed;
  const start = performance.now();
  new Script(source).runInContext(context);
  const generationMs = performance.now() - start;
  global.gc();
  const heapBytes = process.memoryUsage().heapUsed - before;
  const catalog = context.window.RoomMatchData;
  assert.equal(catalog.length, expectedCount);

  const evaluateStarted = performance.now();
  const result = evaluate.runInContext(context);
  const evaluateMs = performance.now() - evaluateStarted;
  measuredScript.runInContext(context);
  const measuredResult = evaluate.runInContext(context);
  assert.deepEqual(measuredResult, result);
  return { generationMs, ...timing, evaluateMs, heapBytes,
    catalogJsonBytes: Buffer.byteLength(JSON.stringify(catalog)), sourceBytes: Buffer.byteLength(source),
    eligible: result.eligible.length, excluded: result.excluded.length };
}

function median(samples) {
  return Object.fromEntries(Object.keys(samples[0]).map(key => {
    const ordered = samples.map(item => item[key]).sort((a, b) => a - b);
    return [key, Number(ordered[Math.floor(ordered.length / 2)].toFixed(3))];
  }));
}

const samples = { baseline: [], current: [] };
const versions = [["baseline", baseline, 2050], ["current", current, 4050]];
const warmups = 3;
const repeats = 11;
for (let i = 0; i < warmups + repeats; i += 1) {
  const order = i % 2 ? [...versions].reverse() : versions;
  for (const [name, source, count] of order) {
    const result = sample(source, count);
    if (i >= warmups) samples[name].push(result);
  }
}
console.log(JSON.stringify({ node: process.version, warmups, repeats,
  baseline: median(samples.baseline), current: median(samples.current) }, null, 2));
