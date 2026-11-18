"use strict";

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

globalThis.window = {};
await import("../js/data.js");
await import("../js/matching.js");
const { RoomMatchData: catalog, RoomMatchMatching: matching, RoomMatchGeo: geo } = globalThis.window;
const fixture = JSON.parse(readFileSync(new URL("./fixtures/roommatch-integration.json", import.meta.url), "utf8"));
const scenarioIds = ["mondayCleaning", "tuesdayGuests", "wednesdaySleep",
  "thursdayWorkStudy", "fridayExpenses", "saturdayBelongings", "sundayConflicts"];
const factorFields = ["bedtime", "wakeTime", "quietAfter", "cleaning", "dishes", "guests",
  "overnightGuests", "homeWorkDays", "foodModel", "personalItemsRule"];
const resultKeys = ["candidateId", "eligible", "score", "habitScore", "scenarioScore",
  "blockerCodes", "blockers", "commonBudget", "commonDistrictSelection", "categoryScores",
  "habitsBreakdown", "scenarioBreakdown", "preferenceDifferences", "priorityWarnings"];
const tensionPairs = {
  mondayCleaning: ["1-4"], tuesdayGuests: ["2-3", "3-4"],
  wednesdaySleep: ["1-3", "3-4"], thursdayWorkStudy: [],
  fridayExpenses: ["2-4"], saturdayBelongings: ["1-4", "3-4"],
  sundayConflicts: []
};

function copy(value) { return JSON.parse(JSON.stringify(value)); }
function user() { return copy(fixture.user); }
function candidate() { return copy(fixture.eligibleCandidate); }
function excluded() { return copy(fixture.excludedCandidate); }
function changed(profile, fields) { return { ...copy(profile), ...fields }; }
function validateError(profile, path) {
  const result = matching.validateProfile(profile);
  assert.equal(result.valid, false);
  assert.equal(typeof result.errors[path], "string", `missing error ${path}`);
  return result;
}
function thrown(fn, code) {
  let error;
  try { fn(); } catch (caught) { error = caught; }
  assert.ok(error instanceof TypeError, `expected TypeError for ${code}`);
  assert.equal(error.code, code);
  return error;
}
function deepFreeze(value) {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}
function assertExcluded(result, codes) {
  assert.equal(result.eligible, false);
  assert.deepEqual(result.blockerCodes, codes);
  for (const key of ["score", "habitScore", "scenarioScore", "commonBudget", "commonDistrictSelection"]) {
    assert.equal(result[key], null, key);
  }
  for (const key of ["categoryScores", "habitsBreakdown", "scenarioBreakdown",
    "preferenceDifferences", "priorityWarnings"]) assert.deepEqual(result[key], [], key);
}

test("M1: three public functions and all 50 complete catalog profiles", () => {
  assert.deepEqual(Object.keys(matching).sort(),
    ["validateProfile", "calculateCompatibility", "evaluateCandidates"].sort());
  for (const profile of [fixture.user, fixture.eligibleCandidate, fixture.excludedCandidate, ...catalog]) {
    assert.deepEqual(matching.validateProfile(profile), { valid: true, errors: {} }, profile.id);
  }
  assert.equal(catalog.length, 50);
  assert.equal(geo.length, 10);
});

test("M2: wrong root type and missing mandatory values yield flat errors without throwing", () => {
  for (const value of [null, [], "анкета", 12]) {
    assert.deepEqual(matching.validateProfile(value), fixture.inputErrorExamples.validateWrongType);
  }
  const complete = user();
  for (const field of ["schemaVersion", "id", "displayName", "age", "sex",
    "preferredAgeMin", "preferredAgeMax", "preferredSex", "cityId", "districtSelection",
    "budgetMin", "budgetMax", "bedtime", "bedtimeExact", "wakeTime", "quietAfter",
    "cleaning", "dishes", "guests", "overnightGuests", "homeWorkDays", "smokingTolerance",
    "petTolerance", "foodModel", "personalItemsRule", "priorities", "scenarioAnswers"]) {
    const profile = copy(complete);
    delete profile[field];
    validateError(profile, field);
  }
  const missingSex = copy(complete);
  delete missingSex.sex;
  assert.equal(matching.validateProfile(missingSex).errors.sex,
    fixture.inputErrorExamples.validateMissingSex.errors.sex);
  const many = changed(complete, { age: 17, sex: "unspecified", preferredSex: "",
    budgetMin: 40001, budgetMax: 40000 });
  const errors = matching.validateProfile(many).errors;
  for (const field of ["age", "sex", "preferredSex", "budgetMin", "budgetMax"]) {
    assert.equal(typeof errors[field], "string", field);
  }
});

