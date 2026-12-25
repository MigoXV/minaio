// SPDX-License-Identifier: AGPL-3.0-or-later
import React from "react";
export function Progress({
  value,
  "aria-label": label,
}: {
  value?: number;
  "aria-label": string;
}) {
  const percent =
    value === undefined ? undefined : Math.min(100, Math.max(0, value));
  return (
    <div
      className="mina-progress"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
    >
      <span style={{ width: percent === undefined ? "36%" : percent + "%" }} />
    </div>
  );
}
