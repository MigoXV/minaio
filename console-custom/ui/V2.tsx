// SPDX-License-Identifier: AGPL-3.0-or-later
import React, { useSyncExternalStore } from "react";
import { Card, Dialog, Drawer, Field, Loading } from "@eacsu/mina-ui";
import {
  AudioLines,
  File,
  Folder,
  Play,
  PanelRight,
  ArrowUpDown,
  X,
  Ellipsis,
  ChevronRight,
  ChevronDown,
  Check,
  Volume2,
  ArrowLeft,
  Database,
  Users,
  Settings,
  TriangleAlert,
  Inbox,
} from "lucide-react";
const icons = {
  objectAudio: AudioLines,
  objectPlay: Play,
  objectPanel: PanelRight,
  objectSort: ArrowUpDown,
  objectClose: X,
  objectMore: Ellipsis,
  objectNext: ChevronRight,
  crumbDown: ChevronDown,
  more: Ellipsis,
  next: ChevronRight,
  bucket: Database,
  folder: Folder,
  file: File,
  users: Users,
  settings: Settings,
  check: Check,
  back: ArrowLeft,
  volume: Volume2,
  close: X,
};
const compact = () => window.matchMedia("(max-width: 700px)");
function subscribe(fn: () => void) {
  const mq = compact();
  mq.addEventListener("change", fn);
  return () => mq.removeEventListener("change", fn);
}
export function useCompact() {
  return useSyncExternalStore(
    subscribe,
    () => compact().matches,
    () => false,
  );
}
export function V2Icon({
  name,
  size,
}: {
  name: keyof typeof icons;
  size?: number;
}) {
  const Glyph = icons[name];
  return <Glyph size={size ?? 16} aria-hidden />;
}
export function PageHeader({
  title,
  description,
  actions,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <header className="v2-page-header">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      <div className="v2-actions">{actions}</div>
    </header>
  );
}
export function State({
  title,
  children,
  action,
  error = false,
}: {
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
  error?: boolean;
}) {
  if (title.startsWith("正在加载")) return <Loading label={title} />;
  return (
    <Card variant="flat" className="v2-state" role={error ? "alert" : "status"}>
      {error ? <TriangleAlert aria-hidden /> : <Inbox aria-hidden />}
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {action && <div className="v2-actions">{action}</div>}
    </Card>
  );
}
export function Modal({
  title,
  description,
  children,
  footer,
  onClose,
  busy = false,
  explicitClose = false,
}: {
  title: string;
  description?: React.ReactNode;
  children?: React.ReactNode;
  footer?: React.ReactNode;
  onClose: () => void;
  busy?: boolean;
  explicitClose?: boolean;
}) {
  const compact = useCompact();
  const props = {
    open: true,
    title,
    description,
    closeLabel: "关闭窗口",
    onOpenChange: (value: boolean) => {
      if (!value) onClose();
    },
    busy,
    dismissible: !explicitClose,
    footer,
    children,
  };
  return compact ? (
    <Drawer {...props} side="bottom" />
  ) : (
    <Dialog {...props} scroll="body" />
  );
}
export function FieldLabel({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  const child = React.isValidElement(children)
    ? (children as React.ReactElement<React.HTMLAttributes<HTMLElement>>)
    : null;
  return (
    <Field
      label={label}
      id={child?.props.id}
      renderControl={(props) =>
        child ? React.cloneElement(child, props) : children
      }
    />
  );
}
export function errorMessage(error: unknown) {
  const e = error as {
    status?: number;
    error?: { detailedMessage?: string; message?: string };
    message?: string;
  };
  return e.status === 403
    ? "当前账户没有执行此操作的权限。"
    : e.status === 401
      ? "登录已过期，请重新登录。"
      : e.error?.detailedMessage ||
        e.error?.message ||
        e.message ||
        "暂时无法完成操作，请重试。";
}
export function bytes(value?: number) {
  if (value === undefined) return "—";
  if (value < 1024) return `${value.toFixed(1)} B`;
  const unit = Math.min(4, Math.floor(Math.log(value) / Math.log(1024)));
  return `${(value / 1024 ** unit).toFixed(1)} ${["B", "KiB", "MiB", "GiB", "TiB"][unit]}`;
}
export function shortDate(value?: string) {
  if (!value || value.startsWith("0001-")) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  const time = d.toLocaleTimeString("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return d.toDateString() === new Date().toDateString()
    ? `今天 ${time}`
    : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} ${time}`;
}
