import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const fixture = JSON.parse(readFileSync(new URL("./fixtures/roommatch-integration.json", import.meta.url), "utf8"));
const PROFILE_KEY = "roommatch.profile.v4";
const FAVORITES_KEY = "roommatch.favorites.v4";
const SCENARIO_IDS = ["mondayCleaning", "tuesdayGuests", "wednesdaySleep",
  "thursdayWorkStudy", "fridayExpenses", "saturdayBelongings", "sundayConflicts"];
const CATEGORY_IDS = ["rhythm", "houseRoutine", "sharedRules"];
const CITY_IDS = ["moscow", "saint_petersburg", "kazan", "yekaterinburg",
  "novosibirsk", "nizhny_novgorod", "samara", "krasnodar", "rostov_on_don", "ufa"];

function plain(value) {
  return JSON.parse(JSON.stringify(value));
}

function memoryStorage(initial = []) {
  const values = new Map(initial);
  const operations = [];
  const api = {
    getItem(key) {
      operations.push(["get", key]);
      return values.has(key) ? values.get(key) : null;
    },
    setItem(key, value) {
      operations.push(["set", key]);
      values.set(key, String(value));
    },
    removeItem(key) {
      operations.push(["remove", key]);
      values.delete(key);
    },
    clear() {
      throw new Error("Storage must never clear the entire origin");
    }
  };
  return { values, operations, api };
}

function browserContext(storage = memoryStorage()) {
  const context = vm.createContext({ window: { localStorage: storage.api } });
  for (const file of ["../js/data.js", "../js/matching.js", "../js/report.js", "../js/storage.js"]) {
    vm.runInContext(readFileSync(new URL(file, import.meta.url), "utf8"), context,
      { filename: file });
  }
  context.fixtureJson = JSON.stringify(fixture);
  vm.runInContext("window.fixture = JSON.parse(fixtureJson)", context);
  return context;
}

function broadUser(context) {
  return vm.runInContext(`(() => {
    const profile = JSON.parse(JSON.stringify(window.RoomMatchData[0]));
    profile.id = "user-local";
    profile.preferredAgeMin = 18;
    profile.preferredAgeMax = 100;
    profile.preferredSex = "any";
    profile.districtSelection = { mode: "all", districtIds: [] };
    profile.budgetMin = 5000;
    profile.budgetMax = 700000;
    return profile;
  })()`, context);
}

test("четыре реальных модуля согласуют публичные API, географию и ID историй", () => {
  const context = browserContext();
  const { window } = context;
  assert.deepEqual(Object.keys(window.RoomMatchMatching).sort(),
    ["calculateCompatibility", "evaluateCandidates", "validateProfile"]);
  assert.deepEqual(Object.keys(window.RoomMatchReport).sort(), ["buildDetails", "buildSummary"]);
  assert.deepEqual(Object.keys(window.RoomMatchStorage).sort(),
    ["clearAll", "deleteProfile", "loadFavorites", "loadProfile", "saveProfile", "setFavorite"]);
  assert.deepEqual(plain(window.RoomMatchGeo.map(city => city.id)), CITY_IDS);
  assert.equal(window.RoomMatchGeo.flatMap(city => city.divisions).length, 211);
  assert.deepEqual(plain(window.RoomMatchScenarios.map(day => day.id)), SCENARIO_IDS);
  assert.deepEqual(Object.keys(fixture.user.scenarioAnswers), SCENARIO_IDS);
  assert.equal(window.RoomMatchData.length, 50);
  for (const candidate of window.RoomMatchData) {
    assert.equal(window.RoomMatchMatching.validateProfile(candidate).valid, true, candidate.id);
    assert.ok(window.RoomMatchGeo.some(city => city.id === candidate.cityId));
  }
});

