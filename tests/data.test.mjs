"use strict";

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { createHash } from "node:crypto";

// data.js is a classic browser script; its published globals are the data API.
globalThis.window = {};
await import("../js/data.js");

const { RoomMatchGeo: geo, RoomMatchQuestions: questions,
  RoomMatchScenarios: scenarios, RoomMatchData: candidates } = globalThis.window;
const approved = readFileSync(new URL("../docs/roommatch-approved-questionnaire-week.md", import.meta.url), "utf8");
const geographyNotes = readFileSync(new URL("../docs/questionnaire-geography-notes.md", import.meta.url), "utf8");
const scenarioIds = ["mondayMissedCleaning", "tuesdayPersonalItems",
  "wednesdayUnapprovedExpense", "thursdaySharedRoom", "fridayRepeatQuiet",
  "saturdayIllness", "sundayFutureRules"];
const housingFormats = ["seeking_room", "offering_room", "joint_rent"];
const moveInTimings = ["asap", "within_month", "within_three_months", "later", "flexible"];
const originalCandidateCount = 2050;
const totalCandidateCount = 4050;
const candidateTargets = new Map([
  ["moscow", 3000], ["saint_petersburg", 450], ["kazan", 75],
  ["yekaterinburg", 75], ["novosibirsk", 75], ["nizhny_novgorod", 75],
  ["samara", 75], ["krasnodar", 75], ["rostov_on_don", 75], ["ufa", 75]
]);
const cityFacts = [
  ["moscow", "Москва", 132],
  ["saint_petersburg", "Санкт-Петербург", 18],
  ["kazan", "Казань", 7],
  ["yekaterinburg", "Екатеринбург", 8],
  ["novosibirsk", "Новосибирск", 10],
  ["nizhny_novgorod", "Нижний Новгород", 8],
  ["samara", "Самара", 9],
  ["krasnodar", "Краснодар", 4],
  ["rostov_on_don", "Ростов-на-Дону", 8],
  ["ufa", "Уфа", 7]
];
const officialHosts = {
  moscow: "www.mos.ru", saint_petersburg: "www.gov.spb.ru", kazan: "kzn.ru",
  yekaterinburg: "egd.ru", novosibirsk: "www.novo-sibirsk.ru",
  nizhny_novgorod: "www.gordumannov.ru", samara: "sgpress.ru",
  krasnodar: "do.krd.ru", rostov_on_don: "rostov-gorod.ru", ufa: "gorodufa.ru"
};
const questionSections = {
  bedtime: "3.1 Сон", wakeTime: "3.2 Пробуждение", quietAfter: "3.3 Время тишины",
  cleaning: "4.1 Уборка", dishes: "4.2 Посуда", guests: "4.3 Гости",
  overnightGuests: "4.3 Гости", homeWorkDays: "4.4 Работа или учёба из дома",
  smokingTolerance: "5.1 Курение", petTolerance: "5.2 Питомцы",
  foodModel: "5.3 Продукты", personalItemsRule: "5.4 Личные вещи"
};
const priorityIds = new Set(["budget", "district", "quiet", "cleaning", "guests",
  "smoking", "pets", "personalItems"]);
const requiredProfileKeys = ["schemaVersion", "id", "displayName", "age", "sex",
  "preferredAgeMin", "preferredAgeMax", "preferredSex", "cityId", "districtSelection",
  "budgetMin", "budgetMax", "bedtime", "bedtimeExact", "wakeTime", "quietAfter",
  "housingFormat", "moveInTiming",
  "cleaning", "dishes", "guests", "overnightGuests", "homeWorkDays",
  "smokingTolerance", "petTolerance", "foodModel", "personalItemsRule",
  "priorities", "scenarioAnswers"];
const cityById = new Map(geo.map(city => [city.id, city]));

