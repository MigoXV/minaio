// SPDX-License-Identifier: AGPL-3.0-or-later
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { hasPermission } from "../common/SecureComponent";
import { availableAccessNavigation } from "./accessNavigation";
import { Overview, summarize, capacitySeries } from "./overview";
import OverviewStorage from "./OverviewStorage";
import SystemManagementHeader from "./SystemManagementHeader";
import {
  Button,
  Card,
  CardGrid,
  CardHeader,
  CardMeta,
  Dropdown,
  Loading,
  type MenuAction,
} from "@eacsu/mina-ui";
import {
  Activity,
  ArrowUpRight,
  Database,
  Files,
  HardDrive,
  RefreshCw,
  ChevronDown,
  Users,
  Settings2,
} from "lucide-react";
import { bytes, errorMessage } from "./V2";

type Reader = (signal: AbortSignal) => Promise<Overview>;
const CapacityChart = React.lazy(() => import("./CapacityChart"));
const interval = 60000;
const time = new Intl.DateTimeFormat("zh-CN", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});
const count = (n?: number | null) =>
  n == null ? "—" : n.toLocaleString("zh-CN");

function useOverview(read: Reader) {
  const [snapshot, setSnapshot] = useState<{
    data: Overview;
    updated: number;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<{
    message: string;
    status?: number;
  } | null>(null);
  const pending = useRef<AbortController | null>(null);
  const lastFinish = useRef(0);
  const blocked = failure?.status === 401 || failure?.status === 403;
  const refresh = useCallback(async () => {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 30000);
    setLoading(true);
    try {
      const data = await read(controller.signal);
      if (controller.signal.aborted) return;
      setFailure(null);
      setSnapshot({ data, updated: Date.now() });
    } catch (e) {
      if (pending.current !== controller) return;
      if (controller.signal.aborted) {
        setFailure({ message: "请求超时，请重试。" });
        return;
      }
      const status = (e as { status?: number }).status;
      if (status === 401 || status === 403) setSnapshot(null);
      setFailure({ status, message: errorMessage(e) });
    } finally {
      window.clearTimeout(timeout);
      if (pending.current === controller) {
        lastFinish.current = Date.now();
        pending.current = null;
        setLoading(false);
      }
    }
  }, [read]);

  useEffect(() => {
    void refresh();
    return () => {
      pending.current?.abort();
      pending.current = null;
    };
  }, [refresh]);

  useEffect(() => {
    if (loading || blocked) return;
    let timer: number;
    const schedule = (event?: Event) => {
      window.clearTimeout(timer);
      if (document.hidden) return;
      const since = event && snapshot ? snapshot.updated : lastFinish.current;
      const elapsed = Date.now() - since;
      if (elapsed >= interval) void refresh();
      else timer = window.setTimeout(schedule, interval - elapsed);
    };
    schedule();
    document.addEventListener("visibilitychange", schedule);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [loading, blocked, refresh, snapshot]);

  return { snapshot, loading, failure, refresh };
}

function Summary({
  data,
  stale,
  canBrowse,
}: {
  data: Overview;
  stale: boolean;
  canBrowse: boolean;
}) {
  const { nodes, online, drives, label, issues } = summarize(data);
  const health = stale ? "待确认" : label;
  const status = stale
    ? "unknown"
    : label === "在线"
      ? "online"
      : issues.length
        ? "warning"
        : "unknown";
  return (
    <>
      {issues.length > 0 && (
        <section className="v2-overview-notice" aria-label="需关注的项目">
          <strong>
            {stale ? "上次检测" : "需关注"} · {issues.length} 项
          </strong>
          <div>
            {issues.slice(0, 3).map((s, i) => (
              <p key={i}>{s}</p>
            ))}
            {issues.length > 3 && (
              <details>
                <summary>其余 {issues.length - 3} 项</summary>
                {issues.slice(3).map((s, i) => (
                  <p key={i}>{s}</p>
                ))}
              </details>
            )}
          </div>
        </section>
      )}
      <CardGrid
        className="v2-overview-metrics"
        aria-label="实例摘要"
        columns={4}
        minCardWidth={248}
      >
        <Card variant="flat">
          <CardHeader>
            <Activity aria-hidden />
            实例健康
          </CardHeader>
          <strong className="v2-node-state" data-state={status}>
            {health}
          </strong>
          <CardMeta>
            {data.servers
              ? count(online) + " / " + count(data.servers) + " 节点在线"
              : "暂无节点数据"}
            {issues.length > 0 && " · " + issues.length + " 项需关注"}
          </CardMeta>
        </Card>
        <Card variant="flat">
          <CardHeader>
            <Database aria-hidden />
            存储桶
          </CardHeader>
          <strong>{count(data.bucketCount)}</strong>
          <CardMeta>
            {canBrowse ? (
              <Link to="/browser">
                浏览存储桶 <ArrowUpRight aria-hidden />
              </Link>
            ) : (
              "实例内存储桶总数"
            )}
          </CardMeta>
        </Card>
        <Card variant="flat">
          <CardHeader>
            <Files aria-hidden />
            对象数量
          </CardHeader>
          <strong>{count(data.objectCount)}</strong>
          <CardMeta>
            版本 {count(data.versionCount)} · 删除标记{" "}
            {count(data.deleteMarkerCount)}
          </CardMeta>
        </Card>
        <Card variant="flat">
          <CardHeader>
            <HardDrive aria-hidden />
            对象占用
          </CardHeader>
          <strong>{bytes(data.objectBytes ?? undefined)}</strong>
          <CardMeta>后台扫描统计，更新可能延迟</CardMeta>
        </Card>
      </CardGrid>
      {capacitySeries(nodes).length > 1 && (
        <React.Suspense fallback={null}>
          <CapacityChart nodes={nodes} />
        </React.Suspense>
      )}
      <OverviewStorage
        nodes={nodes}
        driveCount={drives.length}
        region={data.region}
      />
    </>
  );
}

export default function SystemOverview({ read }: { read: Reader }) {
  const { snapshot, loading, failure, refresh } = useOverview(read);
  const { state } = useLocation();
  const navigate = useNavigate();
  const bucket =
    typeof state?.bucketContext === "string" ? state.bucketContext : "";
  const canBrowse = hasPermission("*", ["s3:ListAllMyBuckets"]);
  const canConfigure =
    canBrowse &&
    hasPermission(
      bucket || "*",
      ["s3:GetBucketPolicy", "s3:GetBucketVersioning"],
      true,
    );
  const access = availableAccessNavigation()[0];
  const items: MenuAction[] = [];
  if (canConfigure)
    items.push({
      id: "buckets",
      label: "存储桶配置",
      icon: <Settings2 />,
      onSelect: () =>
        navigate("/manage/buckets" + (bucket ? "/" + bucket : "")),
    });
  if (access)
    items.push({
      id: "access",
      label: "访问管理",
      icon: <Users />,
      onSelect: () => navigate("/manage/" + access.area),
    });
  const actions = (
    <>
      <Button onClick={refresh} aria-disabled={loading}>
        <RefreshCw aria-hidden />
        {loading ? "刷新中" : "刷新"}
      </Button>
      {items.length > 0 && (
        <Dropdown
          items={items}
          label="更多操作"
          trigger={
            <Button>
              更多操作
              <ChevronDown aria-hidden />
            </Button>
          }
        />
      )}
    </>
  );
  return (
    <main
      className="mina-page v2-management-overview"
      aria-label="MinaIO 管理工作区"
    >
      <SystemManagementHeader
        active="overview"
        actions={actions}
        description={
          snapshot ? (
            <>
              最近成功刷新{" "}
              <time dateTime={new Date(snapshot.updated).toISOString()}>
                {time.format(snapshot.updated)}
              </time>{" "}
              · 每分钟自动刷新
            </>
          ) : loading ? (
            "正在读取实例状态…"
          ) : (
            "暂时无法获取实例状态"
          )
        }
      >
        {snapshot ? (
          <>
            {failure && (
              <div className="v2-overview-notice" role="alert">
                <strong>刷新失败</strong>
                <span>数据已过期，以下为上次成功刷新的结果。</span>
                <Button
                  variant="ghost"
                  onClick={refresh}
                  aria-disabled={loading}
                >
                  重试
                </Button>
              </div>
            )}
            <Summary
              data={snapshot.data}
              stale={!!failure}
              canBrowse={canBrowse}
            />
          </>
        ) : loading ? (
          <Loading label="正在获取节点和磁盘数据…" />
        ) : (
          <div className="mina-empty" role="alert">
            <h2>{failure?.status === 403 ? "没有访问权限" : "无法加载概览"}</h2>
            <p>{failure?.message}</p>
            {failure?.status !== 403 && <Button onClick={refresh}>重试</Button>}
          </div>
        )}
      </SystemManagementHeader>
    </main>
  );
}
