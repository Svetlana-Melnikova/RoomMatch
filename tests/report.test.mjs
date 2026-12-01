import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

function setup() {
  const context = vm.createContext({ window: {} });
  for (const path of ["../js/data.js", "../js/matching.js", "../js/report.js"]) {
    vm.runInContext(readFileSync(new URL(path, import.meta.url), "utf8"),
      context, { filename: path });
  }
  return context;
}
function run(context, expression) {
  return vm.runInContext(expression, context);
}
function plain(value) {
  return JSON.parse(JSON.stringify(value));
}
const pair = `(() => {
  const candidate = window.RoomMatchData[0];
  const user = JSON.parse(JSON.stringify(candidate));
  user.id = "user-local";
  user.housingFormat = candidate.housingFormat === "seeking_room" ?
    "offering_room" : candidate.housingFormat === "offering_room" ?
    "seeking_room" : "joint_rent";
  user.preferredSex = "any";
  user.preferredAgeMin = 18;
  user.preferredAgeMax = 100;
  return {user,candidate};
})()`;

test("report exposes two public APIs and accepts the original and expanded upper IDs", () => {
  const context = setup();
  assert.deepEqual(Object.keys(context.window.RoomMatchReport).sort(),
    ["buildDetails", "buildSummary"]);
  for (const id of ["candidate-2050", "candidate-4050"]) {
    const result = run(context, `(() => {
      const {user} = ${pair};
      const candidate = JSON.parse(JSON.stringify(user));
      candidate.id = ${JSON.stringify(id)};
      candidate.housingFormat = user.housingFormat === "seeking_room" ?
        "offering_room" : user.housingFormat === "offering_room" ?
        "seeking_room" : "joint_rent";
      const match = window.RoomMatchMatching.calculateCompatibility(user,candidate);
      return window.RoomMatchReport.buildSummary(user,candidate,match);
    })()`);
    assert.equal(result.candidateId, id);
  }
});

test("preliminary report carries H and never claims quest completion", () => {
  const context = setup();
  const { result, summary, details } = run(context, `(() => {
    const {user,candidate} = ${pair};
    user.scenarioAnswers = null;
    const result = window.RoomMatchMatching.calculateCompatibility(user,candidate);
    return {result,summary:window.RoomMatchReport.buildSummary(user,candidate,result),
      details:window.RoomMatchReport.buildDetails(user,candidate,result)};
  })()`);
  assert.equal(summary.stage, "preliminary");
  assert.equal(summary.scoreKind, "H");
  assert.equal(summary.score, result.preliminaryScore);
  assert.equal(summary.conflictScore, null);
  assert.equal(summary.finalScore, null);
  assert.deepEqual(plain(details.scenarioBreakdown), []);
  assert.doesNotMatch([...summary.matches, ...summary.differences].join(" "), /ситуац/i);
  assert.equal(details.categoryAnswers.length, 5);
  assert.deepEqual(plain(details.individualWeightedScores),
    plain(result.individualWeightedScores));
});

test("full report carries H, K and S without recalculation", () => {
  const context = setup();
  const { result, summary, details } = run(context, `(() => {
    const {user,candidate} = ${pair};
    user.scenarioAnswers.mondayMissedCleaning = user.scenarioAnswers.mondayMissedCleaning === 1 ? 2 : 1;
    const result = window.RoomMatchMatching.calculateCompatibility(user,candidate);
    return {result,summary:window.RoomMatchReport.buildSummary(user,candidate,result),
      details:window.RoomMatchReport.buildDetails(user,candidate,result)};
  })()`);
  assert.equal(summary.stage, "full");
  assert.equal(summary.scoreKind, "S");
  for (const field of ["score", "preliminaryScore", "conflictScore", "finalScore"]) {
    assert.equal(summary[field], result[field], field);
  }
  assert.equal(details.scenarioBreakdown.length, 7);
  assert.deepEqual(plain(details.scenarioBreakdown), plain(result.scenarioBreakdown));
  assert.equal(details.categoryAnswers.length, 5);
  assert.ok(summary.matches.length <= 2);
  assert.ok(summary.differences.length <= 3);
  assert.ok(summary.questions.length >= 2 && summary.questions.length <= 3);
  assert.equal(new Set(summary.questions).size, summary.questions.length);
  assert.ok(details.agreementsDraft.every(text => text.startsWith("Предложение к обсуждению:")));
});

