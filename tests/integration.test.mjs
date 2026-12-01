import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import vm from "node:vm";

const fixture = JSON.parse(readFileSync(new URL("./fixtures/roommatch-integration.json", import.meta.url), "utf8"));
const PROFILE_KEY = "roommatch.profile.v5";
const FAVORITES_KEY = "roommatch.favorites.v5";
const SCENARIO_IDS = ["mondayMissedCleaning", "tuesdayPersonalItems",
  "wednesdayUnapprovedExpense", "thursdaySharedRoom", "fridayRepeatQuiet",
  "saturdayIllness", "sundayFutureRules"];
const CATEGORY_IDS = ["rhythmNoise", "cleanliness", "guestBoundaries", "sharedFinances", "homeWork"];
const plain = value => JSON.parse(JSON.stringify(value));

function memoryStorage(initial = []) {
  const values = new Map(initial);
  const operations = [];
  const api = {
    getItem(key) { operations.push(["get", key]); return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { operations.push(["set", key]); values.set(key, String(value)); },
    removeItem(key) { operations.push(["remove", key]); values.delete(key); },
    clear() { throw new Error("Must not clear origin"); }
  };
  return { values, operations, api };
}

function browserContext(storage = memoryStorage()) {
  const context = vm.createContext({ window: { localStorage: storage.api } });
  for (const file of ["../js/data.js", "../js/matching.js", "../js/report.js", "../js/storage.js"]) {
    vm.runInContext(readFileSync(new URL(file, import.meta.url), "utf8"), context, { filename: file });
  }
  context.fixtureJson = JSON.stringify(fixture);
  vm.runInContext("window.fixture = JSON.parse(fixtureJson)", context);
  return context;
}

test("v5 modules expose stable APIs and complete demo catalog", () => {
  const { window } = browserContext();
  assert.deepEqual(Object.keys(window.RoomMatchMatching).sort(),
    ["calculateCompatibility", "diagnoseSelection", "evaluateCandidates", "validateProfile"]);
  assert.deepEqual(Object.keys(window.RoomMatchReport).sort(), ["buildDetails", "buildSummary"]);
  assert.deepEqual(Object.keys(window.RoomMatchStorage).sort(),
    ["clearAll", "deleteProfile", "loadFavorites", "loadProfile", "saveProfile", "setFavorite"]);
  assert.equal(window.RoomMatchData.length, 4050);
  assert.deepEqual(plain(window.RoomMatchScenarios.map(day => day.id)), SCENARIO_IDS);
  assert.ok(window.RoomMatchData.every(candidate => window.RoomMatchMatching.validateProfile(candidate).valid));
});

test("v5 matching and report handle full, preliminary and excluded pairs", () => {
  const context = browserContext();
  const { window } = context;
  const { user, eligibleCandidate, excludedCandidate } = window.fixture;
  const full = window.RoomMatchMatching.calculateCompatibility(user, eligibleCandidate);
  assert.equal(full.eligible, true);
  // Only cleaning differs 4→3: its factor is 2/3, dishes matches, hence
  // cleanliness = 5/6 and H = round(80 + 20×5/6) = 97. Monday 1↔2 is
  // a close pair; K=(6×100+75)/7=675/7; S=round(.8×97+.2×675/7)=97.
  assert.deepEqual([full.stage, full.scoreKind, full.preliminaryScore, full.conflictScore,
    full.finalScore, full.score], ["full", "S", 97, 675 / 7, 97, 97]);
  assert.deepEqual(plain(full.categoryScores.map(item => item.id)), CATEGORY_IDS);
  assert.deepEqual(plain(full.scenarioBreakdown.map(item => item.id)), SCENARIO_IDS);
  const summary = window.RoomMatchReport.buildSummary(user, eligibleCandidate, full);
  const details = window.RoomMatchReport.buildDetails(user, eligibleCandidate, full);
  assert.equal(summary.score, full.score);
  assert.equal(details.score, full.score);
  assert.deepEqual(plain(details.scenarioBreakdown.map(item => item.id)), SCENARIO_IDS);
  const preliminaryUser = vm.runInContext(
    `({ ...window.fixture.user, scenarioAnswers: null })`, context);
  const preliminary = window.RoomMatchMatching.calculateCompatibility(preliminaryUser, eligibleCandidate);
  assert.equal(preliminary.score, preliminary.preliminaryScore);
  assert.equal(preliminary.conflictScore, null);
  assert.equal(preliminary.finalScore, null);
  assert.equal(preliminary.stage, "preliminary");
  assert.equal(window.RoomMatchReport.buildSummary(preliminaryUser, eligibleCandidate, preliminary).stage,
    "preliminary");
  const excluded = window.RoomMatchMatching.calculateCompatibility(user, excludedCandidate);
  assert.equal(excluded.score, null);
  assert.deepEqual(plain(excluded.blockerCodes), ["MOVE_IN_TIMING_MISMATCH"]);
  assert.equal(window.RoomMatchReport.buildSummary(user, excludedCandidate, excluded).score, null);
});

test("catalog ranking, persistence and cleanup preserve v4 and unrelated keys", () => {
  const storage = memoryStorage([["roommatch.profile.v4", "legacy"], ["unrelated", "keep"]]);
  const context = browserContext(storage);
  const { window } = context;
  const user = window.fixture.user;
  const before = JSON.stringify([user, window.RoomMatchData]);
  const evaluated = window.RoomMatchMatching.evaluateCandidates(user, window.RoomMatchData);
  assert.equal(evaluated.eligible.length + evaluated.excluded.length, 4050);
  assert.ok(evaluated.excluded.every(item => item.result.score === null && item.result.blockerCodes.length));
  for (let i = 1; i < evaluated.eligible.length; i++) {
    const previous = evaluated.eligible[i - 1], current = evaluated.eligible[i];
    assert.ok(previous.result.score > current.result.score ||
      previous.result.score === current.result.score && previous.profile.id < current.profile.id);
  }
  assert.equal(JSON.stringify([user, window.RoomMatchData]), before);
  assert.deepEqual(plain(window.RoomMatchStorage.saveProfile(user)), { ok: true });
  const saved = JSON.parse(storage.values.get(PROFILE_KEY));
  assert.equal(saved.schemaVersion, 5);
  assert.equal(Object.hasOwn(saved, "aboutMe"), false);
  const reloaded = browserContext(storage);
  assert.equal(reloaded.window.RoomMatchStorage.loadProfile().status, "loaded");
  assert.deepEqual(plain(reloaded.window.RoomMatchStorage.setFavorite("candidate-2050", true)),
    { ok: true, ids: ["candidate-2050"] });
  assert.deepEqual(plain(reloaded.window.RoomMatchStorage.setFavorite("candidate-4050", true)),
    { ok: true, ids: ["candidate-2050", "candidate-4050"] });
  assert.deepEqual(plain(reloaded.window.RoomMatchStorage.loadFavorites().ids),
    ["candidate-2050", "candidate-4050"]);
  assert.deepEqual(plain(reloaded.window.RoomMatchStorage.clearAll()), { ok: true });
  assert.equal(storage.values.has(PROFILE_KEY), false);
  assert.equal(storage.values.has(FAVORITES_KEY), false);
  assert.equal(storage.values.get("roommatch.profile.v4"), "legacy");
  assert.equal(storage.values.get("unrelated"), "keep");
  assert.ok(storage.operations.every(([, key]) => [PROFILE_KEY, FAVORITES_KEY].includes(key)));
});

test("original candidates keep the same full and preliminary rankings and result fields", () => {
  const context = browserContext();
  const { window } = context;
  const original = window.RoomMatchData.slice(0, 2050);
  const user = window.fixture.user;
  const preliminaryUser = vm.runInContext(
    `({ ...window.fixture.user, scenarioAnswers: null })`, context);
  // Fingerprints from git revision 43c31d8 with the same fixed fixture user.
  for (const [profile, expected] of [
    [user, "0bfd4f5fd339e9b2940340f8b9a65d1722ff0a542772d9a72b79080c8f5fa286"],
    [preliminaryUser, "69ab8368fbea5d617582bb113c33bb7b685e2ccc5da006666fc683ee8b6942fb"]
  ]) {
    const scores = window.RoomMatchMatching.evaluateCandidates(profile, original);
    assert.equal(scores.eligible.length, 64);
    assert.equal(scores.excluded.length, 1986);
    const results = Object.fromEntries(Object.entries(scores).map(([kind, entries]) =>
      [kind, entries.map(entry => entry.result)]));
    assert.equal(createHash("sha256").update(JSON.stringify(results)).digest("hex"), expected);
  }
});

test("H rounds an exact half-point up despite floating-point error", () => {
  const context = browserContext();
  const result = vm.runInContext(`(() => {
    const user = { ...window.fixture.user, priorities: [] };
    const candidate = { ...window.fixture.eligibleCandidate, priorities: [],
      bedtime: 4, wakeTime: 1, quietAfter: 6, cleaning: 4, dishes: 1, guests: 4,
      overnightGuests: 1, homeWorkDays: 3, foodModel: 3, personalItemsRule: 2 };
    return window.RoomMatchMatching.calculateCompatibility(user, candidate);
  })()`, context);
  assert.equal(result.preliminaryScore, 74);
});
