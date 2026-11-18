import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const fixture = JSON.parse(readFileSync(new URL("./fixtures/roommatch-integration.json", import.meta.url), "utf8"));

function setup() {
  const context = vm.createContext({ window: {} });
  for (const path of ["../js/data.js", "../js/matching.js", "../js/report.js"]) {
    vm.runInContext(readFileSync(new URL(path, import.meta.url), "utf8"), context, { filename: path });
  }
  return context;
}

function invoke(context, operation, data = fixture) {
  context.inputJson = JSON.stringify(data);
  return vm.runInContext(`(() => {
    const input = JSON.parse(inputJson);
    return ${operation};
  })()`, context);
}

function plain(value) {
  return JSON.parse(JSON.stringify(value));
}

function codeIs(code, path) {
  return error => {
    assert.equal(error.name, "TypeError");
    assert.equal(error.code, code);
    if (path !== undefined) assert.ok(Object.hasOwn(error.details, path));
    return true;
  };
}

test("публичный API содержит только buildSummary и buildDetails", () => {
  const context = setup();
  assert.deepEqual(Object.keys(context.window.RoomMatchReport).sort(),
    ["buildDetails", "buildSummary"]);
});

test("интеграционная пара: краткий отчёт точно совпадает с утверждённым JSON", () => {
  const context = setup();
  const actual = invoke(context, "window.RoomMatchReport.buildSummary(input.user, input.eligibleCandidate, window.RoomMatchMatching.calculateCompatibility(input.user, input.eligibleCandidate))");
  assert.deepEqual(plain(actual), fixture.summary);
  assert.deepEqual(Object.keys(plain(actual)).sort(), Object.keys(fixture.summary).sort());
});

test("интеграционная пара: подробный отчёт точно совпадает с утверждённым JSON", () => {
  const context = setup();
  const actual = invoke(context, "window.RoomMatchReport.buildDetails(input.user, input.eligibleCandidate, window.RoomMatchMatching.calculateCompatibility(input.user, input.eligibleCandidate))");
  const normalized = plain(actual);
  // JSON rounds repeating decimals; report preserves matching.js's unrounded factors.
  normalized.habitsBreakdown.forEach((item, index) => {
    assert.ok(Math.abs(item.factor - fixture.details.habitsBreakdown[index].factor) < 1e-12);
    item.factor = fixture.details.habitsBreakdown[index].factor;
  });
  assert.deepEqual(normalized, fixture.details);
  assert.equal(actual.categoryScores.length, 3);
  assert.equal(actual.habitsBreakdown.length, 10);
  assert.equal(actual.scenarioBreakdown.length, 7);
  assert.deepEqual(plain(actual.questions), fixture.summary.questions);
});

test("баллы и категории переходят из результата matching без пересчёта", () => {
  const context = setup();
  const actual = invoke(context, `(() => {
    const result = window.RoomMatchMatching.calculateCompatibility(input.user, input.eligibleCandidate);
    result.score = 81;
    result.habitScore = 77;
    result.scenarioScore = 89;
    result.categoryScores[0].score = 61;
    return [window.RoomMatchReport.buildSummary(input.user, input.eligibleCandidate, result),
      window.RoomMatchReport.buildDetails(input.user, input.eligibleCandidate, result)];
  })()`);
  assert.equal(actual[0].score, 81);
  assert.equal(actual[0].categoryScores[0].score, 61);
  assert.equal(actual[1].habitScore, 77);
  assert.equal(actual[1].scenarioScore, 89);
});

test("исключённая пара возвращает только короткую форму без фиктивных совпадений", () => {
  const context = setup();
  const actual = invoke(context, `[window.RoomMatchReport.buildSummary(input.user, input.excludedCandidate,
    window.RoomMatchMatching.calculateCompatibility(input.user, input.excludedCandidate)),
    window.RoomMatchReport.buildDetails(input.user, input.excludedCandidate,
    window.RoomMatchMatching.calculateCompatibility(input.user, input.excludedCandidate))]`);
  assert.deepEqual(plain(actual[0]), fixture.excludedSummary);
  assert.deepEqual(plain(actual[1]), fixture.excludedDetails);
});

test("краткий отчёт задаёт 2–4 уникальных вопроса и не повторяет бытовые сюжеты", () => {
  const context = setup();
  const actual = invoke(context, `(() => {
    const candidate = JSON.parse(JSON.stringify(input.user));
    candidate.id = "candidate-01";
    candidate.guests = 3;
    candidate.scenarioAnswers.tuesdayGuests = 2;
    const result = window.RoomMatchMatching.calculateCompatibility(input.user, candidate);
    return window.RoomMatchReport.buildSummary(input.user, candidate, result);
  })()`);
  assert.ok(actual.questions.length >= 2 && actual.questions.length <= 4);
  assert.equal(new Set(actual.questions).size, actual.questions.length);
  assert.equal(actual.questions.filter(text => /гост/i.test(text)).length, 1);
  assert.equal(actual.differences.filter(text => /гост/i.test(text)).length, 1);
});

