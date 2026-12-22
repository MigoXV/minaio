// SPDX-License-Identifier: AGPL-3.0-or-later
export function shareLimit(seconds: number) {
  if (!Number.isSafeInteger(seconds) || seconds < 1)
    throw new Error("无法确定分享时限，请重试。");
  return Math.min(seconds, 7 * 86400);
}

export function expiryChoices(limit: number) {
  if (!limit) return [];
  return [3600, 86400].filter((value) => value < limit).concat(limit);
}

export function expiryLabel(seconds: number) {
  const parts: string[] = [];
  for (const [unit, label] of [
    [86400, "天"],
    [3600, "小时"],
    [60, "分钟"],
    [1, "秒"],
  ] as const) {
    const count = Math.floor(seconds / unit);
    if (count) parts.push(count + " " + label);
    seconds %= unit;
  }
  return parts.join(" ");
}

export function localTimestamp(date = new Date()) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 19);
}
