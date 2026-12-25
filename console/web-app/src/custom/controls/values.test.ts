// SPDX-License-Identifier: AGPL-3.0-or-later
import { calendarDays, formatLocal, jsonIssue, parseLocal } from "./values";

test("local date and seconds survive round trip without a UTC shift", () => {
  const date = new Date(2026, 0, 1, 0, 2, 3);
  expect(formatLocal(date)).toBe("2026-01-01T00:02:03");
  expect(parseLocal(formatLocal(date))?.getTime()).toBe(date.getTime());
  expect(parseLocal("2024-02-29T00:00")).toEqual(new Date(2024, 1, 29));
});
test.each([
  "",
  "2025-02-29T11:12:03",
  "2026-02-31T00:00:00",
  "2026-01-01T24:00",
  "2026-01-01T09:61",
  "2026-01-01T18:00Z",
])("reject invalid or nonlocal timestamps %s", (value) => {
  expect(parseLocal(value)).toBeNull();
});
test("calendar starts Monday, covers leap day and rolls across years", () => {
  const days = calendarDays(2024, 1);
  expect(days).toHaveLength(42);
  expect(days[0].getDay()).toBe(1);
  expect(days.filter((day) => day.getMonth() === 1)).toHaveLength(29);
  expect(calendarDays(2026, 0)[0].getFullYear()).toBe(2025);
  expect(calendarDays(2026, 11)[41].getFullYear()).toBe(2027);
});
test("policy diagnostics follow the failing line and clear on correction", () => {
  expect(jsonIssue('{\n  "k":,\n}')).toBe("JSON 格式错误 · 第 2 行，第 7 列");
  expect(jsonIssue('{\n  "k":true\n}')).toBe("");
  expect(jsonIssue("")).toBe("");
});
