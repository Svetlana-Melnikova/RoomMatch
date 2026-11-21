"use strict";

import assert from "node:assert/strict";
import test from "node:test";

globalThis.window = {};
await import("../js/data.js");
await import("../js/matching.js");
const { RoomMatchGeo: geo, RoomMatchScenarios: scenarios,
  RoomMatchMatching: matching } = globalThis.window;

const scenarioIds = [
  "mondayMissedCleaning", "tuesdayPersonalItems", "wednesdayUnapprovedExpense",
  "thursdaySharedRoom", "fridayRepeatQuiet", "saturdayIllness", "sundayFutureRules"
];
const closePairs = {
  mondayMissedCleaning: ["1-2", "2-3", "2-4", "3-4"],
  tuesdayPersonalItems: ["1-2", "2-3", "3-4"],
  wednesdayUnapprovedExpense: ["1-2", "1-3", "2-4", "3-4"],
  thursdaySharedRoom: ["1-2", "1-4", "2-3"],
  fridayRepeatQuiet: ["1-2", "1-3", "2-4"],
  saturdayIllness: ["1-2", "1-3", "2-3"],
  sundayFutureRules: ["1-2", "1-4", "2-4"]
};
const city = geo.find(item => item.id === "moscow");
const district = city.divisions.find(item => item.status === "active").id;

