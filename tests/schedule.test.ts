import { describe, it, expect } from "vitest";
import { calcDepreciationSchedule } from "../src/utils/schedule.js";

describe("calcDepreciationSchedule straight", () => {
  it("2007 이후 취득은 잔존 0, 정액법 첫해 월비례", () => {
    const s = calcDepreciationSchedule({
      asset_name: "테스트",
      cost: 1_200_000,
      acquired_date: "2026-03-01",
      method: "straight",
      useful_life_years: 5,
    });
    expect(s.residual_value).toBe(0);
    expect(s.annual_schedule[0]?.year).toBe(2026);
    const months = 10;
    const annual = 1_200_000 / 5;
    expect(s.annual_schedule[0]?.depreciation).toBeCloseTo((annual * months) / 12, 0);
  });
});

describe("acquisition calendar dates", () => {
  it.each([
    ["straight", 2026, 240_000],
    ["declining", 2026, 442_800],
  ] as const)("starts a January 1 %s schedule in the acquisition year", (method, year, depreciation) => {
    const s = calcDepreciationSchedule({
      asset_name: "테스트",
      cost: 1_200_000,
      acquired_date: "2026-01-01",
      method,
      useful_life_years: 5,
    });
    expect(s.annual_schedule[0]).toMatchObject({ year, depreciation });
  });

  it("rejects nonexistent calendar dates instead of normalizing into the next month", () => {
    expect(() => calcDepreciationSchedule({
      asset_name: "테스트",
      cost: 1_200_000,
      acquired_date: "2026-02-29",
      method: "straight",
      useful_life_years: 5,
    })).toThrow("acquired_date 형식 오류");
  });

  it("accepts a valid leap day", () => {
    const s = calcDepreciationSchedule({
      asset_name: "테스트",
      cost: 1_200_000,
      acquired_date: "2024-02-29",
      method: "straight",
      useful_life_years: 5,
    });
    expect(s.annual_schedule[0]).toMatchObject({ year: 2024, depreciation: 220_000 });
  });
});