test("excluded pair has only blockers and null score", () => {
  const context = setup();
  const { summary, details, result } = run(context, `(() => {
    const {user,candidate} = ${pair};
    user.cityId = "ufa";
    user.districtSelection = {mode:"all",districtIds:[]};
    const result = window.RoomMatchMatching.calculateCompatibility(user,candidate);
    return {result,summary:window.RoomMatchReport.buildSummary(user,candidate,result),
      details:window.RoomMatchReport.buildDetails(user,candidate,result)};
  })()`);
  assert.equal(result.eligible, false);
  const expected = { candidateId: result.candidateId, eligible: false, score: null,
    blockerCodes: plain(result.blockerCodes), blockers: plain(result.blockers) };
  assert.deepEqual(plain(summary), expected);
  assert.deepEqual(plain(details), expected);
});

test("differences name both known answers and do not invent pets or smoking facts", () => {
  const context = setup();
  const report = run(context, `(() => {
    const {user,candidate} = ${pair};
    user.smokingTolerance = user.smokingTolerance === 1 ? 2 : 1;
    user.petTolerance = user.petTolerance === 1 ? 2 : 1;
    user.priorities = ["smoking","pets"];
    const result = window.RoomMatchMatching.calculateCompatibility(user,candidate);
    return window.RoomMatchReport.buildDetails(user,candidate,result);
  })()`);
  const visible = [...report.matches, ...report.differences, ...report.questions,
    ...report.recommendations, ...report.agreementsDraft].join(" ");
  assert.match(visible, /отношения к курению соседа/);
  assert.match(visible, /отношения к питомцам соседа/);
  assert.doesNotMatch(visible, /кандидат курит|кандидат держит|есть питомец/i);
});

test("validates user, candidate, result and mismatched ID in order", () => {
  const context = setup();
  const check = (expression, code, path) => assert.throws(() => run(context, expression),
    error => {
      assert.equal(error.code, code);
      if (path) assert.ok(Object.hasOwn(error.details, path));
      return true;
    });
  check("window.RoomMatchReport.buildSummary(null,null,null)", "INVALID_USER_PROFILE", "$");
  check(`(() => { const {user} = ${pair};
    return window.RoomMatchReport.buildSummary(user,null,null) })()`,
  "INVALID_CANDIDATE_PROFILE", "$");
  check(`(() => { const {user,candidate} = ${pair};
    return window.RoomMatchReport.buildSummary(user,candidate,null) })()`,
  "INVALID_MATCH_RESULT", "$");
  check(`(() => { const {user,candidate} = ${pair};
    const result = window.RoomMatchMatching.calculateCompatibility(user,candidate);
    result.candidateId = "candidate-02";
    return window.RoomMatchReport.buildSummary(user,candidate,result) })()`,
  "MISMATCHED_RESULT");
});

test("rejects corrupted scenario data without echoing profile text", () => {
  const context = setup();
  assert.throws(() => run(context, `(() => {
    const {user,candidate} = ${pair};
    const result = window.RoomMatchMatching.calculateCompatibility(user,candidate);
    result.scenarioBreakdown[0].userChoice = 5;
    return window.RoomMatchReport.buildDetails(user,candidate,result);
  })()`), error => {
    assert.equal(error.code, "INVALID_MATCH_RESULT");
    assert.ok(Object.hasOwn(error.details, "scenarioBreakdown.0"));
    assert.doesNotMatch(JSON.stringify(error), /displayName|aboutMe/);
    return true;
  });
});