function answers(value = 1) {
  return Object.fromEntries(scenarioIds.map(id => [id, value]));
}
function user(overrides = {}) {
  return {
    schemaVersion: 5, id: "user-local", displayName: "Пользователь", age: 27,
    sex: "female", preferredAgeMin: 18, preferredAgeMax: 100, preferredSex: "any",
    cityId: "moscow", districtSelection: { mode: "selected", districtIds: [district] },
    budgetMin: 30000, budgetMax: 50000,
    housingFormat: "seeking_room", moveInTiming: "within_month",
    bedtime: 2, bedtimeExact: null, wakeTime: 2, quietAfter: 3,
    cleaning: 1, dishes: 1, guests: 2, overnightGuests: 2, homeWorkDays: 2,
    smokingTolerance: 1, petTolerance: 4, foodModel: 2, personalItemsRule: 2,
    priorities: [], scenarioAnswers: answers(), ...overrides
  };
}
function candidate(overrides = {}) {
  return { ...user(), id: "candidate-01", displayName: "Кандидат",
    housingFormat: "offering_room", ...overrides };
}
function copy(value) { return structuredClone(value); }
function deepFreeze(value) {
  if (value && typeof value === "object") {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}
function errorAt(profile, path) {
  const result = matching.validateProfile(profile);
  assert.equal(result.valid, false);
  assert.equal(typeof result.errors[path], "string", path);
}
function thrown(fn, code) {
  assert.throws(fn, error => error instanceof TypeError && error.code === code);
}

test("M1: public API and schema 5 core and complete profiles", () => {
  assert.deepEqual(Object.keys(matching).sort(),
    ["validateProfile", "calculateCompatibility", "evaluateCandidates", "diagnoseSelection"].sort());
  assert.deepEqual(scenarios.map(item => item.id), scenarioIds);
  assert.deepEqual(matching.validateProfile(user()), { valid: true, errors: {} });
  assert.deepEqual(matching.validateProfile(user({ scenarioAnswers: null })),
    { valid: true, errors: {} });
  assert.deepEqual(matching.validateProfile(candidate()), { valid: true, errors: {} });
  errorAt(candidate({ scenarioAnswers: null }), "scenarioAnswers");
  errorAt(user({ schemaVersion: 4 }), "schemaVersion");
  errorAt(user({ housingFormat: undefined }), "housingFormat");
  errorAt(user({ moveInTiming: undefined }), "moveInTiming");
  for (const displayName of ["a@b.ru", "https://example.org", "+7 999 123-45-67"]) {
    errorAt(user({ displayName }), "displayName");
  }
});

test("M2: strict values, unknown fields, dependent answers and role IDs", () => {
  for (const value of [null, [], "x"]) {
    assert.deepEqual(matching.validateProfile(value),
      { valid: false, errors: { $: "Ожидается объект анкеты" } });
  }
  for (const field of ["sex", "preferredSex", "age", "preferredAgeMin",
    "preferredAgeMax", "cityId", "districtSelection", "budgetMin", "budgetMax",
    "housingFormat", "moveInTiming", "bedtime", "cleaning", "personalItemsRule",
    "priorities", "scenarioAnswers"]) {
    const profile = user();
    delete profile[field];
    errorAt(profile, field);
  }
  for (const sex of ["unspecified", "any", null]) errorAt(user({ sex }), "sex");
  for (const preferredSex of ["unspecified", "", null]) {
    errorAt(user({ preferredSex }), "preferredSex");
  }
  for (const age of [17, 101, 18.5, "18"]) errorAt(user({ age }), "age");
  errorAt(user({ preferredAgeMin: 31, preferredAgeMax: 30 }), "preferredAgeMin");
  errorAt(user({ budgetMin: 50001 }), "budgetMin");
  errorAt(user({ guests: 1, overnightGuests: 2 }), "overnightGuests");
  errorAt(user({ bedtime: 4, bedtimeExact: "23:00" }), "bedtimeExact");
  errorAt(user({ scenarioAnswers: { ...answers(), mondayMissedCleaning: 0 } }),
    "scenarioAnswers.mondayMissedCleaning");
  errorAt(user({ scenarioAnswers: { ...answers(), obsolete: 1 } }),
    "scenarioAnswers.obsolete");
  errorAt(user({ contacts: "secret" }), "contacts");
  for (const format of ["seeking_room", "offering_room", "joint_rent"]) {
    assert.equal(matching.validateProfile(user({ housingFormat: format })).valid, true);
  }
  for (const timing of ["asap", "within_month", "within_three_months",
    "later", "flexible"]) {
    assert.equal(matching.validateProfile(user({ moveInTiming: timing })).valid, true);
  }
  for (const id of ["candidate-01", "candidate-50", "candidate-2050", "candidate-2051", "candidate-4050"]) {
    assert.equal(matching.validateProfile(candidate({ id })).valid, true);
  }
  for (const id of ["candidate-00", "candidate-001", "candidate-4051"]) {
    errorAt(candidate({ id }), "id");
  }
});

test("M3: housing and timing hard matrices cover every pair", () => {
  const formats = ["seeking_room", "offering_room", "joint_rent"];
  for (const left of formats) for (const right of formats) {
    const expected = left === "joint_rent" ? right === "joint_rent" :
      (left === "seeking_room" && right === "offering_room") ||
      (left === "offering_room" && right === "seeking_room");
    const result = matching.calculateCompatibility(user({ housingFormat: left }),
      candidate({ housingFormat: right }));
    assert.equal(result.eligible, expected, `formats ${left}/${right}`);
    assert.equal(result.blockerCodes.includes("HOUSING_FORMAT_MISMATCH"), !expected);
  }
  const timings = ["asap", "within_month", "within_three_months", "later", "flexible"];
  const rows = ["11101", "11101", "11101", "00011", "11111"];
  for (let i = 0; i < timings.length; i += 1) for (let j = 0; j < timings.length; j += 1) {
    const result = matching.calculateCompatibility(user({ moveInTiming: timings[i] }),
      candidate({ moveInTiming: timings[j] }));
    const expected = rows[i][j] === "1";
    assert.equal(result.eligible, expected, `timing ${timings[i]}/${timings[j]}`);
    assert.equal(result.blockerCodes.includes("MOVE_IN_TIMING_MISMATCH"), !expected);
  }
});

test("M4: all independent blockers accumulate and excluded score stays null", () => {
  const otherCity = geo.find(item => item.id !== city.id);
  const blocked = matching.calculateCompatibility(
    user({ budgetMin: 30000, budgetMax: 40000, preferredAgeMin: 18,
      preferredAgeMax: 22, preferredSex: "female", sex: "female",
      housingFormat: "joint_rent", moveInTiming: "asap" }),
    candidate({ cityId: otherCity.id, districtSelection: { mode: "all", districtIds: [] },
      budgetMin: 50000, budgetMax: 60000, age: 35, preferredAgeMin: 18,
      preferredAgeMax: 22, sex: "male", preferredSex: "male",
      housingFormat: "offering_room", moveInTiming: "later" })
  );
  assert.deepEqual(blocked.blockerCodes, [
    "CITY_MISMATCH", "BUDGET_DISJOINT", "AGE_USER_REJECTS_CANDIDATE",
    "AGE_CANDIDATE_REJECTS_USER", "SEX_USER_REJECTS_CANDIDATE",
    "SEX_CANDIDATE_REJECTS_USER", "HOUSING_FORMAT_MISMATCH", "MOVE_IN_TIMING_MISMATCH"
  ]);
  assert.equal(blocked.eligible, false);
  for (const field of ["score", "preliminaryScore", "conflictScore", "finalScore",
    "individualWeightedScores", "commonBudget", "commonDistrictSelection"]) {
    assert.equal(blocked[field], null, field);
  }
  assert.deepEqual(blocked.missingData, []);
  const disjointDistrict = matching.calculateCompatibility(user(),
    candidate({ districtSelection: { mode: "selected",
      districtIds: [city.divisions.find(item => item.status === "active" &&
        item.id !== district).id] } }));
  assert.deepEqual(disjointDistrict.blockerCodes, ["DISTRICTS_DISJOINT"]);
});

test("M5: closed budget intersection and reciprocal sex/age checks", () => {
  const touching = matching.calculateCompatibility(user({ budgetMax: 40000 }),
    candidate({ budgetMin: 40000 }));
  assert.equal(touching.eligible, true);
  assert.deepEqual(touching.commonBudget, { min: 40000, max: 40000 });
  const sexOneWay = matching.calculateCompatibility(
    user({ sex: "female", preferredSex: "any" }),
    candidate({ sex: "male", preferredSex: "male" }));
  assert.deepEqual(sexOneWay.blockerCodes, ["SEX_CANDIDATE_REJECTS_USER"]);
  const ageOneWay = matching.calculateCompatibility(user({ age: 27 }),
    candidate({ preferredAgeMin: 28 }));
  assert.deepEqual(ageOneWay.blockerCodes, ["AGE_CANDIDATE_REJECTS_USER"]);
});

test("M6: H uses known answers, individual priority weights and harmonic mean", () => {
  const exact = matching.calculateCompatibility(user(), candidate());
  assert.deepEqual([exact.preliminaryScore, exact.conflictScore, exact.finalScore,
    exact.score], [100, 100, 100, 100]);
  assert.equal(exact.categoryScores.length, 5);
  const different = matching.calculateCompatibility(user(),
    candidate({ cleaning: 4 }));
  assert.equal(different.categoryScores.find(item => item.id === "cleanliness").score, 50);
  assert.equal(different.preliminaryScore, 90);
  assert.equal(different.finalScore, 92);
  const priority = matching.calculateCompatibility(user({ priorities: ["cleaning"] }),
    candidate({ cleaning: 4 }));
  const expectedUser = 100 * (1 - 0.5 * 24 / 104);
  const expectedCandidate = 90;
  const harmonic = 2 * expectedUser * expectedCandidate /
    (expectedUser + expectedCandidate);
  assert.ok(Math.abs(priority.individualWeightedScores.user - expectedUser) < 1e-9);
  assert.ok(Math.abs(priority.individualWeightedScores.candidate - expectedCandidate) < 1e-9);
  assert.equal(priority.preliminaryScore, Math.round(harmonic));
  assert.equal(priority.preliminaryScore, 89);
  assert.equal(priority.finalScore, 91);
  const unchangedWeight = matching.calculateCompatibility(
    user({ priorities: ["budget", "smoking", "pets"] }), candidate({ cleaning: 4 }));
  assert.equal(unchangedWeight.preliminaryScore, 90);
  assert.deepEqual(unchangedWeight.missingData, []);
  const bothGuestPriorities = matching.calculateCompatibility(
    user({ priorities: ["guests", "personalItems"] }),
    candidate({ priorities: ["guests", "personalItems"] }));
  assert.equal(bothGuestPriorities.categoryScores.find(item =>
    item.id === "guestBoundaries").userWeight, 22.8 / 103.8);
});

test("M7: derived overnight answer is not counted twice", () => {
  const result = matching.calculateCompatibility(
    user({ guests: 1, overnightGuests: 1 }),
    candidate({ guests: 4, overnightGuests: 4 }));
  const guestCategory = result.categoryScores.find(item => item.id === "guestBoundaries");
  assert.deepEqual(guestCategory.factors, ["guests", "personalItemsRule"]);
  assert.equal(result.habitsBreakdown.some(item => item.field === "overnightGuests"), false);
  assert.equal(guestCategory.score, 50);
});

test("M8: preliminary H and full S are distinct; K stays raw until S", () => {
  const preliminary = matching.calculateCompatibility(user({ scenarioAnswers: null }),
    candidate());
  assert.deepEqual([preliminary.stage, preliminary.scoreKind, preliminary.score,
    preliminary.preliminaryScore, preliminary.conflictScore, preliminary.finalScore],
  ["preliminary", "H", 100, 100, null, null]);
  assert.deepEqual(preliminary.scenarioBreakdown, []);
  assert.deepEqual(preliminary.missingData, []);
  const oneClose = matching.calculateCompatibility(
    user({ scenarioAnswers: { ...answers(), mondayMissedCleaning: 2 } }), candidate());
  assert.equal(oneClose.conflictScore, 675 / 7);
  assert.equal(oneClose.finalScore,
    Math.round(0.8 * oneClose.preliminaryScore + 0.2 * (675 / 7)));
  assert.deepEqual([oneClose.stage, oneClose.scoreKind, oneClose.score],
    ["full", "S", oneClose.finalScore]);
});

test("M9: seven semantic 4×4 matrices cover every ordered pair", () => {
  for (const id of scenarioIds) {
    for (let left = 1; left <= 4; left += 1) for (let right = 1; right <= 4; right += 1) {
      const result = matching.calculateCompatibility(
        user({ scenarioAnswers: { ...answers(), [id]: left } }),
        candidate({ scenarioAnswers: { ...answers(), [id]: right } }));
      const pair = `${Math.min(left, right)}-${Math.max(left, right)}`;
      const expected = left === right ? 100 : closePairs[id].includes(pair) ? 75 : 50;
      const day = result.scenarioBreakdown.find(item => item.id === id);
      assert.deepEqual([day.score, day.relation], [
        expected, expected === 100 ? "same" : expected === 75 ? "close" : "different"
      ], `${id} ${left}/${right}`);
      assert.equal(result.conflictScore, (600 + expected) / 7);
    }
  }
});

test("M10: priorities report both owners but never become hard filters", () => {
  const result = matching.calculateCompatibility(
    user({ priorities: ["smoking", "quiet"], smokingTolerance: 1 }),
    candidate({ priorities: ["smoking", "pets"], smokingTolerance: 4,
      petTolerance: 1, quietAfter: 5 }));
  assert.equal(result.eligible, true);
  assert.deepEqual(result.priorityWarnings.map(item => [item.field, item.owner]),
    [["smoking", "both"], ["quiet", "user"], ["pets", "candidate"]]);
  assert.deepEqual(result.preferenceDifferences.map(item => item.field),
    ["smokingTolerance", "petTolerance"]);
  assert.deepEqual(result.missingData, []);
  assert.deepEqual(result.blockerCodes, []);
});

test("M11: stable ranking, no mutation and public errors", () => {
  const frozenUser = deepFreeze(user());
  const low = deepFreeze(candidate({ id: "candidate-03", cleaning: 4 }));
  const highB = deepFreeze(candidate({ id: "candidate-02" }));
  const highA = deepFreeze(candidate({ id: "candidate-01" }));
  const excluded = deepFreeze(candidate({ id: "candidate-04", moveInTiming: "later" }));
  const inputs = Object.freeze([low, highB, excluded, highA]);
  const first = matching.evaluateCandidates(frozenUser, inputs);
  const second = matching.evaluateCandidates(frozenUser, inputs);
  assert.deepEqual(first, second);
  assert.deepEqual(first.eligible.map(item => item.profile.id),
    ["candidate-01", "candidate-02", "candidate-03"]);
  assert.deepEqual(first.excluded.map(item => item.profile.id), ["candidate-04"]);
  assert.deepEqual(frozenUser, user());
  assert.deepEqual(low, candidate({ id: "candidate-03", cleaning: 4 }));
  assert.deepEqual(copy(inputs), [low, highB, excluded, highA]);
  thrown(() => matching.calculateCompatibility(user({ sex: undefined }), candidate()),
    "INVALID_USER_PROFILE");
  thrown(() => matching.calculateCompatibility(user(), candidate({ age: 17 })),
    "INVALID_CANDIDATE_PROFILE");
  thrown(() => matching.evaluateCandidates(user(), null), "INVALID_CANDIDATES");
  thrown(() => matching.evaluateCandidates(user(), [candidate(), candidate()]),
    "DUPLICATE_CANDIDATE_ID");
  let error;
  try {
    matching.evaluateCandidates(user(), [candidate(), candidate({ sex: "unspecified" })]);
    assert.fail("Expected INVALID_CANDIDATE_PROFILE");
  } catch (caught) {
    error = caught;
  }
  assert.equal(error.code, "INVALID_CANDIDATE_PROFILE");
  assert.equal(error.candidateIndex, 1);
});

test("M12: independent hand-calculated H, K, S and exact fixed ranking", () => {
  // Base: five equal spheres = H 100. Changing only cleaning 1→4 makes its
  // factor 0, dishes stays 1, cleanliness = 50; H = 80 + .20×50 = 90.
  // Six equal stories plus Monday 1→2 (approved close pair):
  // K = (6×100+75)/7 = 675/7, never rounded before S.
  const baseline = user();
  const exact = candidate({ id: "candidate-01" });
  const quest = candidate({ id: "candidate-02",
    scenarioAnswers: { ...answers(), mondayMissedCleaning: 2 } });
  const habits = candidate({ id: "candidate-03", cleaning: 4 });
  const both = candidate({ id: "candidate-04", cleaning: 4,
    scenarioAnswers: { ...answers(), mondayMissedCleaning: 2 } });
  const blocked = candidate({ id: "candidate-05", moveInTiming: "later" });
  const expected = [
    ["candidate-01", 100, 100, 100],
    ["candidate-02", 100, 675 / 7, 99],
    ["candidate-03", 90, 100, 92],
    ["candidate-04", 90, 675 / 7, 91]
  ];
  const ranked = matching.evaluateCandidates(baseline, [both, blocked, habits, quest, exact]);
  assert.deepEqual(ranked.eligible.map(({ profile, result }) =>
    [profile.id, result.preliminaryScore, result.conflictScore, result.score]), expected);
  assert.deepEqual(ranked.excluded.map(({ profile, result }) =>
    [profile.id, result.score, result.blockerCodes]),
  [["candidate-05", null, ["MOVE_IN_TIMING_MISMATCH"]]]);
  assert.equal(matching.calculateCompatibility(baseline, both).finalScore,
    Math.round(.8 * 90 + .2 * (675 / 7)));
});

test("M13: empty candidates and all-excluded results keep distinct shapes", () => {
  assert.deepEqual(matching.evaluateCandidates(user(), []), { eligible: [], excluded: [] });
  const result = matching.evaluateCandidates(user(), [
    candidate({ id: "candidate-01", moveInTiming: "later" }),
    candidate({ id: "candidate-02", housingFormat: "joint_rent" })
  ]);
  assert.deepEqual(result.eligible, []);
  assert.deepEqual(result.excluded.map(item =>
    [item.profile.id, item.result.score, item.result.blockerCodes]), [
    ["candidate-01", null, ["MOVE_IN_TIMING_MISMATCH"]],
    ["candidate-02", null, ["HOUSING_FORMAT_MISMATCH"]]
  ]);
});

test("M14: compatible reasons and every excluded blocker remain explicit", () => {
  const accepted = matching.calculateCompatibility(user(), candidate());
  assert.deepEqual(accepted.housingMatch, {
    userFormat: "seeking_room", candidateFormat: "offering_room", relation: "room_pair"
  });
  assert.deepEqual(accepted.moveInMatch, {
    userTiming: "within_month", candidateTiming: "within_month", relation: "same"
  });
  const rejected = matching.calculateCompatibility(user({
    cityId: "moscow", budgetMin: 30000, budgetMax: 40000,
    preferredAgeMin: 18, preferredAgeMax: 25, preferredSex: "female",
    sex: "female"
  }), candidate({ cityId: "kazan", districtSelection: { mode: "all", districtIds: [] },
    budgetMin: 50000, budgetMax: 60000, age: 27, preferredAgeMin: 28,
    preferredAgeMax: 100, sex: "male", preferredSex: "male",
    housingFormat: "joint_rent", moveInTiming: "later" }));
  assert.deepEqual(rejected.blockerCodes, [
    "CITY_MISMATCH", "BUDGET_DISJOINT", "AGE_USER_REJECTS_CANDIDATE",
    "AGE_CANDIDATE_REJECTS_USER", "SEX_USER_REJECTS_CANDIDATE",
    "SEX_CANDIDATE_REJECTS_USER", "HOUSING_FORMAT_MISMATCH",
    "MOVE_IN_TIMING_MISMATCH"
  ]);
  assert.equal(rejected.score, null);
  assert.equal(rejected.blockers.length, 8);
  assert.deepEqual([rejected.housingMatch, rejected.moveInMatch], [null, null]);
});

test("diagnosis counts overlapping blockers without mixing other cities into local reasons", () => {
  const profile = deepFreeze(user());
  const otherDistrict = city.divisions.find(item => item.status === "active" && item.id !== district).id;
  const otherCities = Array.from({ length: 4 }, (_, i) => candidate({
    id: `candidate-0${i + 5}`, cityId: "saint_petersburg", housingFormat: "joint_rent",
    districtSelection: { mode: "all", districtIds: [] }
  }));
  const selection = deepFreeze(matching.evaluateCandidates(profile, [
    candidate({ budgetMin: 60000, budgetMax: 70000, moveInTiming: "later" }),
    candidate({ id: "candidate-02", budgetMin: 60000, budgetMax: 70000,
      districtSelection: { mode: "selected", districtIds: [otherDistrict] } }),
    candidate({ id: "candidate-03", moveInTiming: "later" }),
    candidate({ id: "candidate-04" }),
    ...otherCities
  ]));
  const before = copy({ selection, profile });
  const diagnostic = matching.diagnoseSelection(selection, profile);
  assert.deepEqual(diagnostic, {
    cityId: "moscow", status: "has_matches", eligibleCount: 1, excludedCount: 7,
    visibleEligibleCount: null, cityCandidateCount: 4, cityExcludedCount: 3, outsideCityCount: 4,
    blockerCounts: [
      { code: "CITY_MISMATCH", count: 4 }, { code: "HOUSING_FORMAT_MISMATCH", count: 4 },
      { code: "BUDGET_DISJOINT", count: 2 }, { code: "MOVE_IN_TIMING_MISMATCH", count: 2 },
      { code: "DISTRICTS_DISJOINT", count: 1 }
    ],
    cityBlockerCounts: [
      { code: "BUDGET_DISJOINT", count: 2 }, { code: "MOVE_IN_TIMING_MISMATCH", count: 2 },
      { code: "DISTRICTS_DISJOINT", count: 1 }
    ]
  });
  const reversed = { ...selection, excluded: [...selection.excluded].reverse() };
  assert.deepEqual(matching.diagnoseSelection(reversed, profile), diagnostic);
  assert.deepEqual({ selection, profile }, before);
  assert.deepEqual(selection.eligible.map(({ result }) =>
    [result.preliminaryScore, result.conflictScore, result.finalScore]), [[100, 100, 100]]);
});

test("diagnosis distinguishes hard-filter misses from text search misses", () => {
  const profile = user();
  const matched = matching.evaluateCandidates(profile, [candidate()]);
  const hidden = matching.diagnoseSelection(matched, profile, { visibleEligibleCount: 0 });
  assert.equal(hidden.status, "no_search_results");
  assert.equal(hidden.eligibleCount, 1);
  assert.equal(hidden.visibleEligibleCount, 0);
  assert.equal(matching.diagnoseSelection(matched, profile, { visibleEligibleCount: 1 }).status,
    "has_matches");
  for (const count of [-1, 2, 0.5, "0"]) {
    assert.throws(() => matching.diagnoseSelection(matched, profile,
      { visibleEligibleCount: count }), RangeError);
  }

  const blocked = matching.evaluateCandidates(profile, [candidate({ moveInTiming: "later" })]);
  const noMatches = matching.diagnoseSelection(blocked, profile, { visibleEligibleCount: 0 });
  assert.equal(noMatches.status, "no_matches");
  assert.equal(noMatches.cityCandidateCount, 1);
  assert.deepEqual(noMatches.cityBlockerCounts, [{ code: "MOVE_IN_TIMING_MISMATCH", count: 1 }]);
});

test("diagnosis reports an empty selection and a city absent from the selection", () => {
  const profile = user();
  const empty = matching.diagnoseSelection(matching.evaluateCandidates(profile, []), profile);
  assert.deepEqual(empty, {
    cityId: "moscow", status: "no_matches", eligibleCount: 0, excludedCount: 0,
    visibleEligibleCount: null, cityCandidateCount: 0, cityExcludedCount: 0, outsideCityCount: 0,
    blockerCounts: [], cityBlockerCounts: []
  });
  const outside = candidate({ cityId: "saint_petersburg",
    districtSelection: { mode: "all", districtIds: [] } });
  const noCity = matching.diagnoseSelection(matching.evaluateCandidates(profile, [outside]), profile);
  assert.equal(noCity.status, "no_matches");
  assert.equal(noCity.cityCandidateCount, 0);
  assert.equal(noCity.outsideCityCount, 1);
  assert.deepEqual(noCity.blockerCounts, [{ code: "CITY_MISMATCH", count: 1 }]);
  assert.deepEqual(noCity.cityBlockerCounts, []);
});
