// SPDX-License-Identifier: AGPL-3.0-or-later
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Button, Card } from "@eacsu/mina-ui";
import { Copy } from "lucide-react";
import { bytes } from "./V2";
import {
  capacitySeries,
  Drive,
  driveHealth,
  states,
  StorageNode,
  uptime,
} from "./overview";
import "./overview-storage.css";

function DrivePath({ path }: { path: string }) {
  const source = useRef<HTMLSpanElement>(null);
  const [result, setResult] = useState("");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(path);
      setResult("已复制");
    } catch {
      // Plain HTTP origins may have no Clipboard API.
      const selection = window.getSelection();
      if (!source.current || !selection) return setResult("请手动复制");
      selection.selectAllChildren(source.current);
      try {
        if (document.execCommand("copy")) {
          selection.removeAllRanges();
          return setResult("已复制");
        }
      } catch {}
      setResult("请手动复制");
    }
  };
  return (
    <div className="v2-drive-path">
      <span ref={source} dir="auto">
        {path || "未知路径"}
      </span>
      {path && (
        <Button
          variant="ghost"
          onClick={copy}
          onBlur={() => setResult("")}
          aria-live="polite"
        >
          <Copy aria-hidden />
          {result || "复制路径"}
        </Button>
      )}
    </div>
  );
}

const Chart = lazy(() => import("./CapacityChart"));
function DriveList({
  drives,
  single,
}: {
  drives: Drive[];
  single?: StorageNode[];
}) {
  if (!drives.length)
    return <p className="v2-muted v2-drive-empty">暂无驱动器数据。</p>;
  return (
    <ul className="v2-drives">
      {drives.map((drive, i) => {
        const { path, state, capacity } = drive;
        const { percent, warning, critical } = driveHealth(drive);
        return (
          <li
            className="v2-drive"
            key={path || i}
            data-level={critical ? "critical" : warning ? "warning" : "normal"}
          >
            <div className="v2-drive-heading">
              <strong>
                {percent === null ? "—" : percent.toFixed(1) + "%"}
              </strong>
              <span>已用</span>
              {state === "online" && warning && <b>{warning}</b>}
              <span className="v2-node-state" data-state={state}>
                {states[state]}
              </span>
            </div>
            {single ? (
              <Suspense fallback={<p>正在加载容量分布…</p>}>
                <Chart nodes={single} />
              </Suspense>
            ) : percent !== null && capacity ? (
              <>
                <div
                  className="v2-drive-track"
                  role="meter"
                  aria-label={(path || "驱动器") + " 磁盘占用率"}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Number(percent.toFixed(1))}
                >
                  <div style={{ width: percent + "%" }} />
                </div>
                <dl className="v2-drive-capacity">
                  <div>
                    <dt>总容量</dt>
                    <dd>{bytes(capacity.totalBytes)}</dd>
                  </div>
                  <div>
                    <dt>已用</dt>
                    <dd>{bytes(capacity.usedBytes)}</dd>
                  </div>
                  <div>
                    <dt>可用</dt>
                    <dd>{bytes(capacity.availableBytes)}</dd>
                  </div>
                </dl>
              </>
            ) : (
              <p className="v2-muted">暂时无法获取容量。</p>
            )}
            <DrivePath path={path} />
          </li>
        );
      })}
    </ul>
  );
}

function NodeDetails({ node }: { node: StorageNode }) {
  const { drives, endpoint, state = "unknown", version, uptimeSeconds } = node;
  const readings = drives.map(driveHealth);
  const highest = readings.reduce(
    (max, r) => Math.max(max, r.percent ?? -1),
    -1,
  );
  const affected = readings.filter((r) => r.warning).length;
  const needsAttention = state !== "online" || affected > 0 || !drives.length;
  const [open, setOpen] = useState(needsAttention);
  useEffect(() => {
    if (needsAttention) setOpen(true);
  }, [needsAttention]);
  return (
    <details
      className="v2-drive-node"
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary>
        <strong>{endpoint || "未知节点"}</strong>
        <span className="v2-node-state" data-state={state}>
          {states[state]}
        </span>
        <span>
          {drives.length} 个驱动器
          {affected > 0 && " · " + affected + " 个需关注"}
        </span>
        <span>最高占用 {highest < 0 ? "—" : highest.toFixed(1) + "%"}</span>
      </summary>
      <p className="v2-muted">
        版本 {version || "—"} · 运行时长 {uptime(uptimeSeconds)}
      </p>
      <DriveList drives={drives} />
    </details>
  );
}

export default function OverviewStorage({
  nodes,
  driveCount,
  region,
}: {
  nodes: StorageNode[];
  driveCount: number;
  region: string;
}) {
  const multi = nodes.length > 1;
  const versions = new Set(nodes.map((n) => n.version));
  return (
    <div className="v2-overview-detail">
      <Card
        outlined
        role="region"
        className="v2-overview-storage"
        aria-labelledby="storage-title"
      >
        <h2 id="storage-title">磁盘容量</h2>
        <p className="v2-muted">
          按数据路径所在的文件系统统计，包含其他应用占用的空间。
        </p>
        {multi ? (
          nodes.map((node, i) => (
            <NodeDetails key={node.endpoint || i} node={node} />
          ))
        ) : (
          <DriveList
            single={
              driveCount === 1 && capacitySeries(nodes).length === 1
                ? nodes
                : undefined
            }
            drives={nodes[0]?.drives ?? []}
          />
        )}
      </Card>
      <Card
        outlined
        role="region"
        className="v2-instance"
        aria-labelledby="instance-title"
      >
        <h2 id="instance-title">实例信息</h2>
        <dl>
          <div>
            <dt>部署形态</dt>
            <dd>{multi ? "多节点" : nodes.length ? "单节点" : "—"}</dd>
          </div>
          <div>
            <dt>服务版本</dt>
            <dd>
              {versions.size > 1 ? "按节点查看" : nodes[0]?.version || "—"}
            </dd>
          </div>
          <div>
            <dt>运行时长</dt>
            <dd>{multi ? "按节点查看" : uptime(nodes[0]?.uptimeSeconds)}</dd>
          </div>
          <div>
            <dt>区域</dt>
            <dd>{region || "默认"}</dd>
          </div>
          <div>
            <dt>节点与驱动器</dt>
            <dd>
              {nodes.length} 个节点 · {driveCount} 个驱动器
            </dd>
          </div>
        </dl>
      </Card>
    </div>
  );
}
