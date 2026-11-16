"use strict";

const { test: nodeTest } = await import("node:test");
const { default: assert } = await import("node:assert/strict");

globalThis.window = {};
await import("../js/data.js");

const { RoomMatchData: candidates, RoomMatchScenarios: scenarios } = globalThis.window;
const scenarioIds = ["nightNoise", "dishes", "unexpectedGuests", "sharedFood"];
const profileKeys = ["id", "displayName", "district", "budgetMin", "budgetMax",
  "sleepSchedule", "cleanliness", "noise", "guests", "priorities", "scenarioAnswers"];
const habitValues = {
  sleepSchedule: ["early", "flexible", "late"],
  cleanliness: ["relaxed", "regular", "strict"],
  noise: ["quiet", "moderate", "lively"],
  guests: ["rare", "sometimes", "often"]
};
const expectedScenarios = [
  {
    id: "nightNoise",
    story: "В 23:30 сосед громко разговаривает по видеосвязи, а тебе завтра рано вставать",
    boundaryLabels: ["После 23:00 нужна тишина",
      "Редкий звонок допустим, если негромко/в наушниках",
      "Поздние звонки обычно допустимы, если предупреждают"]
  },
  {
    id: "dishes",
    story: "После ужина сосед оставил посуду в раковине до утра",
    boundaryLabels: ["Посуду нужно убрать в тот же вечер",
      "Можно оставить до следующего утра",
      "Допустим гибкий график, если кухней можно пользоваться"]
  },
  {
    id: "unexpectedGuests",
    story: "Сосед неожиданно приводит друзей, когда тебе нужен спокойный вечер",
    boundaryLabels: ["Согласовывать визит заранее",
      "Достаточно предварительно предупредить",
      "Короткие спонтанные визиты обычно допустимы"]
  },
  {
    id: "sharedFood",
    story: "Сосед взял твою еду из холодильника, не спросив заранее",
    boundaryLabels: ["Мои продукты нельзя брать без разрешения",
      "Можно иногда взять, спросив и договорившись о замене",
      "Готова договориться о некоторых общих продуктах"]
  }
];
const resolutionOptions = [
  { value: "direct", label: "Спокойно поговорить сразу" },
  { value: "rule", label: "Предложить общее правило" },
  { value: "later", label: "Обсудить позже в удобное время" }
];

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

function byNumber(number) {
  const id = `candidate-${String(number).padStart(2, "0")}`;
  const profile = candidates.find(item => item.id === id);
  assert.ok(profile, `Нет кандидата ${id}`);
  return profile;
}

function except(profile, keys) {
  return Object.fromEntries(Object.entries(profile).filter(([key]) => !keys.includes(key)));
}

test("D1: data.js публикует два массива и четыре ситуации в контрактном порядке", () => {
  assert.deepEqual(Object.keys(globalThis.window).sort(), ["RoomMatchData", "RoomMatchScenarios"]);
  assert.ok(Array.isArray(candidates));
  assert.ok(Array.isArray(scenarios));
  assert.equal(candidates.length, 12);
  assert.deepEqual(scenarios.map(item => item.id), scenarioIds);
});

test("D2: каждая ситуация содержит ровно пять полей и историю из контракта", () => {
  for (const [index, scenario] of scenarios.entries()) {
    assert.deepEqual(Object.keys(scenario).sort(),
      ["id", "title", "story", "boundaryOptions", "resolutionOptions"].sort());
    assert.equal(scenario.id, expectedScenarios[index].id);
    assert.equal(scenario.story, expectedScenarios[index].story);
    assert.equal(typeof scenario.title, "string");
    assert.ok(scenario.title.trim().length > 0);
  }
});

test("D3: boundary у каждой ситуации имеет 0/1/2 и точные подписи", () => {
  for (const [index, scenario] of scenarios.entries()) {
    assert.deepEqual(scenario.boundaryOptions.map(option => option.value), [0, 1, 2]);
    assert.deepEqual(scenario.boundaryOptions.map(option => option.label),
      expectedScenarios[index].boundaryLabels);
    for (const option of scenario.boundaryOptions) {
      assert.deepEqual(Object.keys(option).sort(), ["label", "value"]);
      assert.equal(typeof option.value, "number");
      assert.equal(typeof option.label, "string");
    }
  }
});

test("D4: resolution у каждой ситуации имеет три точные пары value/label", () => {
  for (const scenario of scenarios) {
    assert.deepEqual(scenario.resolutionOptions, resolutionOptions);
    for (const option of scenario.resolutionOptions) {
      assert.deepEqual(Object.keys(option).sort(), ["label", "value"]);
    }
  }
});