test("M3: age, sex, age preferences and budget enforce exact types and inclusive bounds", () => {
  for (const age of [17, 101, 18.5, "18", NaN, Infinity, null]) validateError(changed(user(), { age }), "age");
  for (const age of [18, 100]) assert.equal(matching.validateProfile(changed(user(), { age })).valid, true);
  for (const sex of ["unspecified", "any", "", null]) validateError(changed(user(), { sex }), "sex");
  for (const preferredSex of ["unspecified", "", null]) {
    validateError(changed(user(), { preferredSex }), "preferredSex");
  }
  for (const preferredSex of ["male", "female", "any"]) {
    assert.equal(matching.validateProfile(changed(user(), { preferredSex })).valid, true);
  }
  validateError(changed(user(), { preferredAgeMin: 17 }), "preferredAgeMin");
  validateError(changed(user(), { preferredAgeMax: 101 }), "preferredAgeMax");
  validateError(changed(user(), { preferredAgeMin: 40, preferredAgeMax: 30 }), "preferredAgeMin");
  assert.equal(matching.validateProfile(changed(user(), { preferredAgeMin: 18, preferredAgeMax: 100 })).valid, true);
  for (const amount of [4999, 700001, 5500.5, "5500", NaN, Infinity]) {
    validateError(changed(user(), { budgetMin: amount }), "budgetMin");
  }
  validateError(changed(user(), { budgetMin: 60000, budgetMax: 50000 }), "budgetMax");
  assert.equal(matching.validateProfile(changed(user(), { budgetMin: 5000, budgetMax: 700000 })).valid, true);
  assert.equal(matching.validateProfile(changed(user(), { budgetMin: 5001, budgetMax: 5001 })).valid, true);
});

test("M4: city and districts require active IDs of the chosen city and canonical modes", () => {
  validateError(changed(user(), { cityId: "unknown" }), "cityId");
  validateError(changed(user(), { districtSelection: null }), "districtSelection");
  validateError(changed(user(), { districtSelection: { mode: "selected", districtIds: [] } }),
    "districtSelection.districtIds");
  validateError(changed(user(), { districtSelection: { mode: "all", districtIds: ["kazan-002"] } }),
    "districtSelection.districtIds");
  validateError(changed(user(), { districtSelection: { mode: "selected", districtIds: ["moscow-001"] } }),
    "districtSelection.districtIds");
  validateError(changed(user(), { districtSelection: { mode: "selected",
    districtIds: ["kazan-002", "kazan-002"] } }), "districtSelection.districtIds");
  validateError(changed(user(), { districtSelection: { mode: "selected",
    districtIds: ["kazan-002"], extra: true } }), "districtSelection.extra");
  validateError(changed(user(), { districtSelection: { mode: "neither", districtIds: [] } }),
    "districtSelection.mode");
  assert.equal(matching.validateProfile(changed(user(), {
    districtSelection: { mode: "all", districtIds: [] }
  })).valid, true);
});

test("M5: bedtime exactness, overnight guests and coded household answers are checked", () => {
  for (const [bedtime, bedtimeExact] of [[1, "06:00"], [1, "22:30"],
    [2, "23:00"], [2, "00:00"], [2, "01:00"], [3, "01:30"], [3, "05:30"], [4, null]]) {
    assert.equal(matching.validateProfile(changed(user(), { bedtime, bedtimeExact })).valid, true);
  }
  for (const [bedtime, bedtimeExact] of [[1, "23:00"], [2, "01:30"],
    [3, "01:00"], [4, "23:00"], [2, "23:45"], [2, "24:00"], [2, "5:30"], [2, ""]]) {
    validateError(changed(user(), { bedtime, bedtimeExact }), "bedtimeExact");
  }
  validateError(changed(user(), { guests: 1, overnightGuests: 2 }), "overnightGuests");
  assert.equal(matching.validateProfile(changed(user(), { guests: 1, overnightGuests: 1 })).valid, true);
  for (const [field, bad] of [["wakeTime", 5], ["quietAfter", 7], ["cleaning", 0],
    ["dishes", "2"], ["guests", 5], ["homeWorkDays", null],
    ["smokingTolerance", 5], ["petTolerance", 6], ["foodModel", 0],
    ["personalItemsRule", 4]]) validateError(changed(user(), { [field]: bad }), field);
});

