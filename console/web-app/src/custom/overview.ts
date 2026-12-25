// SPDX-License-Identifier: AGPL-3.0-or-later
export type Drive = {
  path: string;
  state: "online" | "offline" | "abnormal" | "unknown";
  capacity: {
    totalBytes: number;
    usedBytes: number;
    availableBytes: number;
  } | null;
};

export type StorageNode = {
  endpoint: string;
  state?: "online" | "initializing" | "offline" | "unknown";
  version?: string | null;
  uptimeSeconds?: number | null;
  drives: Drive[];
};

export type Overview = {
  mode: string;
  servers: number;
  region: string;
  storageNodes?: StorageNode[];
  bucketCount?: number | null;
  objectCount?: number | null;
  objectBytes?: number | null;
  versionCount?: number | null;
  deleteMarkerCount?: number | null;
};

export const states = {
  online: "在线",
  initializing: "初始化中",
  offline: "离线",
  abnormal: "异常",
  unknown: "未知",
};

export function uptime(seconds?: number | null) {
  if (seconds == null || seconds < 0) return "—";
  if (seconds < 60) return "不足 1 分钟";
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor(seconds / 3600) % 24;
  const minutes = Math.floor(seconds / 60) % 60;
  if (days) return days + " 天 " + hours + " 小时";
  return (hours ? hours + " 小时 " : "") + minutes + " 分钟";
}

export function driveHealth(drive: Drive) {
  if (drive.state !== "online")
    return {
      warning: states[drive.state],
      percent: null,
      critical: drive.state !== "unknown",
    };
  const capacity = drive.capacity;
  if (!capacity || !capacity.totalBytes)
    return { warning: "容量未知", percent: null, critical: false };
  const percent = (capacity.usedBytes / capacity.totalBytes) * 100;
  return {
    percent,
    critical: percent >= 90,
    warning: percent >= 90 ? "接近满盘" : percent >= 80 ? "余量偏低" : "",
  };
}

export function summarize(data: Overview) {
  const nodes = data.storageNodes ?? [];
  const nodeIssues: string[] = [];
  const critical: string[] = [];
  const warnings: string[] = [];
  const online = nodes.filter((node) => node.state === "online").length;
  const drives = nodes.flatMap((n) => n.drives);
  if (data.mode === "offline") nodeIssues.push("实例离线");
  for (const [i, node] of nodes.entries()) {
    const name = node.endpoint || "节点 " + (i + 1);
    if (node.state !== "online") {
      nodeIssues.push(name + " · 节点" + states[node.state ?? "unknown"]);
      if (node.state === "offline" || node.state === "initializing") continue;
    }
    if (!node.drives.length && nodes.length > 1)
      nodeIssues.push(name + " · 暂无驱动器数据");
    for (const d of node.drives) {
      const { warning, percent, critical: urgent } = driveHealth(d);
      if (warning)
        (urgent ? critical : warnings).push(
          name +
            " · " +
            (d.path || "未知路径") +
            " · " +
            warning +
            (percent === null ? "" : " " + percent.toFixed(1) + "%"),
        );
    }
  }
  const issues = [...nodeIssues, ...critical, ...warnings];
  const label =
    data.mode === "initializing"
      ? states.initializing
      : issues.length
        ? "需关注"
        : data.mode !== "online" ||
            !drives.length ||
            nodes.length !== data.servers
          ? states.unknown
          : states.online;
  return { nodes, online, drives, issues, label };
}

export function capacitySeries(nodes: StorageNode[]) {
  return nodes.flatMap(({ endpoint, drives, state }) =>
    state && state !== "online"
      ? []
      : drives.flatMap(({ path, state, capacity }) => {
          if (state !== "online" || !capacity) return [];
          const { totalBytes, usedBytes, availableBytes } = capacity;
          if (
            ![totalBytes, usedBytes, availableBytes].every(
              (n) => Number.isFinite(n) && n >= 0,
            ) ||
            !totalBytes ||
            usedBytes + availableBytes > totalBytes
          )
            return [];
          return [{ label: endpoint + " · " + path, ...capacity }];
        }),
  );
}
