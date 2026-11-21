import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

// Fixed synthetic searches, chosen independently of candidate records and matching results.
// Budget bounds are example constraints per person, not estimates of local rent.
const queries = [
  { cityId: "moscow", label: "Весь город, совместная аренда", districts: [],
    age: 29, ageRange: [23, 39], sex: "male", preferredSex: "any", budget: [28000, 48000],
    housingFormat: "joint_rent", moveInTiming: "within_month" },
  { cityId: "moscow", label: "Два района, комната срочно", districts: ["moscow-002", "moscow-004"],
    age: 21, ageRange: [19, 29], sex: "female", preferredSex: "female", budget: [22000, 32000],
    housingFormat: "seeking_room", moveInTiming: "asap" },
  { cityId: "saint_petersburg", label: "Весь город, предложение комнаты", districts: [],
    age: 34, ageRange: [24, 50], sex: "male", preferredSex: "male", budget: [23000, 37000],
    housingFormat: "offering_room", moveInTiming: "flexible" },
  { cityId: "saint_petersburg", label: "Два района, совместная аренда позже",
    districts: ["saint_petersburg-002", "saint_petersburg-013"],
    age: 39, ageRange: [30, 52], sex: "female", preferredSex: "any", budget: [30000, 47000],
    housingFormat: "joint_rent", moveInTiming: "later" },
  { cityId: "kazan", label: "Весь город, поиск комнаты", districts: [],
    age: 25, ageRange: [21, 38], sex: "female", preferredSex: "any", budget: [16000, 28000],
    housingFormat: "seeking_room", moveInTiming: "within_three_months" },
  { cityId: "kazan", label: "Один район, предложение комнаты", districts: ["kazan-005"],
    age: 31, ageRange: [25, 37], sex: "female", preferredSex: "female", budget: [17000, 26000],
    housingFormat: "offering_room", moveInTiming: "within_month" },
  { cityId: "yekaterinburg", label: "Весь город, совместная аренда", districts: [],
    age: 33, ageRange: [23, 49], sex: "male", preferredSex: "any", budget: [19000, 36000],
    housingFormat: "joint_rent", moveInTiming: "flexible" },
  { cityId: "yekaterinburg", label: "Два района, комната срочно",
    districts: ["yekaterinburg-004", "yekaterinburg-005"],
    age: 22, ageRange: [19, 30], sex: "male", preferredSex: "male", budget: [15000, 24000],
    housingFormat: "seeking_room", moveInTiming: "asap" },
  { cityId: "novosibirsk", label: "Весь город, поиск комнаты позже", districts: [],
    age: 45, ageRange: [30, 60], sex: "female", preferredSex: "any", budget: [19000, 34000],
    housingFormat: "seeking_room", moveInTiming: "later" },
  { cityId: "novosibirsk", label: "Один район, совместная аренда", districts: ["novosibirsk-009"],
    age: 24, ageRange: [20, 34], sex: "female", preferredSex: "female", budget: [17000, 28000],
    housingFormat: "joint_rent", moveInTiming: "within_three_months" },
  { cityId: "nizhny_novgorod", label: "Весь город, предложение комнаты", districts: [],
    age: 36, ageRange: [25, 52], sex: "male", preferredSex: "any", budget: [17000, 31000],
    housingFormat: "offering_room", moveInTiming: "within_three_months" },
  { cityId: "nizhny_novgorod", label: "Два района, поиск комнаты",
    districts: ["nizhny_novgorod-005", "nizhny_novgorod-007"],
    age: 28, ageRange: [24, 40], sex: "male", preferredSex: "male", budget: [18000, 29000],
    housingFormat: "seeking_room", moveInTiming: "within_month" },
  { cityId: "samara", label: "Весь город, поиск комнаты", districts: [],
    age: 28, ageRange: [22, 45], sex: "female", preferredSex: "any", budget: [14000, 29000],
    housingFormat: "seeking_room", moveInTiming: "within_month" },
  { cityId: "samara", label: "Один район, совместная аренда позже", districts: ["samara-008"],
    age: 42, ageRange: [32, 57], sex: "male", preferredSex: "male", budget: [20000, 33000],
    housingFormat: "joint_rent", moveInTiming: "later" },
  { cityId: "krasnodar", label: "Весь город, совместная аренда", districts: [],
    age: 26, ageRange: [20, 38], sex: "female", preferredSex: "any", budget: [18000, 32000],
    housingFormat: "joint_rent", moveInTiming: "within_three_months" },
  { cityId: "krasnodar", label: "Два округа, предложение комнаты срочно",
    districts: ["krasnodar-003", "krasnodar-004"],
    age: 30, ageRange: [23, 39], sex: "female", preferredSex: "female", budget: [19000, 28000],
    housingFormat: "offering_room", moveInTiming: "asap" },
  { cityId: "rostov_on_don", label: "Весь город, поиск комнаты", districts: [],
    age: 32, ageRange: [23, 48], sex: "male", preferredSex: "any", budget: [16000, 32000],
    housingFormat: "seeking_room", moveInTiming: "flexible" },
  { cityId: "rostov_on_don", label: "Один район, совместная аренда", districts: ["rostov_on_don-007"],
    age: 20, ageRange: [18, 27], sex: "female", preferredSex: "female", budget: [14000, 23000],
    housingFormat: "joint_rent", moveInTiming: "within_month" },
  { cityId: "ufa", label: "Весь город, совместная аренда", districts: [],
    age: 35, ageRange: [26, 51], sex: "female", preferredSex: "any", budget: [17000, 32000],
    housingFormat: "joint_rent", moveInTiming: "flexible" },
  { cityId: "ufa", label: "Два района, предложение комнаты позже", districts: ["ufa-003", "ufa-005"],
    age: 47, ageRange: [35, 59], sex: "male", preferredSex: "male", budget: [17000, 27000],
    housingFormat: "offering_room", moveInTiming: "later" }
];

