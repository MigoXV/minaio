// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  capacitySeries,
  Drive,
  driveHealth,
  Overview,
  StorageNode,
  summarize,
  uptime,
} from "./overview";

const disk = (usedBytes: number): Drive => ({
  state: "online",
  path: "/data",
  capacity: { totalBytes: 100, usedBytes, availableBytes: 100 - usedBytes },
});
const single: Overview = {
  mode: "online",
  servers: 1,
  region: "",
  storageNodes: [{ endpoint: "s1", state: "online", drives: [disk(0)] }],
};

it("distinguishes real zero usage, threshold crossings and unavailable drives", () => {
  expect(driveHealth(disk(0))).toEqual({
    percent: 0,
    critical: false,
    warning: "",
  });
  expect(driveHealth(disk(79)).warning).toBe("");
  expect(driveHealth(disk(80)).warning).toBe("余量偏低");
  expect(driveHealth(disk(90)).critical).toBe(true);
  expect(driveHealth(disk(100)).percent).toBe(100);
  expect(driveHealth({ ...disk(0), capacity: null }).percent).toBeNull();
  expect(driveHealth({ ...disk(0), state: "offline" }).percent).toBeNull();
});

it("requires complete node and drive information before showing online", () => {
  expect(summarize(single).label).toBe("在线");
  expect(summarize({ ...single, mode: "initializing" }).label).toBe("初始化中");
  expect(summarize({ ...single, servers: 2 }).label).toBe("未知");
  expect(summarize({ ...single, storageNodes: [] }).label).toBe("未知");
  const health = summarize({
    ...single,
    servers: 2,
    storageNodes: [
      {
        endpoint: "s1",
        state: "online",
        drives: [{ ...disk(80), path: "/cache" }, disk(90)],
      },
      { endpoint: "s2", state: "offline", drives: [] },
    ],
  });
  expect(health.online).toBe(1);
  expect(health.label).toBe("需关注");
  expect(health.issues).toEqual([
    "s2 · 节点离线",
    "s1 · /data · 接近满盘 90.0%",
    "s1 · /cache · 余量偏低 80.0%",
  ]);
});

it("does not convert missing uptime to a just-started service", () => {
  expect(uptime(null)).toBe("—");
  expect(uptime(0)).toBe("不足 1 分钟");
  expect(uptime(3660)).toBe("1 小时 1 分钟");
  expect(uptime(90000)).toBe("1 天 1 小时");
});

it("plots valid online volumes only and keeps identical paths distinct", () => {
  const nodes: StorageNode[] = [
    {
      endpoint: "a",
      drives: [
        disk(0),
        { ...disk(90), state: "offline" },
        { ...disk(20), capacity: null },
        disk(-1),
      ],
    },
    { endpoint: "b", drives: [disk(50)] },
    { endpoint: "c", state: "offline", drives: [disk(20)] },
  ];
  expect(capacitySeries(nodes).map((d) => [d.label, d.usedBytes])).toEqual([
    ["a · /data", 0],
    ["b · /data", 50],
  ]);
});
