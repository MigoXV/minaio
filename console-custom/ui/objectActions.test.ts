// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  expiryChoices,
  expiryLabel,
  localTimestamp,
  shareLimit,
} from "./objectActions";

test.each([
  [864000, [3600, 86400, 604800], "7 天"],
  [86400, [3600, 86400], "1 天"],
  [43200, [3600, 43200], "12 小时"],
  [3600, [3600], "1 小时"],
  [90, [90], "1 分钟 30 秒"],
  [1, [1], "1 秒"],
] as const)(
  "reports the actual maximum of %i seconds without duplicate choices",
  (max, expected, label) => {
    const limit = shareLimit(max);
    expect(expiryChoices(limit)).toEqual(expected);
    expect(expiryLabel(limit)).toBe(label);
  },
);

test.each([0, -1, 1.5, NaN, Infinity])(
  "rejects an invalid server limit of %s",
  (max) => {
    expect(() => shareLimit(max)).toThrow("无法确定分享时限");
  },
);

test("local rewind inputs round-trip to the same UTC second", () => {
  const date = new Date(2026, 10, 12, 13, 4, 5);
  expect(localTimestamp(date)).toBe("2026-11-12T13:04:05");
  expect(new Date(localTimestamp(date)).toISOString()).toBe(date.toISOString());
});
