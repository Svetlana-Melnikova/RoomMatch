"use strict";

const { test: nodeTest } = await import("node:test");
const { default: assert } = await import("node:assert/strict");

// The browser scripts publish their APIs on window and do not use modules.
globalThis.window = {};
await import("../js/data.js");
await import("../js/matching.js");

const checks = [];
const summary = { passed: 0, failed: 0, skipped: 0, failures: [] };
function test(name, check) {
  checks.push(nodeTest(name, async () => {
    try {
      await check();
      summary.passed += 1;
    } catch (error) {
      summary.failed += 1;
      summary.failures.push({ name, message: error.message });
      throw error;
    }
  }));
}

const { RoomMatchData: candidates, RoomMatchScenarios: scenarios,
  RoomMatchMatching: matching } = globalThis.window;
const scenarioIds = ["nightNoise", "dishes", "unexpectedGuests", "sharedFood"];
const habitFields = ["sleepSchedule", "cleanliness", "noise", "guests"];
const resultKeys = [
  "candidateId", "eligible", "score", "habitScore", "scenarioScore",
  "habitsBreakdown", "scenarioBreakdown", "matches", "conflicts",
  "priorityWarnings", "discussionPoints", "agreementsDraft", "blockers"
];

function userProfile() {
  return {
    id: "user-local",
    displayName: "Аня",
    district: "north",
    budgetMin: 20000,
    budgetMax: 30000,
    sleepSchedule: "early",
    cleanliness: "strict",
    noise: "quiet",
    guests: "rare",
    priorities: ["noise", "cleanliness"],
    scenarioAnswers: {
      nightNoise: { boundary: 0, resolution: "rule" },
      dishes: { boundary: 0, resolution: "rule" },
      unexpectedGuests: { boundary: 0, resolution: "rule" },
      sharedFood: { boundary: 0, resolution: "rule" }
    }
  };
}

function copy(value) {
  return JSON.parse(JSON.stringify(value));
}

function candidate(number) {
  const id = `candidate-${String(number).padStart(2, "0")}`;
  const profile = candidates.find(item => item.id === id);
  assert.ok(profile, `Нет контрольного кандидата ${id}`);
  return profile;
}

function assertInvalid(profile, ...keys) {
  const result = matching.validateProfile(profile);
  assert.equal(result.valid, false);
  for (const key of keys) {
    assert.equal(typeof result.errors[key], "string", `Нет ошибки ${key}`);
  }
  return result;
}

function assertExcluded(result, blockers) {
  assert.equal(result.eligible, false);
  assert.equal(result.score, null);
  assert.equal(result.habitScore, null);
  assert.equal(result.scenarioScore, null);
  assert.deepEqual(result.blockers, blockers);
  for (const key of ["habitsBreakdown", "scenarioBreakdown", "matches", "conflicts",
    "priorityWarnings", "discussionPoints", "agreementsDraft"]) {
    assert.deepEqual(result[key], [], `${key} должен быть пустым`);
  }
}