test("M6: priorities, seven numeric stories, optional text and unknown fields", () => {
  assert.equal(matching.validateProfile(changed(user(), { priorities: [] })).valid, true);
  assert.equal(matching.validateProfile(changed(user(), { priorities: ["quiet", "pets", "budget"] })).valid, true);
  for (const priorities of [["quiet", "quiet"], ["budget", "quiet", "pets", "district"], ["old"]]) {
    validateError(changed(user(), { priorities }), "priorities");
  }
  const sparse = Array(1);
  validateError(changed(user(), { priorities: sparse }), "priorities");
  for (const id of scenarioIds) {
    for (const answer of [1, 2, 3, 4]) {
      assert.equal(matching.validateProfile(changed(user(), {
        scenarioAnswers: { ...user().scenarioAnswers, [id]: answer }
      })).valid, true);
    }
    for (const answer of [0, 5, "2", null]) {
      validateError(changed(user(), { scenarioAnswers: { ...user().scenarioAnswers,
        [id]: answer } }), `scenarioAnswers.${id}`);
    }
    const missing = user().scenarioAnswers;
    delete missing[id];
    validateError(changed(user(), { scenarioAnswers: missing }), `scenarioAnswers.${id}`);
  }
  validateError(changed(user(), { scenarioAnswers: { ...user().scenarioAnswers, extra: 1 } }),
    "scenarioAnswers.extra");
  validateError(changed(user(), { contacts: { telegram: "demo" } }), "contacts");
  validateError(changed(user(), { about: "old field" }), "about");
  validateError(changed(user(), { aboutMe: "x".repeat(301) }), "aboutMe");
  const noAbout = user();
  delete noAbout.aboutMe;
  assert.equal(matching.validateProfile(noAbout).valid, true);
});

test("M7: full agreement yields B=Q=S=100 and three 100-point categories", () => {
  const other = changed(user(), { id: "candidate-49" });
  const result = matching.calculateCompatibility(user(), other);
  assert.equal(result.eligible, true);
  assert.deepEqual([result.habitScore, result.scenarioScore, result.score], [100, 100, 100]);
  assert.deepEqual(result.categoryScores.map(item => item.score), [100, 100, 100]);
  assert.deepEqual(result.scenarioBreakdown.map(item => item.relation), Array(7).fill("same"));
  assert.equal(result.habitsBreakdown.length, 10);
  assert.deepEqual(result.blockerCodes, []);
  assert.deepEqual(result.priorityWarnings, []);
});

test("M8: independent JSON fixture fixes exact B/Q/S, categories and result shape", () => {
  const actual = matching.calculateCompatibility(user(), candidate());
  const expected = fixture.eligibleResult;
  assert.deepEqual(Object.keys(actual), Object.keys(expected));
  assert.deepEqual([actual.habitScore, actual.scenarioScore, actual.score], [88, 79, 85]);
  for (const key of ["candidateId", "eligible", "blockerCodes", "blockers", "commonBudget",
    "commonDistrictSelection", "categoryScores", "scenarioBreakdown", "preferenceDifferences",
    "priorityWarnings"]) assert.deepEqual(actual[key], expected[key], key);
  assert.deepEqual(actual.habitsBreakdown.map(item => item.field), factorFields);
  for (const [index, item] of actual.habitsBreakdown.entries()) {
    const reference = expected.habitsBreakdown[index];
    assert.deepEqual([item.field, item.userValue, item.candidateValue],
      [reference.field, reference.userValue, reference.candidateValue]);
    assert.ok(Math.abs(item.factor - reference.factor) < 1e-10, item.field);
  }
});

test("M9: fixture exclusion returns five exact ordered reasons, null scores and empty breakdowns", () => {
  const result = matching.calculateCompatibility(user(), excluded());
  assert.deepEqual(result, fixture.excludedResult);
  assertExcluded(result, fixture.excludedResult.blockerCodes);
});