test("отдельное расхождение в истории не дублируется нейтральным вопросом или советом", () => {
  const context = setup();
  const actual = invoke(context, `(() => {
    const candidate = JSON.parse(JSON.stringify(input.user));
    candidate.id = "candidate-01";
    candidate.scenarioAnswers.mondayCleaning = 3;
    const result = window.RoomMatchMatching.calculateCompatibility(input.user, candidate);
    return window.RoomMatchReport.buildDetails(input.user, candidate, result);
  })()`);
  assert.equal(actual.questions.filter(text => /уборк/i.test(text)).length, 1);
  assert.equal(actual.recommendations.filter(text => /уборк/i.test(text)).length, 1);
  assert.equal(actual.agreementsDraft.filter(text => /уборк/i.test(text)).length, 1);
});

test("приоритеты идут первыми, совпадения и различия описывают реальные ответы", () => {
  const context = setup();
  const actual = invoke(context, `(() => {
    const user = JSON.parse(JSON.stringify(input.user));
    user.priorities = ["guests", "budget", "quiet"];
    const result = window.RoomMatchMatching.calculateCompatibility(user, input.eligibleCandidate);
    return window.RoomMatchReport.buildDetails(user, input.eligibleCandidate, result);
  })()`);
  assert.match(actual.differences[0], /гост/);
  assert.match(actual.differences[1], /25 000–40 000 ₽/);
  assert.match(actual.differences[1], /30 000–45 000 ₽/);
  assert.match(actual.differences[2], /23:00/);
  assert.match(actual.differences[2], /00:00/);
  assert.deepEqual(plain(actual.priorityWarnings.map(item => item.field)), ["guests", "budget", "quiet"]);
  assert.ok(actual.matches.length >= 2 && actual.matches.length <= 3);
  assert.ok(actual.differences.length <= 3);
  assert.ok(actual.agreementsDraft.length >= 2 && actual.agreementsDraft.length <= 4);
  assert.ok(actual.agreementsDraft.every(text => text.startsWith("Предложение к обсуждению:")));
});

test("различия допусков не становятся утверждениями о курении или питомцах", () => {
  const context = setup();
  const actual = invoke(context, `(() => {
    const user = JSON.parse(JSON.stringify(input.user));
    const candidate = JSON.parse(JSON.stringify(input.eligibleCandidate));
    Object.assign(user, input.preferenceDifferenceCase.userOverrides);
    Object.assign(candidate, input.preferenceDifferenceCase.candidateOverrides);
    const result = window.RoomMatchMatching.calculateCompatibility(user, candidate);
    return window.RoomMatchReport.buildDetails(user, candidate, result);
  })()`);
  assert.deepEqual(plain(actual.preferenceDifferences), fixture.preferenceDifferenceCase.expectedPreferenceDifferences);
  assert.deepEqual(plain(actual.priorityWarnings), fixture.preferenceDifferenceCase.expectedPriorityWarnings);
  assert.ok(actual.differences.some(text => /отношения к курению соседа/.test(text)));
  assert.ok(actual.differences.some(text => /отношения к питомцам соседа/.test(text)));
  const visible = [...actual.matches, ...actual.differences, ...actual.questions,
    ...actual.recommendations, ...actual.agreementsDraft].join(" ");
  assert.doesNotMatch(visible, /кандидат курит|кандидат держит|есть питомец|есть животное/i);
});

test("полностью одинаковые ответы дают нейтральные вопросы без выдуманных разногласий", () => {
  const context = setup();
  const actual = invoke(context, `(() => {
    const candidate = JSON.parse(JSON.stringify(input.user));
    candidate.id = "candidate-01";
    const result = window.RoomMatchMatching.calculateCompatibility(input.user, candidate);
    return window.RoomMatchReport.buildDetails(input.user, candidate, result);
  })()`);
  assert.equal(actual.score, 100);
  assert.deepEqual(plain(actual.differences), []);
  assert.deepEqual(plain(actual.questions), ["Как распределим уборку?", "Как будем заранее обсуждать гостей?"]);
});

test("совет по бюджету уточняет аренду на человека в месяц без коммунальных платежей", () => {
  const context = setup();
  const actual = invoke(context, `(() => {
    const candidate = JSON.parse(JSON.stringify(input.user));
    candidate.id = "candidate-01";
    candidate.budgetMin = 30000;
    candidate.budgetMax = 45000;
    const result = window.RoomMatchMatching.calculateCompatibility(input.user, candidate);
    return window.RoomMatchReport.buildDetails(input.user, candidate, result);
  })()`);
  assert.match(actual.recommendations[0], /аренды на одного человека в месяц.*без коммунальных платежей/);
  assert.match(actual.agreementsDraft[0], /аренды на одного человека в месяц.*без коммунальных платежей/);
  assert.doesNotMatch(actual.recommendations[0], /стоимост[ьи] всей квартиры/);
});