function deepFreeze(value) {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

test("F0: загрузка browser-скриптов в Node и набор данных", () => {
  assert.deepEqual(Object.keys(matching).sort(),
    ["validateProfile", "calculateCompatibility", "evaluateCandidates"].sort());
  assert.equal(candidates.length, 12);
  assert.equal(new Set(candidates.map(item => item.id)).size, 12);
  assert.deepEqual(scenarios.map(item => item.id), scenarioIds);
});

test("F1-00: полная анкета U и все 12 кандидатов валидны", () => {
  for (const profile of [userProfile(), ...candidates]) {
    assert.deepEqual(matching.validateProfile(profile), { valid: true, errors: {} }, profile.id);
  }
});

test("F1-05: null, массив и прочие не-объекты отклоняются", () => {
  for (const value of [null, [], "анкета", 12]) assertInvalid(value, "profile");
});

test("F1: каждое обязательное поле проверяется отдельно", () => {
  for (const field of ["id", "displayName", "district", "budgetMin", "budgetMax",
    ...habitFields, "priorities", "scenarioAnswers"]) {
    const profile = userProfile();
    delete profile[field];
    assertInvalid(profile, field);
  }
});

test("F1-01/02: длина имени после trim и неизменность исходной строки", () => {
  for (const name of ["", "   ", "А", "А".repeat(31)]) {
    assertInvalid({ ...userProfile(), displayName: name }, "displayName");
  }
  for (const name of [" Ли ", "А".repeat(30)]) {
    const profile = { ...userProfile(), displayName: name };
    assert.equal(matching.validateProfile(profile).valid, true);
    assert.equal(profile.displayName, name);
  }
});

test("F1-05: неизвестный район и бытовые значения отклоняются", () => {
  for (const field of ["district", ...habitFields]) {
    assertInvalid({ ...userProfile(), [field]: "unknown" }, field);
  }
});

test("F1-03: границы бюджета и равные min/max допустимы", () => {
  for (const amount of [5000, 100000]) {
    const profile = { ...userProfile(), budgetMin: amount, budgetMax: amount };
    assert.equal(matching.validateProfile(profile).valid, true);
  }
});

test("F1-04: строки, дроби, шаг, пределы, NaN и Infinity запрещены", () => {
  for (const value of ["20000", 20500, 20500.5, 4000, NaN, Infinity, null]) {
    assertInvalid({ ...userProfile(), budgetMin: value }, "budgetMin");
  }
  assertInvalid({ ...userProfile(), budgetMax: 101000 }, "budgetMax");
  assertInvalid({ ...userProfile(), budgetMin: 40000, budgetMax: 30000 },
    "budgetMin", "budgetMax");
});

test("F1-06: ноль, один и два разных приоритета допустимы", () => {
  for (const priorities of [[], ["noise"], ["noise", "cleanliness"]]) {
    assert.equal(matching.validateProfile({ ...userProfile(), priorities }).valid, true);
  }
});

test("F1-06: повтор, третий, неизвестный и разреженный приоритеты отклоняются", () => {
  for (const priorities of [["noise", "noise"], ["noise", "cleanliness", "guests"],
    ["unknown"], new Array(1), [, "noise"]]) {
    assertInvalid({ ...userProfile(), priorities }, "priorities");
  }
});

test("F1-08: каждый сценарий принимает все boundary и resolution", () => {
  for (const id of scenarioIds) {
    for (const boundary of [0, 1, 2]) {
      for (const resolution of ["direct", "rule", "later"]) {
        const profile = userProfile();
        profile.scenarioAnswers[id] = { boundary, resolution };
        assert.equal(matching.validateProfile(profile).valid, true,
          `${id}: ${boundary}/${resolution}`);
      }
    }
  }
});

test("F1-07: для каждой истории выявляются оба вида пропущенных ответов", () => {
  for (const id of scenarioIds) {
    const noScenario = userProfile();
    delete noScenario.scenarioAnswers[id];
    assertInvalid(noScenario, `scenarioAnswers.${id}.boundary`,
      `scenarioAnswers.${id}.resolution`);

    const noBoundary = userProfile();
    delete noBoundary.scenarioAnswers[id].boundary;
    assertInvalid(noBoundary, `scenarioAnswers.${id}.boundary`);

    const noResolution = userProfile();
    delete noResolution.scenarioAnswers[id].resolution;
    assertInvalid(noResolution, `scenarioAnswers.${id}.resolution`);
  }
});

test("F1-09: неверные ответы и лишние ключи сценариев отклоняются", () => {
  for (const boundary of ["0", -1, 0.5, 3, NaN, null]) {
    const profile = userProfile();
    profile.scenarioAnswers.nightNoise.boundary = boundary;
    assertInvalid(profile, "scenarioAnswers.nightNoise.boundary");
  }
  const wrongResolution = userProfile();
  wrongResolution.scenarioAnswers.dishes.resolution = "unknown";
  assertInvalid(wrongResolution, "scenarioAnswers.dishes.resolution");

  const extraScenario = userProfile();
  extraScenario.scenarioAnswers.other = { boundary: 0, resolution: "rule" };
  assertInvalid(extraScenario, "scenarioAnswers");

  const extraAnswerKey = userProfile();
  extraAnswerKey.scenarioAnswers.sharedFood.extra = true;
  assertInvalid(extraAnswerKey, "scenarioAnswers");

  const noAnswers = { ...userProfile(), scenarioAnswers: null };
  assertInvalid(noAnswers, "scenarioAnswers", "scenarioAnswers.nightNoise.boundary");
});

test("F1-10: валидатор возвращает все обнаруженные ошибки за один проход", () => {
  const profile = userProfile();
  profile.displayName = " ";
  profile.budgetMin = "20000";
  profile.priorities = ["noise", "noise"];
  delete profile.scenarioAnswers.dishes.resolution;
  const result = assertInvalid(profile, "displayName", "budgetMin", "priorities",
    "scenarioAnswers.dishes.resolution");
  assert.ok(Object.values(result.errors).every(message => typeof message === "string"));
});

test("F2-A: полное совпадение даёт B/Q/S = 100/100/100", () => {
  const result = matching.calculateCompatibility(userProfile(), candidate(1));
  assert.equal(result.eligible, true);
  assert.deepEqual([result.habitScore, result.scenarioScore, result.score], [100, 100, 100]);
  assert.deepEqual(result.conflicts, []);
  assert.deepEqual(result.priorityWarnings, []);
  assert.equal(result.matches.length, 8);
  assert.ok(result.discussionPoints.length >= 1);
});

test("F2-B: соседние привычки и ответы дают 50/50/50", () => {
  const result = matching.calculateCompatibility(userProfile(), candidate(2));
  assert.deepEqual([result.habitScore, result.scenarioScore, result.score], [50, 50, 50]);
  assert.deepEqual(result.habitsBreakdown.map(row => row.factor), [0.5, 0.5, 0.5, 0.5]);
  assert.deepEqual(result.habitsBreakdown.map(row => row.earned), [15, 12.5, 12.5, 10]);
  assert.ok(result.scenarioBreakdown.every(row => row.score === 50));
  assert.equal(result.conflicts.length, 8);
  assert.ok(result.priorityWarnings.some(message => message.includes("Чистота")));
  assert.ok(result.priorityWarnings.some(message => message.includes("Шум")));
});

test("F2-C: противоположные ответы дают 0/15/5 без исключения", () => {
  const result = matching.calculateCompatibility(userProfile(), candidate(3));
  assert.equal(result.eligible, true);
  assert.deepEqual([result.habitScore, result.scenarioScore, result.score], [0, 15, 5]);
  assert.ok(result.scenarioBreakdown.every(row => row.boundaryFactor === 0 &&
    row.resolutionFactor === 0.5 && row.score === 15));
  assert.equal(result.conflicts.length, 8);
});

test("F2-D/E: район и бюджет исключают без баллов и пояснений", () => {
  assertExcluded(matching.calculateCompatibility(userProfile(), candidate(4)),
    ["Не совпадает район"]);
  assertExcluded(matching.calculateCompatibility(userProfile(), candidate(5)),
    ["Нет общего диапазона бюджета"]);
});

test("F2-07: общая граница бюджетов включается в пересечение", () => {
  const user = { ...userProfile(), budgetMax: 25000 };
  const other = { ...candidate(1), budgetMin: 25000, budgetMax: 30000 };
  assert.equal(matching.calculateCompatibility(user, other).eligible, true);
  assert.equal(matching.calculateCompatibility(userProfile(), candidate(7)).eligible, true);
});

test("F2-08: два нарушенных фильтра дают две причины и пустой результат", () => {
  assertExcluded(matching.calculateCompatibility(userProfile(), candidate(8)),
    ["Не совпадает район", "Нет общего диапазона бюджета"]);
});

test("F2-15: B округляется до вычисления S, earned остаётся дробным", () => {
  const other = copy(candidate(3));
  other.noise = "moderate";
  const result = matching.calculateCompatibility(userProfile(), other);
  assert.equal(result.habitsBreakdown.find(row => row.field === "noise").earned, 12.5);
  assert.deepEqual([result.habitScore, result.scenarioScore, result.score], [13, 15, 14]);
});

test("F2-15: Q округляется после среднего четырёх ситуаций", () => {
  const other = copy(candidate(1));
  other.scenarioAnswers.dishes.resolution = "direct";
  other.scenarioAnswers.unexpectedGuests.resolution = "direct";
  const result = matching.calculateCompatibility(userProfile(), other);
  assert.deepEqual(result.scenarioBreakdown.map(row => row.score), [100, 85, 85, 100]);
  assert.deepEqual([result.habitScore, result.scenarioScore, result.score], [100, 93, 98]);
  assert.equal(result.conflicts.length, 2);
});

test("F2: структура подходящего и исключённого результата точна", () => {
  for (const result of [matching.calculateCompatibility(userProfile(), candidate(1)),
    matching.calculateCompatibility(userProfile(), candidate(4))]) {
    assert.deepEqual(Object.keys(result).sort(), [...resultKeys].sort());
  }
  const result = matching.calculateCompatibility(userProfile(), candidate(1));
  assert.deepEqual(result.habitsBreakdown.map(row => row.field), habitFields);
  assert.deepEqual(result.scenarioBreakdown.map(row => row.id), scenarioIds);
  for (const row of result.habitsBreakdown) {
    assert.deepEqual(Object.keys(row).sort(),
      ["field", "weight", "factor", "earned", "userValue", "candidateValue"].sort());
  }
  for (const row of result.scenarioBreakdown) {
    assert.deepEqual(Object.keys(row).sort(), ["id", "userBoundary", "candidateBoundary",
      "userResolution", "candidateResolution", "boundaryFactor", "resolutionFactor", "score"].sort());
  }
});

test("F3: вопросы и 2–4 предложения есть у каждого подходящего кандидата", () => {
  const { eligible, excluded } = matching.evaluateCandidates(userProfile(), candidates);
  for (const { result } of eligible) {
    assert.ok(result.discussionPoints.length >= 1 && result.discussionPoints.length <= 6);
    assert.equal(new Set(result.discussionPoints).size, result.discussionPoints.length);
    assert.ok(result.discussionPoints.every(item => typeof item === "string" && item.length > 0));
    assert.ok(result.agreementsDraft.length >= 2 && result.agreementsDraft.length <= 4);
    assert.equal(new Set(result.agreementsDraft).size, result.agreementsDraft.length);
    assert.ok(result.agreementsDraft.every(item => typeof item === "string" && item.length > 0));
  }
  for (const { result } of excluded) assertExcluded(result, result.blockers);
});

test("F3: вопрос при разнице границ сохраняет оба ответа без старой конструкции", () => {
  const other = copy(candidate(1));
  other.scenarioAnswers.dishes.boundary = 1;
  const result = matching.calculateCompatibility(userProfile(), other);
  const question = result.discussionPoints[0];
  assert.equal(result.discussionPoints.length, 1);
  assert.ok(question.startsWith("В ситуации «Посуда до утра» твоя граница"));
  assert.ok(question.includes("Посуда до утра"));
  assert.ok(question.includes("Посуду нужно убрать в тот же вечер"));
  assert.ok(question.includes("Можно оставить до следующего утра"));
  assert.ok(!question.includes("учитывая ваши ответы: границы:"));
  assert.equal(result.conflicts[0], "В ситуации «Посуда до утра» различаются границы: " +
    "у тебя «Посуду нужно убрать в тот же вечер», у кандидата «Можно оставить до следующего утра».");
});

test("F3: вопрос при разнице способа обсуждения сохраняет оба ответа", () => {
  const other = copy(candidate(1));
  other.scenarioAnswers.dishes.resolution = "direct";
  const result = matching.calculateCompatibility(userProfile(), other);
  const question = result.discussionPoints[0];
  assert.equal(result.discussionPoints.length, 1);
  assert.ok(question.startsWith("В ситуации «Посуда до утра» твой способ обсуждения"));
  assert.ok(question.includes("Посуда до утра"));
  assert.ok(question.includes("Предложить общее правило"));
  assert.ok(question.includes("Спокойно поговорить сразу"));
  assert.ok(!question.includes("учитывая ваши ответы: способы обсуждения:"));
});

test("F3: вопрос при двух различиях сохраняет четыре конкретных ответа", () => {
  const other = copy(candidate(1));
  other.scenarioAnswers.dishes.boundary = 1;
  other.scenarioAnswers.dishes.resolution = "direct";
  const result = matching.calculateCompatibility(userProfile(), other);
  const question = result.discussionPoints[0];
  assert.ok(question.includes("»; твой способ обсуждения"));
  for (const label of ["Посуду нужно убрать в тот же вечер", "Можно оставить до следующего утра",
    "Предложить общее правило", "Спокойно поговорить сразу"]) {
    assert.ok(question.includes(label), label);
  }
  assert.ok(!question.includes("учитывая ваши ответы: границы:"));
});

test("F3: универсальные предложения дополняют только до двух", () => {
  const fallback = ["Договориться, как обсуждать возникающие бытовые разногласия",
    "Обсудить, как сообщать друг другу об изменении совместных планов"];
  const exact = matching.calculateCompatibility(userProfile(), candidate(1));
  assert.deepEqual(exact.agreementsDraft, fallback);

  const oneDifference = copy(candidate(1));
  oneDifference.scenarioAnswers.dishes.boundary = 1;
  assert.deepEqual(matching.calculateCompatibility(userProfile(), oneDifference).agreementsDraft,
    ["Обсудить, когда убирать посуду после еды.", fallback[0]]);

  const twoDifferences = copy(oneDifference);
  twoDifferences.scenarioAnswers.sharedFood.boundary = 1;
  assert.deepEqual(matching.calculateCompatibility(userProfile(), twoDifferences).agreementsDraft,
    ["Обсудить, когда убирать посуду после еды.",
      "Обсудить, какие продукты можно считать общими и как спрашивать разрешение."]);

  const manyDifferences = matching.calculateCompatibility(userProfile(), candidate(2));
  assert.equal(manyDifferences.agreementsDraft.length, 4);
  assert.ok(manyDifferences.agreementsDraft.every(proposal => !fallback.includes(proposal)));
});

test("F2-09/10: приоритет кандидата даёт предупреждение и поднимает вопрос", () => {
  for (const number of [9, 10]) {
    const result = matching.calculateCompatibility(userProfile(), candidate(number));
    assert.ok(result.priorityWarnings.some(item => item.includes("для кандидата")));
  }
  const user = { ...userProfile(), priorities: [] };
  const other = copy(candidate(1));
  other.sleepSchedule = "flexible";
  other.noise = "moderate";
  other.priorities = [];
  const regular = matching.calculateCompatibility(user, other);
  other.priorities = ["noise"];
  const prioritized = matching.calculateCompatibility(user, other);
  assert.deepEqual([regular.habitScore, regular.scenarioScore, regular.score],
    [prioritized.habitScore, prioritized.scenarioScore, prioritized.score]);
  assert.equal(prioritized.discussionPoints[0], regular.discussionPoints[1]);
  assert.equal(prioritized.discussionPoints[1], regular.discussionPoints[0]);
  assert.equal(prioritized.priorityWarnings.length, 1);
});

test("F2-09: предупреждение различает приоритет пользователя и обоих людей", () => {
  const user = { ...userProfile(), priorities: ["sleepSchedule"] };
  const other = copy(candidate(1));
  other.sleepSchedule = "flexible";
  other.priorities = [];
  const onlyUser = matching.calculateCompatibility(user, other);
  assert.ok(onlyUser.priorityWarnings.some(item => item.includes("для тебя")));
  other.priorities = ["sleepSchedule"];
  const both = matching.calculateCompatibility(user, other);
  assert.ok(both.priorityWarnings.some(item => item.includes("для вас обоих")));
  assert.deepEqual([onlyUser.habitScore, onlyUser.scenarioScore, onlyUser.score],
    [both.habitScore, both.scenarioScore, both.score]);
});

test("F2-F/11: подходящие сортируются по S, затем id; исключённые сохраняют порядок", () => {
  const input = [candidate(6), candidate(4), candidate(3), candidate(2), candidate(5), candidate(1)];
  const result = matching.evaluateCandidates(userProfile(), input);
  assert.deepEqual(result.eligible.map(entry => entry.profile.id),
    ["candidate-01", "candidate-02", "candidate-06", "candidate-03"]);
  assert.deepEqual(result.eligible.map(entry => entry.result.score), [100, 50, 50, 5]);
  assert.deepEqual(result.excluded.map(entry => entry.profile.id),
    ["candidate-04", "candidate-05"]);
  assert.deepEqual(input.map(profile => profile.id),
    ["candidate-06", "candidate-04", "candidate-03", "candidate-02", "candidate-05", "candidate-01"]);

  const full = matching.evaluateCandidates(userProfile(), candidates);
  for (const entry of [...full.eligible, ...full.excluded]) {
    assert.equal(entry.profile.id, entry.result.candidateId);
  }
  for (let index = 1; index < full.eligible.length; index += 1) {
    const previous = full.eligible[index - 1];
    const current = full.eligible[index];
    assert.ok(previous.result.score > current.result.score ||
      (previous.result.score === current.result.score && previous.profile.id < current.profile.id));
  }
  assert.deepEqual(full.excluded.map(entry => entry.profile.id),
    ["candidate-04", "candidate-05", "candidate-08", "candidate-11", "candidate-12"]);
});

test("F2-12/13: пустой массив и неверные входы не маскируются результатом", () => {
  assert.deepEqual(matching.evaluateCandidates(userProfile(), []), { eligible: [], excluded: [] });
  const allExcluded = matching.evaluateCandidates(userProfile(), [candidate(4), candidate(5)]);
  assert.deepEqual(allExcluded.eligible, []);
  assert.equal(allExcluded.excluded.length, 2);
  assert.throws(() => matching.calculateCompatibility(null, candidate(1)), TypeError);
  assert.throws(() => matching.calculateCompatibility(userProfile(),
    { ...candidate(1), budgetMin: "20000" }), TypeError);
  assert.throws(() => matching.evaluateCandidates({ ...userProfile(), id: "other" }, candidates),
    TypeError);
  assert.throws(() => matching.evaluateCandidates(userProfile(), null), TypeError);
  assert.throws(() => matching.evaluateCandidates(userProfile(), [candidate(1), candidate(1)]),
    TypeError);
  assert.throws(() => matching.evaluateCandidates(userProfile(),
    [copy(candidate(1)), { ...copy(candidate(2)), id: "candidate-01" }]), TypeError);
  assert.throws(() => matching.evaluateCandidates(userProfile(), [userProfile()]), TypeError);
});

test("F2-14: расчёты детерминированы и не меняют замороженные входы", () => {
  const user = deepFreeze(userProfile());
  const input = deepFreeze(copy([candidate(6), candidate(2), candidate(1), candidate(4)]));
  const beforeUser = JSON.stringify(user);
  const beforeInput = JSON.stringify(input);
  const one = matching.evaluateCandidates(user, input);
  const two = matching.evaluateCandidates(user, input);
  assert.deepEqual(one, two);
  assert.equal(JSON.stringify(user), beforeUser);
  assert.equal(JSON.stringify(input), beforeInput);
  matching.calculateCompatibility(user, input[0]);
  matching.validateProfile(user);
  assert.equal(JSON.stringify(user), beforeUser);
  assert.equal(JSON.stringify(input), beforeInput);
});

// The Node REPL used in this workspace does not expose the CLI test reporter.
// Keep a count of completed node:test callbacks for an honest local summary.
await Promise.allSettled(checks);
if (summary.passed + summary.failed !== checks.length) {
  throw new Error("Не все проверки node:test завершились");
}
globalThis.RoomMatchTestSummary = { ...summary, total: checks.length };