test("M10: each hard filter acts independently; sex and age are checked in both directions", () => {
  const cases = [
    ["CITY_MISMATCH", { cityId: "moscow", districtSelection: { mode: "selected", districtIds: ["moscow-001"] } }],
    ["DISTRICTS_DISJOINT", { districtSelection: { mode: "selected", districtIds: ["kazan-003"] } }],
    ["BUDGET_DISJOINT", { budgetMin: 40001, budgetMax: 45000 }],
    ["AGE_USER_REJECTS_CANDIDATE", { age: 27 }],
    ["AGE_CANDIDATE_REJECTS_USER", { preferredAgeMin: 20 }],
    ["SEX_USER_REJECTS_CANDIDATE", { sex: "male" }],
    ["SEX_CANDIDATE_REJECTS_USER", { preferredSex: "male" }]
  ];
  for (const [code, overrides] of cases) {
    const result = matching.calculateCompatibility(user(), changed(candidate(), overrides));
    assertExcluded(result, [code]);
    assert.equal(result.blockers.length, 1);
    assert.ok(result.blockers[0].length > 0);
  }
  assert.equal(matching.calculateCompatibility(changed(user(), { preferredSex: "any" }),
    changed(candidate(), { sex: "male" })).eligible, true);
  assert.equal(matching.calculateCompatibility(changed(user(), { sex: "male" }),
    candidate()).eligible, true); // candidate.preferredSex = any
  const boundaryUser = changed(user(), { age: 18, preferredAgeMin: 100, preferredAgeMax: 100 });
  const boundaryCandidate = changed(candidate(), { age: 100,
    preferredAgeMin: 18, preferredAgeMax: 18 });
  assert.equal(matching.calculateCompatibility(boundaryUser, boundaryCandidate).eligible, true);
});

test("M11: all applicable blockers accumulate; city mismatch suppresses district-only code", () => {
  const bothSex = changed(excluded(), { preferredSex: "male" });
  assertExcluded(matching.calculateCompatibility(user(), bothSex), [
    "DISTRICTS_DISJOINT", "BUDGET_DISJOINT", "AGE_USER_REJECTS_CANDIDATE",
    "AGE_CANDIDATE_REJECTS_USER", "SEX_USER_REJECTS_CANDIDATE", "SEX_CANDIDATE_REJECTS_USER"
  ]);
  const differentCity = changed(bothSex, { cityId: "moscow",
    districtSelection: { mode: "selected", districtIds: ["moscow-001"] } });
  assertExcluded(matching.calculateCompatibility(user(), differentCity), [
    "CITY_MISMATCH", "BUDGET_DISJOINT", "AGE_USER_REJECTS_CANDIDATE",
    "AGE_CANDIDATE_REJECTS_USER", "SEX_USER_REJECTS_CANDIDATE", "SEX_CANDIDATE_REJECTS_USER"
  ]);
});

test("M12: exact budget touch is eligible and the next ruble is excluded", () => {
  const touching = changed(candidate(), { budgetMin: 40000, budgetMax: 50000 });
  const result = matching.calculateCompatibility(user(), touching);
  assert.equal(result.eligible, true);
  assert.deepEqual(result.commonBudget, { min: 40000, max: 40000 });
  assertExcluded(matching.calculateCompatibility(user(), changed(touching, { budgetMin: 40001 })),
    ["BUDGET_DISJOINT"]);
});

test("M13: all/selected combinations intersect and district IDs follow geographic order", () => {
  const all = { mode: "all", districtIds: [] };
  const selected = { mode: "selected", districtIds: ["kazan-006", "kazan-002"] };
  for (const [left, right, expected] of [
    [all, all, all],
    [all, selected, { mode: "selected", districtIds: ["kazan-002", "kazan-006"] }],
    [selected, all, { mode: "selected", districtIds: ["kazan-002", "kazan-006"] }],
    [selected, selected, { mode: "selected", districtIds: ["kazan-002", "kazan-006"] }]
  ]) {
    const result = matching.calculateCompatibility(changed(user(), { districtSelection: left }),
      changed(candidate(), { districtSelection: right }));
    assert.equal(result.eligible, true);
    assert.deepEqual(result.commonDistrictSelection, expected);
  }
});

test("M14: seven 4×4 matrices are symmetric and use only same/negotiable/tension", () => {
  for (const id of scenarioIds) {
    for (let left = 1; left <= 4; left += 1) {
      for (let right = 1; right <= 4; right += 1) {
        const first = changed(user(), { scenarioAnswers: { ...user().scenarioAnswers, [id]: left } });
        const second = changed(candidate(), { scenarioAnswers: { ...user().scenarioAnswers, [id]: right } });
        const pair = `${Math.min(left, right)}-${Math.max(left, right)}`;
        const expectedScore = left === right ? 100 : tensionPairs[id].includes(pair) ? 0 : 50;
        const expectedRelation = left === right ? "same" : expectedScore === 0 ? "tension" : "negotiable";
        const result = matching.calculateCompatibility(first, second);
        const day = result.scenarioBreakdown.find(item => item.id === id);
        assert.deepEqual([day.score, day.relation], [expectedScore, expectedRelation], `${id} ${left}/${right}`);
        assert.equal(result.scenarioScore, Math.round((600 + expectedScore) / 7));
      }
    }
  }
});