test("входные анкеты проверяются до результата в заданном порядке", () => {
  const context = setup();
  assert.throws(() => invoke(context, `window.RoomMatchReport.buildSummary(null, null, null)`),
    codeIs("INVALID_USER_PROFILE", "$"));
  assert.throws(() => invoke(context, `window.RoomMatchReport.buildSummary(input.user, null, null)`),
    codeIs("INVALID_CANDIDATE_PROFILE", "$"));
  assert.throws(() => invoke(context, `window.RoomMatchReport.buildSummary(input.user, input.eligibleCandidate, null)`),
    error => { codeIs("INVALID_MATCH_RESULT", "$")(error); assert.deepEqual(plain(error.details),
      fixture.inputErrorExamples.invalidMatchResultError.details); return true; });
});

test("несовпадение ID результата имеет отдельный код и точные детали", () => {
  const context = setup();
  assert.throws(() => invoke(context, `(() => {
    const result = window.RoomMatchMatching.calculateCompatibility(input.user, input.eligibleCandidate);
    result.candidateId = "candidate-02";
    return window.RoomMatchReport.buildSummary(input.user, input.eligibleCandidate, result);
  })()`), error => {
    assert.equal(error.code, "MISMATCHED_RESULT");
    assert.deepEqual(plain(error.details), fixture.inputErrorExamples.mismatchedResultError.details);
    return true;
  });
});

test("структурно повреждённый result отвергается с безопасным путём ошибки", () => {
  const context = setup();
  const corruptions = [
    ["delete result.categoryScores", "categoryScores"],
    ["result.scenarioBreakdown[0].userChoice = 5", "scenarioBreakdown.0"],
    ["result.preferenceDifferences = [{field:'petTolerance',userValue:1,candidateValue:2}, {field:'petTolerance',userValue:1,candidateValue:3}]", "preferenceDifferences"],
    ["result.priorityWarnings.push({...result.priorityWarnings[0]})", "priorityWarnings"],
    ["result.commonDistrictSelection.districtIds = []", "commonDistrictSelection"]
  ];
  for (const [mutation, path] of corruptions) {
    assert.throws(() => invoke(context, `(() => {
      const result = window.RoomMatchMatching.calculateCompatibility(input.user, input.eligibleCandidate);
      ${mutation};
      return window.RoomMatchReport.buildDetails(input.user, input.eligibleCandidate, result);
    })()`), codeIs("INVALID_MATCH_RESULT", path), mutation);
  }
});

test("одинаковые входы дают одинаковый отчёт; замороженные входы не изменяются", () => {
  const context = setup();
  const actual = invoke(context, `(() => {
    const user = input.user;
    const candidate = input.eligibleCandidate;
    const result = window.RoomMatchMatching.calculateCompatibility(user, candidate);
    const before = JSON.stringify([user, candidate, result]);
    const freeze = value => {
      if (value && typeof value === 'object' && !Object.isFrozen(value)) {
        Object.values(value).forEach(freeze);
        Object.freeze(value);
      }
    };
    [user, candidate, result].forEach(freeze);
    const first = [window.RoomMatchReport.buildSummary(user, candidate, result),
      window.RoomMatchReport.buildDetails(user, candidate, result)];
    const second = [window.RoomMatchReport.buildSummary(user, candidate, result),
      window.RoomMatchReport.buildDetails(user, candidate, result)];
    return {first, second, unchanged: before === JSON.stringify([user, candidate, result])};
  })()`);
  assert.deepEqual(plain(actual.first), plain(actual.second));
  assert.equal(actual.unchanged, true);
});

test("пользовательский текст и контактные поля не попадают в отчёт", () => {
  const context = setup();
  const actual = invoke(context, `(() => {
    const user = JSON.parse(JSON.stringify(input.user));
    user.aboutMe = '<img src=x onerror=alert(1)>';
    const result = window.RoomMatchMatching.calculateCompatibility(user, input.eligibleCandidate);
    return window.RoomMatchReport.buildDetails(user, input.eligibleCandidate, result);
  })()`);
  assert.doesNotMatch(JSON.stringify(actual), /onerror|aboutMe|telegram|contactDraft/);
  assert.throws(() => invoke(context, `(() => {
    const candidate = JSON.parse(JSON.stringify(input.eligibleCandidate));
    candidate.contacts = ['demo'];
    return window.RoomMatchReport.buildDetails(input.user, candidate, input.eligibleResult);
  })()`), codeIs("INVALID_CANDIDATE_PROFILE", "contacts"));
});