test("D5: все 12 кандидатов имеют ровно поля и типы полного профиля", () => {
  for (const profile of candidates) {
    assert.deepEqual(Object.keys(profile).sort(), [...profileKeys].sort(), profile.id);
    assert.equal(typeof profile.id, "string");
    assert.ok(profile.id.trim().length > 0 && profile.id !== "user-local");
    assert.equal(typeof profile.displayName, "string");
    assert.ok(profile.displayName.trim().length >= 2 && profile.displayName.trim().length <= 30);
    assert.ok(["north", "center", "south", "east", "west"].includes(profile.district));
    for (const key of ["budgetMin", "budgetMax"]) {
      assert.equal(typeof profile[key], "number");
      assert.ok(Number.isInteger(profile[key]) && profile[key] >= 5000 &&
        profile[key] <= 100000 && profile[key] % 1000 === 0, `${profile.id}.${key}`);
    }
    assert.ok(profile.budgetMin <= profile.budgetMax, profile.id);
    for (const [field, allowed] of Object.entries(habitValues)) {
      assert.equal(typeof profile[field], "string");
      assert.ok(allowed.includes(profile[field]), `${profile.id}.${field}`);
    }
    assert.ok(Array.isArray(profile.priorities) && profile.priorities.length <= 2);
    assert.equal(new Set(profile.priorities).size, profile.priorities.length);
    assert.ok(Array.from(profile.priorities).every(field =>
      typeof field === "string" && Object.hasOwn(habitValues, field)));
  }
});

test("D6: все кандидаты ответили на четыре ситуации без лишних ключей", () => {
  for (const profile of candidates) {
    assert.equal(typeof profile.scenarioAnswers, "object");
    assert.ok(profile.scenarioAnswers !== null && !Array.isArray(profile.scenarioAnswers));
    assert.deepEqual(Object.keys(profile.scenarioAnswers), scenarioIds, profile.id);
    for (const id of scenarioIds) {
      const answer = profile.scenarioAnswers[id];
      assert.deepEqual(Object.keys(answer).sort(), ["boundary", "resolution"]);
      assert.equal(typeof answer.boundary, "number");
      assert.ok([0, 1, 2].includes(answer.boundary), `${profile.id}.${id}.boundary`);
      assert.equal(typeof answer.resolution, "string");
      assert.ok(["direct", "rule", "later"].includes(answer.resolution),
        `${profile.id}.${id}.resolution`);
    }
  }
});

test("D7: id и псевдонимы уникальны; представлены разные районы и ответы", () => {
  assert.equal(new Set(candidates.map(profile => profile.id)).size, 12);
  assert.equal(new Set(candidates.map(profile => profile.displayName)).size, 12);
  assert.deepEqual(new Set(candidates.map(profile => profile.district)),
    new Set(["north", "center", "south", "east", "west"]));
  assert.ok(new Set(candidates.map(profile => `${profile.budgetMin}:${profile.budgetMax}`)).size >= 6);
  assert.deepEqual(new Set(candidates.map(profile => profile.priorities.length)), new Set([0, 1, 2]));
  const answers = candidates.flatMap(profile => Object.values(profile.scenarioAnswers));
  assert.deepEqual(new Set(answers.map(answer => answer.boundary)), new Set([0, 1, 2]));
  assert.deepEqual(new Set(answers.map(answer => answer.resolution)),
    new Set(["direct", "rule", "later"]));
});

test("D8: кандидаты A–F содержат согласованные контрольные значения", () => {
  const [a, b, c, d, e, f] = [1, 2, 3, 4, 5, 6].map(byNumber);
  assert.deepEqual(except(a, ["id", "displayName"]), {
    district: "north", budgetMin: 20000, budgetMax: 30000,
    sleepSchedule: "early", cleanliness: "strict", noise: "quiet", guests: "rare",
    priorities: ["noise", "cleanliness"],
    scenarioAnswers: Object.fromEntries(scenarioIds.map(id =>
      [id, { boundary: 0, resolution: "rule" }]))
  });
  assert.deepEqual([b.sleepSchedule, b.cleanliness, b.noise, b.guests],
    ["flexible", "regular", "moderate", "sometimes"]);
  assert.ok(Object.values(b.scenarioAnswers).every(answer =>
    answer.boundary === 1 && answer.resolution === "direct"));
  assert.deepEqual([c.sleepSchedule, c.cleanliness, c.noise, c.guests],
    ["late", "relaxed", "lively", "often"]);
  assert.ok(Object.values(c.scenarioAnswers).every(answer =>
    answer.boundary === 2 && answer.resolution === "later"));
  assert.deepEqual(except(d, ["id", "displayName", "district"]),
    except(a, ["id", "displayName", "district"]));
  assert.equal(d.district, "east");
  assert.deepEqual(except(e, ["id", "displayName", "budgetMin", "budgetMax"]),
    except(a, ["id", "displayName", "budgetMin", "budgetMax"]));
  assert.deepEqual([e.budgetMin, e.budgetMax], [35000, 45000]);
  assert.deepEqual(except(f, ["id", "displayName"]), except(b, ["id", "displayName"]));
});

test("D9: дополнительные профили покрывают касание и два фильтра", () => {
  assert.deepEqual([byNumber(7).district, byNumber(7).budgetMin], ["north", 30000]);
  assert.equal(byNumber(8).district, "south");
  assert.ok(byNumber(8).budgetMin > 30000);
  assert.deepEqual(byNumber(9).priorities, ["sleepSchedule"]);
  assert.deepEqual(byNumber(10).priorities, ["sleepSchedule"]);
});

await Promise.allSettled(checks);
if (summary.passed + summary.failed !== checks.length) {
  throw new Error("Не все проверки node:test завершились");
}
globalThis.RoomMatchDataTestSummary = { ...summary, total: checks.length };