const baseProfile = {
  schemaVersion: 5, id: "user-local", displayName: "Тестовый профиль",
  bedtime: 2, bedtimeExact: null, wakeTime: 2, quietAfter: 3,
  cleaning: 2, dishes: 2, guests: 2, overnightGuests: 2, homeWorkDays: 2,
  smokingTolerance: 2, petTolerance: 3, foodModel: 2, personalItemsRule: 2,
  priorities: ["budget"], scenarioAnswers: null
};

const context = { window: {}, queriesJson: JSON.stringify(queries), profileJson: JSON.stringify(baseProfile) };
for (const path of ["../js/data.js", "../js/matching.js"]) {
  runInNewContext(readFileSync(new URL(path, import.meta.url), "utf8"), context, { filename: path });
}
const results = runInNewContext(`
  const shared = JSON.parse(profileJson);
  const { RoomMatchData, RoomMatchMatching, RoomMatchGeo } = window;
  JSON.parse(queriesJson).map((query, index) => {
    const { cityId, districts, age, ageRange, sex, preferredSex, budget, housingFormat, moveInTiming } = query;
    const user = {
      ...shared, cityId, age, sex, preferredSex, housingFormat, moveInTiming,
      preferredAgeMin: ageRange[0], preferredAgeMax: ageRange[1], budgetMin: budget[0], budgetMax: budget[1],
      districtSelection: { mode: districts.length ? "selected" : "all", districtIds: districts }
    };
    const selection = RoomMatchMatching.evaluateCandidates(user, RoomMatchData);
    const diagnosis = RoomMatchMatching.diagnoseSelection(selection, user);
    const city = RoomMatchGeo.find(item => item.id === cityId);
    return {
      queryId: index + 1, ...query, city: city.name,
      districtNames: districts.map(id => city.divisions.find(item => item.id === id).name),
      status: diagnosis.status, eligibleCount: diagnosis.eligibleCount,
      cityCandidateCount: diagnosis.cityCandidateCount, cityExcludedCount: diagnosis.cityExcludedCount,
      cityBlockerCounts: diagnosis.cityBlockerCounts
    };
  });`, context);

const cityBlockerTotals = new Map();
const emptyQueryIds = [];
for (const result of results) {
  assert.equal(result.eligibleCount + result.cityExcludedCount, result.cityCandidateCount);
  if (result.eligibleCount === 0) emptyQueryIds.push(result.queryId);
  for (const { code, count } of result.cityBlockerCounts) {
    assert.notEqual(code, "CITY_MISMATCH");
    assert.ok(count <= result.cityExcludedCount);
    cityBlockerTotals.set(code, (cityBlockerTotals.get(code) ?? 0) + count);
  }
}
const cityBlockerCounts = [...cityBlockerTotals].sort(([codeA, countA], [codeB, countB]) =>
  countB - countA || (codeA < codeB ? -1 : codeA > codeB ? 1 : 0))
  .map(([code, count]) => ({ code, count }));
console.log(JSON.stringify({
  catalogCount: context.window.RoomMatchData.length, queryCount: results.length,
  queriesWithMatches: results.length - emptyQueryIds.length, emptyQueryIds,
  cityBlockerCounts, queries: results
}, null, 2));