test("независимая эталонная пара проходит matching→report без пересчёта чисел", () => {
  const context = browserContext();
  const { window } = context;
  const { user, eligibleCandidate, excludedCandidate } = window.fixture;
  assert.equal(window.RoomMatchMatching.validateProfile(user).valid, true);
  assert.equal(window.RoomMatchMatching.validateProfile(eligibleCandidate).valid, true);
  const result = window.RoomMatchMatching.calculateCompatibility(user, eligibleCandidate);
  assert.deepEqual([result.habitScore, result.scenarioScore, result.score], [88, 79, 85]);
  assert.deepEqual(plain(result.categoryScores.map(item => [item.id, item.score])),
    [["rhythm", 92], ["houseRoutine", 80], ["sharedRules", 100]]);
  assert.deepEqual(plain(result.scenarioBreakdown.map(item => item.id)), SCENARIO_IDS);
  const summary = window.RoomMatchReport.buildSummary(user, eligibleCandidate, result);
  const details = window.RoomMatchReport.buildDetails(user, eligibleCandidate, result);
  assert.deepEqual(plain(summary), fixture.summary);
  assert.equal(details.score, result.score);
  assert.equal(details.habitScore, result.habitScore);
  assert.equal(details.scenarioScore, result.scenarioScore);
  assert.deepEqual(plain(details.categoryScores), plain(result.categoryScores));
  assert.deepEqual(plain(details.scenarioBreakdown.map(item => item.id)), SCENARIO_IDS);
  assert.deepEqual(plain(details.questions), plain(summary.questions));
  const blocked = window.RoomMatchMatching.calculateCompatibility(user, excludedCandidate);
  assert.equal(blocked.score, null);
  assert.deepEqual(plain(blocked.blockerCodes), fixture.excludedResult.blockerCodes);
  assert.deepEqual(plain(window.RoomMatchReport.buildSummary(user, excludedCandidate, blocked)),
    fixture.excludedSummary);
});

test("сквозной каталог: подбор, сортировка, отчёт, сохранение, избранное и очистка", () => {
  const storage = memoryStorage([["unrelated", "keep"], ["roommatch.profile.v3", "legacy"]]);
  const context = browserContext(storage);
  const { window } = context;
  const user = broadUser(context);
  assert.equal(window.RoomMatchMatching.validateProfile(user).valid, true);
  const before = JSON.stringify([user, window.RoomMatchData]);
  const evaluated = window.RoomMatchMatching.evaluateCandidates(user, window.RoomMatchData);
  assert.equal(evaluated.eligible.length, 6);
  assert.equal(evaluated.excluded.length, 44);
  assert.deepEqual(plain(evaluated.eligible.map(entry => [entry.profile.id, entry.result.score])),
    [["candidate-01", 100], ["candidate-06", 74], ["candidate-05", 67],
      ["candidate-08", 56], ["candidate-03", 50], ["candidate-04", 47]]);
  assert.equal(evaluated.eligible.length + evaluated.excluded.length, window.RoomMatchData.length);
  assert.ok(evaluated.excluded.every(entry => entry.result.eligible === false &&
    entry.result.score === null && entry.result.blockerCodes.length > 0));
  for (const [index, entry] of evaluated.eligible.entries()) {
    assert.equal(entry.result.eligible, true);
    assert.equal(entry.result.blockerCodes.length, 0);
    if (index > 0) {
      const prior = evaluated.eligible[index - 1];
      assert.ok(prior.result.score > entry.result.score ||
        (prior.result.score === entry.result.score && prior.profile.id < entry.profile.id));
    }
  }
  const chosen = evaluated.eligible[0];
  const summary = window.RoomMatchReport.buildSummary(user, chosen.profile, chosen.result);
  const details = window.RoomMatchReport.buildDetails(user, chosen.profile, chosen.result);
  assert.equal(summary.candidateId, chosen.profile.id);
  assert.equal(summary.score, chosen.result.score);
  assert.deepEqual(plain(summary.categoryScores.map(item => item.id)), CATEGORY_IDS);
  assert.deepEqual(plain(details.categoryScores.map(item => item.id)), CATEGORY_IDS);
  assert.deepEqual(plain(details.scenarioBreakdown.map(item => item.id)), SCENARIO_IDS);
  assert.equal(details.habitsBreakdown.length, 10);
  assert.deepEqual(plain(details.questions), plain(summary.questions));
  assert.equal(JSON.stringify([user, window.RoomMatchData]), before);

  assert.deepEqual(plain(window.RoomMatchStorage.saveProfile(user)), { ok: true });
  const saved = JSON.parse(storage.values.get(PROFILE_KEY));
  const expected = plain(user);
  delete expected.aboutMe;
  assert.deepEqual(saved, expected);
  assert.deepEqual([...storage.values.keys()].sort(),
    ["unrelated", "roommatch.profile.v3", PROFILE_KEY].sort());
  const reloaded = browserContext(storage);
  const loaded = reloaded.window.RoomMatchStorage.loadProfile();
  assert.equal(loaded.ok, true);
  assert.equal(loaded.status, "loaded");
  assert.deepEqual(plain(loaded.profile), expected);
  assert.equal(reloaded.window.RoomMatchMatching.validateProfile(loaded.profile).valid, true);
  const reevaluated = reloaded.window.RoomMatchMatching.evaluateCandidates(loaded.profile,
    reloaded.window.RoomMatchData);
  assert.deepEqual(plain(reevaluated.eligible.map(entry => [entry.profile.id, entry.result.score])),
    plain(evaluated.eligible.map(entry => [entry.profile.id, entry.result.score])));
  assert.deepEqual(plain(reloaded.window.RoomMatchStorage.setFavorite(chosen.profile.id, true)),
    { ok: true, ids: [chosen.profile.id] });
  assert.deepEqual(plain(reloaded.window.RoomMatchStorage.loadFavorites()),
    { ok: true, ids: [chosen.profile.id], removedIds: [] });
  assert.deepEqual(plain(reloaded.window.RoomMatchStorage.setFavorite(chosen.profile.id, false)),
    { ok: true, ids: [] });
  assert.deepEqual(plain(reloaded.window.RoomMatchStorage.deleteProfile()), { ok: true });
  assert.deepEqual(plain(reloaded.window.RoomMatchStorage.loadProfile()),
    fixture.storageExamples.loadMissing);
  assert.deepEqual(plain(reloaded.window.RoomMatchStorage.setFavorite(chosen.profile.id, true)),
    { ok: true, ids: [chosen.profile.id] });
  assert.deepEqual(plain(reloaded.window.RoomMatchStorage.clearAll()), { ok: true });
  assert.equal(storage.values.has(PROFILE_KEY), false);
  assert.equal(storage.values.has(FAVORITES_KEY), false);
  assert.equal(storage.values.get("unrelated"), "keep");
  assert.equal(storage.values.get("roommatch.profile.v3"), "legacy");
  assert.ok(storage.operations.every(([, key]) => [PROFILE_KEY, FAVORITES_KEY].includes(key)));
});