test("independent full structured report for an exactly matching fixed pair", () => {
  const context = setup();
  const ids = ["mondayMissedCleaning", "tuesdayPersonalItems",
    "wednesdayUnapprovedExpense", "thursdaySharedRoom", "fridayRepeatQuiet",
    "saturdayIllness", "sundayFutureRules"];
  const user = {
    schemaVersion: 5, id: "user-local", displayName: "Саша", age: 25,
    sex: "female", preferredAgeMin: 18, preferredAgeMax: 100, preferredSex: "any",
    cityId: "moscow", districtSelection: { mode: "all", districtIds: [] },
    budgetMin: 30000, budgetMax: 50000, housingFormat: "joint_rent",
    moveInTiming: "within_month", bedtime: 1, bedtimeExact: null, wakeTime: 1,
    quietAfter: 1, cleaning: 1, dishes: 1, guests: 1, overnightGuests: 1,
    homeWorkDays: 1, smokingTolerance: 1, petTolerance: 1, foodModel: 1,
    personalItemsRule: 1, priorities: [],
    scenarioAnswers: Object.fromEntries(ids.map(id => [id, 1]))
  };
  const candidate = { ...user, id: "candidate-2050", displayName: "Лира" };
  context.inputJson = JSON.stringify({ user, candidate });
  const actual = plain(run(context, `(() => {
    const {user,candidate} = JSON.parse(inputJson);
    const result = window.RoomMatchMatching.calculateCompatibility(user,candidate);
    return window.RoomMatchReport.buildDetails(user,candidate,result);
  })()`));
  // Five 100-point categories => H=100. Seven equal choices => K=100, S=100.
  const groups = [
    ["rhythmNoise", "Режим и шум", .24, ["bedtime", "wakeTime", "quietAfter"]],
    ["cleanliness", "Чистота и обязанности", .20, ["cleaning", "dishes"]],
    ["guestBoundaries", "Гости и личные границы", .19, ["guests", "personalItemsRule"]],
    ["sharedFinances", "Финансы и общие расходы", .20, ["foodModel"]],
    ["homeWork", "Работа/учёба дома", .17, ["homeWorkDays"]]
  ];
  const labels = {
    bedtime: "До 23:00", wakeTime: "До 07:00", quietAfter: "21:00",
    cleaning: "Каждый день", dishes: "Сразу после еды", guests: "Не приглашаю",
    personalItemsRule: "Нет, только своими", foodModel: "Каждый покупает только себе",
    homeWorkDays: "Ни одного"
  };
  const expected = {
    candidateId: "candidate-2050", eligible: true, stage: "full", scoreKind: "S",
    score: 100, preliminaryScore: 100, conflictScore: 100, finalScore: 100,
    headline: "Сходство привычек и решений в семи ситуациях; условия совместной жизни стоит обсудить.",
    categoryScores: groups.map(([id, label, weight, factors]) => ({
      id, label, score: 100, userWeight: weight, candidateWeight: weight, factors
    })),
    matches: [
      "Оба выбрали «До 23:00» в вопросе «Во сколько обычно ложишься?».",
      "Оба выбрали «До 07:00» в вопросе «Когда обычно просыпаешься?»."
    ],
    differences: [], questions: ["Как распределить уборку?", "Как заранее обсуждать гостей?"],
    priorityWarnings: [],
    habitsBreakdown: groups.flatMap(([, , , fields]) => fields.map(field => ({
      field, userValue: 1, candidateValue: 1, factor: 1
    }))),
    scenarioBreakdown: ids.map(id => ({
      id, userChoice: 1, candidateChoice: 1, score: 100, relation: "same"
    })),
    preferenceDifferences: [], individualWeightedScores: { user: 100, candidate: 100 },
    missingData: [],
    categoryAnswers: groups.map(([id, , , fields]) => ({ id,
      answers: fields.map(field => ({ field, userValue: 1, candidateValue: 1,
        userLabel: labels[field], candidateLabel: labels[field] }))
    })),
    recommendations: [],
    agreementsDraft: ["Предложение к обсуждению: определить удобный порядок общих дел."]
  };
  assert.deepEqual(actual, expected);
});

test("compatible seeking and offering formats are not described as a difference", () => {
  const context = setup();
  const report = run(context, `(() => {
    const {user,candidate} = ${pair};
    const result = window.RoomMatchMatching.calculateCompatibility(user,candidate);
    return window.RoomMatchReport.buildDetails(user,candidate,result);
  })()`);
  assert.equal(report.eligible, true);
  assert.equal(report.differences.some(text => text.includes("Формат поиска жилья")), false);
  assert.equal(report.questions.includes("Как распределить поиск и предложение комнаты?"), false);
});

test("district preferences compare the selected districts independently of their order", () => {
  const context = setup();
  const summary = run(context, `(() => {
    const {user,candidate} = ${pair};
    const districts = ["moscow-002", "moscow-001"];
    user.priorities = ["district"];
    user.districtSelection = {mode: "selected", districtIds: districts};
    const other = {...candidate,
      districtSelection: {mode: "selected", districtIds: [...districts].reverse()}};
    const result = window.RoomMatchMatching.calculateCompatibility(user, other);
    return window.RoomMatchReport.buildSummary(user, other, result);
  })()`);
  assert.ok(summary);
  assert.doesNotMatch(summary.differences.join(" "), /Районы:/);
});
