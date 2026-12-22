// SPDX-License-Identifier: AGPL-3.0-or-later
const two = (v: number) => String(v).padStart(2, "0");
export function formatLocal(d: Date) {
  return (
    [d.getFullYear(), two(d.getMonth() + 1), two(d.getDate())].join("-") +
    "T" +
    [d.getHours(), d.getMinutes(), d.getSeconds()].map(two).join(":")
  );
}
export function parseLocal(input: string) {
  const full = input.length === 16 ? input + ":00" : input;
  const date = new Date(full);
  return Number.isFinite(date.valueOf()) && formatLocal(date) === full
    ? date
    : null;
}
export function calendarDays(year: number, month: number) {
  const offset = (new Date(year, month, 1).getDay() + 6) % 7;
  return Array.from(
    { length: 42 },
    (_, i) => new Date(year, month, i + 1 - offset),
  );
}
export function jsonIssue(code: string) {
  if (!code.trim()) return "";
  try {
    JSON.parse(code);
    return "";
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    const point = /line (\d+) column (\d+)/i.exec(msg);
    if (point)
      return "JSON 格式错误 · 第 " + point[1] + " 行，第 " + point[2] + " 列";
    const offset = /position (\d+)/i.exec(msg);
    // Some engines only name the unexpected token. Ignore punctuation inside strings.
    const blanked = code.replace(/"(?:\\.|[^"\\])*"/g, (value) =>
      "x".repeat(value.length),
    );
    const missing = /(?:[:,]\s*[,}\]]|\[\s*,)/.exec(blanked);
    const position = offset
      ? Number(offset[1])
      : missing
        ? missing.index + missing[0].length - 1
        : /unexpected end|end of (?:input|data)/i.test(msg)
          ? code.length
          : null;
    if (position === null) return "JSON 格式错误，请检查引号、逗号和括号。";
    const lines = code.slice(0, position).split("\n");
    return (
      "JSON 格式错误 · 第 " +
      lines.length +
      " 行，第 " +
      (lines[lines.length - 1].length + 1) +
      " 列"
    );
  }
}