test("запрещённые поля и рассчитанные проценты не попадают в хранилище", () => {
  const storage = memoryStorage();
  const context = browserContext(storage);
  const { window } = context;
  const user = broadUser(context);
  user.aboutMe = "Только текст для текущей вкладки";
  assert.equal(window.RoomMatchStorage.saveProfile(user).ok, true);
  const firstRaw = storage.values.get(PROFILE_KEY);
  const prohibited = ["aboutMe", "contacts", "contactDraft", "demoRequest", "score",
    "habitScore", "scenarioScore", "eligible", "RoomMatchData"];
  const saved = JSON.parse(firstRaw);
  for (const field of prohibited) assert.equal(Object.hasOwn(saved, field), false, field);
  for (const field of prohibited.filter(name => name !== "aboutMe")) {
    const invalid = { ...user, [field]: "forbidden" };
    assert.equal(window.RoomMatchStorage.saveProfile(invalid).code, "INVALID", field);
    assert.equal(storage.values.get(PROFILE_KEY), firstRaw, field);
  }
  assert.deepEqual([...storage.values.keys()], [PROFILE_KEY]);
});

test("пустой результат подбора и блокеры остаются честными", () => {
  const context = browserContext();
  const { window } = context;
  const evaluated = window.RoomMatchMatching.evaluateCandidates(window.fixture.user,
    window.RoomMatchData);
  assert.equal(evaluated.eligible.length, 0);
  assert.equal(evaluated.excluded.length, 50);
  const first = evaluated.excluded[0];
  const summary = window.RoomMatchReport.buildSummary(window.fixture.user, first.profile,
    first.result);
  assert.equal(summary.eligible, false);
  assert.equal(summary.score, null);
  assert.deepEqual(plain(summary.blockerCodes), plain(first.result.blockerCodes));
  assert.equal(Object.hasOwn(summary, "matches"), false);
});