function section(source, heading) {
  const lines = source.split(/\r?\n/);
  const start = lines.findIndex(line => line === `### ${heading}`);
  assert.notEqual(start, -1, `Missing approved section: ${heading}`);
  let end = lines.findIndex((line, index) => index > start && /^#{2,3} /.test(line));
  if (end === -1) end = lines.length;
  return lines.slice(start + 1, end).join("\n");
}

function numberedOptions(body) {
  return [...body.matchAll(/^([1-6])\. (.+)$/gm)].map(([, number, label]) => ({
    value: Number(number), label: label.replace(/^«|»$/g, "")
  }));
}

function namesFromNotes(cityId) {
  if (cityId === "moscow") {
    const rows = [...geographyNotes.matchAll(/^\| [А-ЯЁа-яё]+ \(\d+\) \| (.+?) \|$/gm)];
    assert.equal(rows.length, 12, "Moscow's twelve district groups in the approved notes");
    return rows.flatMap(([, names]) => names.replace(/\.\s*$/, "").split("; "));
  }
  const row = geographyNotes.split("\n").find(line => line.includes(` · ${cityId} (`));
  assert.ok(row, `No official district list in notes for ${cityId}`);
  const list = row.match(/^\| .+? · [a-z_]+ \(\d+\) \| (.+?) — /);
  assert.ok(list, `Cannot parse official district list for ${cityId}`);
  return list[1].split("; ");
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype;
}

function exactTimeMatches(bedtime, value) {
  if (value === null) return true;
  if (typeof value !== "string" || !/^\d{2}:(00|30)$/.test(value)) return false;
  const hour = Number(value.slice(0, 2));
  if (hour > 23) return false;
  const minuteOfDay = hour * 60 + Number(value.slice(3));
  if (bedtime === 1) return minuteOfDay >= 360 && minuteOfDay <= 1350;
  if (bedtime === 2) return minuteOfDay >= 1380 || minuteOfDay <= 60;
  if (bedtime === 3) return minuteOfDay >= 90 && minuteOfDay <= 330;
  return false;
}

// Independent contract checks for static data. matching.js has its own validator in a later stage.
function profileIssues(profile) {
  if (!isPlainObject(profile)) return ["$"];
  const issues = [];
  const allowed = new Set([...requiredProfileKeys, "aboutMe"]);
  for (const key of requiredProfileKeys) if (!Object.hasOwn(profile, key)) issues.push(key);
  for (const key of Object.keys(profile)) if (!allowed.has(key)) issues.push(key);
  if (profile.schemaVersion !== 5) issues.push("schemaVersion");
  if (typeof profile.id !== "string" ||
      !/^candidate-(?:0[1-9]|[1-9]\d*)$/.test(profile.id) ||
      Number(profile.id.slice(10)) > totalCandidateCount) issues.push("id");
  if (typeof profile.displayName !== "string" ||
      profile.displayName.trim().length < 2 || profile.displayName.trim().length > 30) {
    issues.push("displayName");
  }
  if (!Number.isInteger(profile.age) || profile.age < 18 || profile.age > 100) issues.push("age");
  if (!["male", "female"].includes(profile.sex)) issues.push("sex");
  if (!["male", "female", "any"].includes(profile.preferredSex)) issues.push("preferredSex");
  for (const key of ["preferredAgeMin", "preferredAgeMax"]) {
    if (!Number.isInteger(profile[key]) || profile[key] < 18 || profile[key] > 100) issues.push(key);
  }
  if (profile.preferredAgeMin > profile.preferredAgeMax) issues.push("preferredAgeMin");
  const city = cityById.get(profile.cityId);
  if (!city) issues.push("cityId");
  const selection = profile.districtSelection;
  if (!isPlainObject(selection) ||
      Object.keys(selection).sort().join() !== "districtIds,mode" ||
      !["all", "selected"].includes(selection.mode) || !Array.isArray(selection.districtIds)) {
    issues.push("districtSelection");
  } else {
    const ids = selection.districtIds;
    if ((selection.mode === "all" && ids.length !== 0) ||
        (selection.mode === "selected" && ids.length === 0) ||
        new Set(ids).size !== ids.length ||
        ids.some(id => typeof id !== "string" ||
          !city?.divisions.some(division => division.id === id && division.status === "active"))) {
      issues.push("districtSelection.districtIds");
    }
  }
  for (const key of ["budgetMin", "budgetMax"]) {
    if (!Number.isInteger(profile[key]) || profile[key] < 5000 || profile[key] > 700000) issues.push(key);
  }
  if (profile.budgetMin > profile.budgetMax) issues.push("budgetMin");
  if (!housingFormats.includes(profile.housingFormat)) issues.push("housingFormat");
  if (!moveInTimings.includes(profile.moveInTiming)) issues.push("moveInTiming");
  for (const key of Object.keys(questionSections)) {
    const validValues = questions[key]?.options.map(option => option.value) ?? [];
    if (!Number.isInteger(profile[key]) || !validValues.includes(profile[key])) issues.push(key);
  }
  if (profile.guests === 1 && profile.overnightGuests !== 1) issues.push("overnightGuests");
  if (profile.bedtime === 4 && profile.bedtimeExact !== null) issues.push("bedtimeExact");
  if (profile.bedtime !== 4 && !exactTimeMatches(profile.bedtime, profile.bedtimeExact)) {
    issues.push("bedtimeExact");
  }
  if (!Array.isArray(profile.priorities) || profile.priorities.length > 3 ||
      new Set(profile.priorities).size !== profile.priorities.length ||
      profile.priorities.some(id => !priorityIds.has(id))) issues.push("priorities");
  const answers = profile.scenarioAnswers;
  if (!isPlainObject(answers) ||
      Object.keys(answers).sort().join() !== [...scenarioIds].sort().join() ||
      scenarioIds.some(id => !Number.isInteger(answers[id]) || answers[id] < 1 || answers[id] > 4)) {
    issues.push("scenarioAnswers");
  }
  if (Object.hasOwn(profile, "aboutMe") &&
      (typeof profile.aboutMe !== "string" || profile.aboutMe.length > 300)) issues.push("aboutMe");
  return [...new Set(issues)];
}

function changed(key, value) {
  const copy = JSON.parse(JSON.stringify(candidates[0]));
  copy[key] = value;
  return copy;
}

function assertIssue(profile, field) {
  assert.ok(profileIssues(profile).includes(field), `${field} was not rejected`);
}

test("D1: classic script publishes geography, questions, seven stories and 4050 v5 candidates", () => {
  assert.deepEqual(Object.keys(globalThis.window).sort(),
    ["RoomMatchGeo", "RoomMatchQuestions", "RoomMatchScenarios", "RoomMatchData"].sort());
  assert.equal(geo.length, 10);
  assert.equal(scenarios.length, 7);
  assert.equal(candidates.length, totalCandidateCount);
});

test("D1b: candidate generation is identical in fresh script contexts", () => {
  const source = readFileSync(new URL("../js/data.js", import.meta.url), "utf8");
  const first = runInNewContext(`${source}\nJSON.stringify(window.RoomMatchData)`, { window: {} });
  const second = runInNewContext(`${source}\nJSON.stringify(window.RoomMatchData)`, { window: {} });
  assert.equal(first, second);
  assert.equal(JSON.parse(first).length, totalCandidateCount);
});

test("D1c: first 50 profiles retain approved v4 identity and household fields", () => {
  // SHA-256 of the listed field tuples from HEAD:js/data.js before the v5 change.
  // New housing fields and seven new story answers are deliberately excluded.
  const fields = ["id", "displayName", "age", "sex", "preferredAgeMin",
    "preferredAgeMax", "preferredSex", "cityId", "districtSelection", "budgetMin",
    "budgetMax", "bedtime", "bedtimeExact", "wakeTime", "quietAfter", "cleaning",
    "dishes", "guests", "overnightGuests", "homeWorkDays", "smokingTolerance",
    "petTolerance", "foodModel", "personalItemsRule", "priorities"];
  const tuples = candidates.slice(0, 50).map(profile => fields.map(field => profile[field]));
  const digest = createHash("sha256").update(JSON.stringify(tuples)).digest("hex");
  assert.equal(digest, "5b31f8b8427c9c395b97836b4924878c664d24d8fde5936b193d900ef466480a");
  assert.deepEqual(candidates.slice(0, 3).map(profile => profile.displayName),
    ["Лира", "Маяк", "Сова"]);
  assert.equal(candidates.slice(0, 50).every(profile => profile.schemaVersion === 5 &&
    profile.scenarioAnswers !== null && profile.housingFormat && profile.moveInTiming), true);
});

test("D1d: all fields of the first 2050 profiles match the preceding catalog", () => {
  // SHA-256 of JSON.stringify(RoomMatchData) from git revision 43c31d8.
  const original = candidates.slice(0, originalCandidateCount);
  const digest = createHash("sha256").update(JSON.stringify(original)).digest("hex");
  assert.equal(digest, "7ac7e7801bd2f0b968af06a5a01942ef3797c419d3e58b27e37de8131a3c1700");
});

test("D2: ten city IDs and all 211 real administrative units match the checked notes", () => {
  assert.deepEqual(geo.map(city => [city.id, city.name, city.divisions.length]), cityFacts);
  assert.equal(geo.reduce((total, city) => total + city.divisions.length, 0), 211);
  const seen = new Set();
  for (const city of geo) {
    const type = city.id === "krasnodar" ? "intracity_okrug" : "district";
    assert.deepEqual(Object.keys(city).sort(), ["id", "name", "divisionType", "divisions"].sort());
    assert.equal(city.divisionType, type);
    assert.deepEqual(city.divisions.map(unit => unit.name), namesFromNotes(city.id), city.id);
    for (const [index, unit] of city.divisions.entries()) {
      assert.deepEqual(Object.keys(unit).sort(),
        ["id", "cityId", "name", "type", "sourceUrl", "verifiedAt", "status"].sort());
      assert.equal(unit.id, `${city.id}-${String(index + 1).padStart(3, "0")}`);
      assert.ok(!seen.has(unit.id), `Repeated territory ID: ${unit.id}`);
      seen.add(unit.id);
      assert.equal(unit.cityId, city.id);
      assert.equal(unit.type, type);
      assert.equal(unit.status, "active");
      const source = new URL(unit.sourceUrl);
      assert.equal(source.protocol, "https:");
      assert.equal(source.hostname, officialHosts[city.id]);
      assert.ok((source.pathname.length > 1 || source.search.length > 1) &&
        !unit.sourceUrl.includes("..."));
      assert.match(unit.verifiedAt, /^\d{4}-\d{2}-\d{2}$/);
    }
  }
});

test("D3: twelve existing questions and two new housing option lists match the source", () => {
  assert.deepEqual(Object.keys(questions).sort(),
    [...Object.keys(questionSections), "housingFormat", "moveInTiming"].sort());
  for (const [field, heading] of Object.entries(questionSections)) {
    const body = section(approved, heading);
    const quotedLabels = [...body.matchAll(/\*\*«([^»]+)»\*\*/g)].map(match => match[1]);
    const label = field === "overnightGuests" ? quotedLabels[1] : quotedLabels[0];
    const sourceOptions = numberedOptions(body);
    const options = field === "overnightGuests" ? sourceOptions.slice(4) :
      field === "guests" ? sourceOptions.slice(0, 4) : sourceOptions;
    assert.deepEqual(Object.keys(questions[field]).sort(), ["id", "label", "options"].sort());
    assert.equal(questions[field].id, field);
    assert.equal(questions[field].label, label, field);
    assert.deepEqual(questions[field].options, options, field);
    assert.deepEqual(options.map(option => option.value),
      Array.from({ length: options.length }, (_, index) => index + 1));
  }
  for (const [field, heading, values] of [
    ["housingFormat", "2.4 Формат поиска жилья", housingFormats],
    ["moveInTiming", "2.5 Срок заселения", moveInTimings]
  ]) {
    const body = section(approved, heading);
    assert.equal(questions[field].id, field);
    assert.equal(questions[field].label, heading.slice(4));
    assert.deepEqual(questions[field].options,
      numberedOptions(body).map((option, index) => ({ value: values[index], label: option.label })));
  }
});

test("D4: seven stories and all 28 choices exactly match the approved source", () => {
  assert.deepEqual(scenarios.map(item => item.id), scenarioIds);
  for (const [index, scenario] of scenarios.entries()) {
    const body = section(approved, `${scenario.day} — ${scenario.title}`);
    const story = body.split("\n").map(line => line.trim()).find(line => line && line !== "Варианты:");
    assert.ok(story, `Missing approved story for ${scenario.id}`);
    assert.deepEqual(Object.keys(scenario).sort(), ["id", "day", "title", "story", "options"].sort());
    assert.equal(scenario.story, story);
    assert.deepEqual(scenario.options, numberedOptions(body));
    assert.deepEqual(scenario.options.map(option => option.value), [1, 2, 3, 4]);
  }
});

test("D5: all 4050 complete profiles satisfy schema 5 and use stable unique IDs", () => {
  assert.deepEqual(candidates.map(profile => profile.id),
    Array.from({ length: totalCandidateCount }, (_, index) =>
      `candidate-${String(index + 1).padStart(2, "0")}`));
  const original = candidates.slice(0, originalCandidateCount);
  assert.equal(new Set(original.map(profile => profile.displayName)).size, originalCandidateCount);
  for (const profile of candidates) {
    assert.deepEqual(profileIssues(profile), [], profile.id);
    assert.doesNotMatch(profile.displayName, /@|https?:\/\/|(?:\+7|8)\d{10}/);
    if (profile.aboutMe !== undefined) {
      assert.doesNotMatch(profile.aboutMe, /@|https?:\/\/|(?:\+7|8)\d{10}/);
    }
  }
  assert.deepEqual(new Map(cityFacts.map(([id]) =>
    [id, candidates.filter(profile => profile.cityId === id).length])), candidateTargets);
  assert.ok(candidates.some(profile => profile.districtSelection.mode === "all"));
  assert.ok(candidates.some(profile => profile.districtSelection.mode === "selected" &&
    profile.districtSelection.districtIds.length > 1));
});

test("D5b: the 2000 new candidates have 1200 names and 800 distinct pseudonyms", () => {
  const additions = candidates.slice(originalCandidateCount);
  const naturalNames = additions.filter(({ displayName }) =>
    /^[А-ЯЁ][а-яё]+ [А-ЯЁ][а-яё]+$/u.test(displayName));
  const pseudonyms = additions.filter(({ displayName }) =>
    /^[А-ЯЁ][а-яё]+(?: [а-яё]+)?$/u.test(displayName));
  assert.equal(additions.length, 2000);
  assert.equal(naturalNames.length, 1200);
  assert.equal(pseudonyms.length, 800);
  assert.equal(new Set(pseudonyms.map(({ displayName }) => displayName.toLowerCase())).size, 800);
});

test("D5c: new candidates vary in housing, habits, priorities and all seven choices", () => {
  const additions = candidates.slice(originalCandidateCount);
  const fields = ["sex", "preferredSex", "housingFormat", "moveInTiming",
    ...Object.keys(questionSections)];
  const choicesFor = {
    sex: ["male", "female"], preferredSex: ["male", "female", "any"],
    housingFormat: housingFormats, moveInTiming: moveInTimings
  };
  for (const field of fields) {
    const expected = choicesFor[field] ?? questions[field].options.map(option => option.value);
    assert.deepEqual(new Set(additions.map(profile => profile[field])), new Set(expected), field);
  }
  for (const id of scenarioIds) {
    assert.deepEqual(new Set(additions.map(profile => profile.scenarioAnswers[id])),
      new Set([1, 2, 3, 4]), id);
  }
  assert.deepEqual(new Set(additions.flatMap(profile => profile.priorities)), priorityIds);
  assert.deepEqual(new Set(additions.map(profile => profile.priorities.length)), new Set([0, 1, 2, 3]));
  assert.ok(new Set(additions.map(profile => profile.age)).size >= 30);
  assert.ok(new Set(additions.map(profile => profile.budgetMin)).size >= 30);
  assert.ok(new Set(additions.flatMap(profile => profile.districtSelection.districtIds)).size >= 100);
  const everydayProfiles = new Set(additions.map(profile => JSON.stringify([
    ...fields.map(field => profile[field]), profile.priorities
  ])));
  assert.ok(everydayProfiles.size >= 1900, `${everydayProfiles.size} distinct combinations`);
});

test("D6: profile boundaries accept 18/100 years, exact 5,000/700,000 ₽, all district mode", () => {
  assert.deepEqual(profileIssues(changed("age", 18)), []);
  assert.deepEqual(profileIssues(changed("age", 100)), []);
  assert.deepEqual(profileIssues({ ...changed("age", 18), preferredAgeMin: 18,
    preferredAgeMax: 100, budgetMin: 5000, budgetMax: 700000 }), []);
  assert.deepEqual(profileIssues({ ...changed("budgetMin", 5000), budgetMax: 5000 }), []);
  assert.deepEqual(profileIssues(changed("districtSelection", { mode: "all", districtIds: [] })), []);
  assert.deepEqual(profileIssues(changed("priorities", ["budget", "quiet", "pets"])), []);
  assert.deepEqual(profileIssues(changed("sex", "male")), []);
  assert.deepEqual(profileIssues(changed("sex", "female")), []);
  assert.deepEqual(profileIssues(changed("preferredSex", "any")), []);
});

test("D7: missing, extra and out-of-range profile fields are rejected by contract checks", () => {
  for (const age of [17, 101, 18.5, "18", null]) assertIssue(changed("age", age), "age");
  for (const sex of ["unspecified", "", null]) assertIssue(changed("sex", sex), "sex");
  for (const preference of ["", null, "unspecified"]) {
    assertIssue(changed("preferredSex", preference), "preferredSex");
  }
  assertIssue(changed("preferredAgeMin", 17), "preferredAgeMin");
  assertIssue(changed("preferredAgeMax", 101), "preferredAgeMax");
  assertIssue({ ...candidates[0], preferredAgeMin: 40, preferredAgeMax: 20 }, "preferredAgeMin");
  for (const value of [4999, 700001, 20000.5, "20000", null]) {
    assertIssue(changed("budgetMin", value), "budgetMin");
  }
  assertIssue({ ...candidates[0], budgetMin: 60000, budgetMax: 50000 }, "budgetMin");
  const withoutAge = changed("age", 18);
  delete withoutAge.age;
  assertIssue(withoutAge, "age");
  const withContact = changed("contacts", { telegram: "real-person" });
  assertIssue(withContact, "contacts");
  assertIssue(changed("schemaVersion", 4), "schemaVersion");
  for (const invalid of ["", "seeking", null, 1]) {
    assertIssue(changed("housingFormat", invalid), "housingFormat");
  }
  for (const invalid of ["", "month", null, 2]) {
    assertIssue(changed("moveInTiming", invalid), "moveInTiming");
  }
});

test("D8: district, conditional guest, priorities and seven-answer errors are detected", () => {
  assertIssue(changed("cityId", "unknown"), "cityId");
  assertIssue(changed("districtSelection", { mode: "all", districtIds: ["moscow-001"] }),
    "districtSelection.districtIds");
  assertIssue(changed("districtSelection", { mode: "selected", districtIds: [] }),
    "districtSelection.districtIds");
  assertIssue(changed("districtSelection", { mode: "selected", districtIds: ["kazan-001"] }),
    "districtSelection.districtIds");
  assertIssue(changed("districtSelection", { mode: "selected", districtIds: ["moscow-001", "moscow-001"] }),
    "districtSelection.districtIds");
  assertIssue({ ...candidates[0], guests: 1, overnightGuests: 2 }, "overnightGuests");
  assert.deepEqual(profileIssues({ ...candidates[0], guests: 1, overnightGuests: 1 }), []);
  assertIssue(changed("priorities", ["budget", "quiet", "pets", "guests"]), "priorities");
  assertIssue(changed("priorities", ["budget", "budget"]), "priorities");
  assertIssue(changed("priorities", ["unapproved"]), "priorities");
  const answers = { ...candidates[0].scenarioAnswers };
  delete answers.mondayMissedCleaning;
  assertIssue(changed("scenarioAnswers", answers), "scenarioAnswers");
  assertIssue(changed("scenarioAnswers", { ...candidates[0].scenarioAnswers, extraDay: 1 }),
    "scenarioAnswers");
  for (const invalid of [0, 5, "2", null]) {
    assertIssue(changed("scenarioAnswers", { ...candidates[0].scenarioAnswers,
      mondayMissedCleaning: invalid }), "scenarioAnswers");
  }
});

test("D9: exact bedtime uses 30-minute steps and handles both sides of midnight", () => {
  for (const [bedtime, bedtimeExact] of [[1, "06:00"], [1, "22:30"],
    [2, "23:00"], [2, "23:30"], [2, "00:00"], [2, "01:00"],
    [3, "01:30"], [3, "05:30"], [4, null]]) {
    assert.deepEqual(profileIssues({ ...candidates[0], bedtime, bedtimeExact }), [],
      `${bedtime} / ${bedtimeExact}`);
  }
  for (const [bedtime, bedtimeExact] of [[1, "23:00"], [2, "01:30"],
    [3, "01:00"], [4, "23:00"], [2, "23:45"], [2, "24:00"],
    [2, "5:30"], [2, ""], [2, "00:60"]]) {
    assertIssue({ ...candidates[0], bedtime, bedtimeExact }, "bedtimeExact");
  }
});