test("M15: B and Q round once, then S uses rounded B/Q; a low eligible score stays visible", () => {
  const oneDishDifference = changed(candidate(), { dishes: 2,
    scenarioAnswers: { ...user().scenarioAnswers } });
  const base = changed(user(), { dishes: 1 });
  const near = changed(oneDishDifference, { bedtime: base.bedtime, wakeTime: base.wakeTime,
    quietAfter: base.quietAfter, cleaning: base.cleaning, guests: base.guests,
    overnightGuests: base.overnightGuests, homeWorkDays: base.homeWorkDays,
    foodModel: base.foodModel, personalItemsRule: base.personalItemsRule });
  const rounded = matching.calculateCompatibility(base, near);
  assert.deepEqual([rounded.habitScore, rounded.scenarioScore, rounded.score], [97, 100, 98]);
  const halfStep = matching.calculateCompatibility(user(), changed(candidate(), {
    bedtime: 1, bedtimeExact: null,
    scenarioAnswers: { ...candidate().scenarioAnswers, mondayCleaning: 1 }
  }));
  assert.deepEqual([halfStep.habitScore, halfStep.scenarioScore, halfStep.score], [83, 79, 82]);
  const rawB = 10 * halfStep.habitsBreakdown.reduce((sum, item) => sum + item.factor, 0);
  const rawQ = halfStep.scenarioBreakdown.reduce((sum, item) => sum + item.score, 0) / 7;
  assert.equal(Math.round(0.7 * rawB + 0.3 * rawQ), 81);
  const lowUser = changed(user(), { bedtime: 1, bedtimeExact: null, wakeTime: 1,
    quietAfter: 1, cleaning: 1, dishes: 1, guests: 1, overnightGuests: 1,
    homeWorkDays: 1, foodModel: 1, personalItemsRule: 1,
    scenarioAnswers: Object.fromEntries(scenarioIds.map(id => [id, 1])) });
  const lowCandidate = changed(candidate(), { bedtime: 3, bedtimeExact: null, wakeTime: 3,
    quietAfter: 5, cleaning: 4, dishes: 4, guests: 4, overnightGuests: 4,
    homeWorkDays: 4, foodModel: 3, personalItemsRule: 3,
    scenarioAnswers: { mondayCleaning: 4, tuesdayGuests: 3, wednesdaySleep: 3,
      thursdayWorkStudy: 4, fridayExpenses: 4, saturdayBelongings: 4, sundayConflicts: 4 } });
  const low = matching.calculateCompatibility(lowUser, lowCandidate);
  assert.equal(low.eligible, true);
  assert.ok(low.score < 70);
  assert.equal(low.score, Math.round(0.7 * low.habitScore + 0.3 * low.scenarioScore));
  const ranked = matching.evaluateCandidates(lowUser, [lowCandidate]);
  assert.equal(ranked.eligible.length, 1);
  assert.equal(ranked.eligible[0].result.score, low.score);
});

test("M16: preference differences and warnings are machine-readable, ordered and do not change scores", () => {
  const { userOverrides, candidateOverrides, expectedPreferenceDifferences,
    expectedPriorityWarnings, expectedScores } = fixture.preferenceDifferenceCase;
  const base = matching.calculateCompatibility(user(), candidate());
  const result = matching.calculateCompatibility(changed(user(), userOverrides),
    changed(candidate(), candidateOverrides));
  assert.deepEqual(result.preferenceDifferences, expectedPreferenceDifferences);
  assert.deepEqual(result.priorityWarnings, expectedPriorityWarnings);
  assert.deepEqual([result.habitScore, result.scenarioScore, result.score],
    [expectedScores.habitScore, expectedScores.scenarioScore, expectedScores.score]);
  const candidatePriorities = changed(candidate(), { priorities: ["budget", "guests", "pets"] });
  assert.deepEqual(matching.calculateCompatibility(user(), candidatePriorities).priorityWarnings,
    base.priorityWarnings);
  assert.deepEqual(matching.calculateCompatibility(changed(user(), { priorities: [] }), candidate())
    .priorityWarnings, []);
  const overnightOnly = matching.calculateCompatibility(changed(user(), { priorities: ["guests"] }),
    changed(candidate(), { guests: user().guests, overnightGuests: 2 }));
  assert.deepEqual(overnightOnly.priorityWarnings.map(item => item.field), ["guests"]);
});

