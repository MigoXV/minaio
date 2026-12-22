// SPDX-License-Identifier: AGPL-3.0-or-later
import { BarChart, PercentStackedBarChart } from "@eacsu/mina-charts";
import "@eacsu/mina-charts/styles.css";
import { Card, CardHeader, CardMeta } from "@eacsu/mina-ui";
import { capacitySeries, StorageNode } from "./overview";
import { bytes } from "./V2";

export default function CapacityChart({ nodes }: { nodes: StorageNode[] }) {
  const rows = capacitySeries(nodes);
  if (!rows.length) return null;
  const first = rows[0];
  const remainder = first.totalBytes - first.usedBytes - first.availableBytes;
  const single = rows.length === 1;
  const label = single ? "驱动器容量分布" : "驱动器容量对比";
  const unit = Math.max(...rows.map((r) => r.totalBytes)) >= 2 ** 30 ? 30 : 20;
  if (single)
    return (
      <PercentStackedBarChart
        label={label}
        formatValue={bytes}
        data={[
          {
            id: "used",
            label: "已用",
            value: first.usedBytes,
            color: "var(--accent)",
          },
          {
            id: "available",
            label: "可用",
            value: first.availableBytes,
            color: "var(--text-secondary)",
          },
          ...(remainder
            ? [{ id: "other", label: "其他", value: remainder }]
            : []),
        ]}
      />
    );
  return (
    <Card variant="flat" className="v2-capacity-comparison">
      <CardHeader>{label}</CardHeader>
      <CardMeta>
        每组从左到右依次为已用和可用容量，仅显示容量已知的在线驱动器
      </CardMeta>
      <BarChart
        xLabel="节点 · 驱动器"
        yLabel={unit === 30 ? "容量 (GiB)" : "容量 (MiB)"}
        points={rows.flatMap((row, index) => {
          const x =
            row.label.length > 34
              ? index +
                1 +
                " · " +
                row.label.slice(0, 10) +
                "…" +
                row.label.slice(-12)
              : row.label;
          return [
            { x, y: row.usedBytes / 2 ** unit, group: "已用" },
            { x, y: row.availableBytes / 2 ** unit, group: "可用" },
          ];
        })}
      />
    </Card>
  );
}