test("M17: evaluateCandidates sorts eligible score then ID; excluded keep input order", () => {
  const a = changed(candidate(), { id: "candidate-03" });
  const b = changed(candidate(), { id: "candidate-02" });
  const high = changed(user(), { id: "candidate-04" });
  const failA = changed(excluded(), { id: "candidate-05" });
  const failB = changed(excluded(), { id: "candidate-06" });
  const result = matching.evaluateCandidates(user(), [a, failA, b, high, failB]);
  assert.deepEqual(result.eligible.map(item => item.profile.id),
    ["candidate-04", "candidate-02", "candidate-03"]);
  assert.deepEqual(result.excluded.map(item => item.profile.id),
    ["candidate-05", "candidate-06"]);
  assert.deepEqual(matching.evaluateCandidates(user(), []), { eligible: [], excluded: [] });
  const all = matching.evaluateCandidates(user(), catalog);
  assert.equal(all.eligible.length + all.excluded.length, 50);
  assert.ok(all.eligible.every(item => item.result.eligible));
  assert.ok(all.excluded.every(item => item.result.score === null));
});

test("M18: no calculation or validation mutates frozen input objects", () => {
  const beforeUser = user();
  const beforeCandidates = [candidate(), excluded()];
  const frozenUser = deepFreeze(copy(beforeUser));
  const frozenCandidates = deepFreeze(copy(beforeCandidates));
  matching.validateProfile(frozenUser);
  const first = matching.evaluateCandidates(frozenUser, frozenCandidates);
  const second = matching.evaluateCandidates(frozenUser, frozenCandidates);
  assert.deepEqual(first, second);
  assert.deepEqual(frozenUser, beforeUser);
  assert.deepEqual(frozenCandidates, beforeCandidates);
});

test("M19: public calculation errors carry stable codes, details and index precedence", () => {
  const invalidUser = changed(user(), { sex: undefined });
  const invalidCandidate = changed(candidate(), { age: undefined });
  let error = thrown(() => matching.calculateCompatibility(invalidUser, invalidCandidate),
    "INVALID_USER_PROFILE");
  assert.equal(error.details.sex, fixture.inputErrorExamples.invalidUserError.details.sex);
  error = thrown(() => matching.calculateCompatibility(user(), invalidCandidate),
    "INVALID_CANDIDATE_PROFILE");
  assert.equal(error.details.age, fixture.inputErrorExamples.invalidCandidateError.details.age);
  assert.equal(error.candidateIndex, undefined);
  error = thrown(() => matching.evaluateCandidates(invalidUser, null), "INVALID_USER_PROFILE");
  assert.equal(typeof error.details.sex, "string");
  error = thrown(() => matching.evaluateCandidates(user(), null), "INVALID_CANDIDATES");
  assert.deepEqual(error.details, fixture.inputErrorExamples.invalidCandidatesError.details);
  error = thrown(() => matching.evaluateCandidates(user(), [candidate(), invalidCandidate]),
    "INVALID_CANDIDATE_PROFILE");
  assert.equal(error.candidateIndex, 1);
  assert.equal(typeof error.details.age, "string");
  error = thrown(() => matching.evaluateCandidates(user(), [candidate(), candidate()]),
    "DUPLICATE_CANDIDATE_ID");
  assert.equal(error.candidateId, "candidate-01");
  // Candidate validation of the whole array precedes duplicate detection.
  error = thrown(() => matching.evaluateCandidates(user(), [candidate(), candidate(), invalidCandidate]),
    "INVALID_CANDIDATE_PROFILE");
  assert.equal(error.candidateIndex, 2);
  error = thrown(() => matching.evaluateCandidates(user(), [candidate(), , candidate()]),
    "INVALID_CANDIDATE_PROFILE");
  assert.equal(error.candidateIndex, 1);
  thrown(() => matching.calculateCompatibility(candidate(), candidate()), "INVALID_USER_PROFILE");
  thrown(() => matching.calculateCompatibility(user(), user()), "INVALID_CANDIDATE_PROFILE");
});
