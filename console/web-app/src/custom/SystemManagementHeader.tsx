// SPDX-License-Identifier: AGPL-3.0-or-later
import React, { useRef } from "react";
import { useNavigate } from "react-router-dom";
import { hasPermission } from "../common/SecureComponent";
import { IAM_SCOPES } from "../common/SecureComponent/permissions";
import { Tabs } from "@eacsu/mina-ui";

const pages = [
  { id: "overview", label: "概览", path: "/manage/overview" },
  { id: "config", label: "系统配置", path: "/manage/config" },
  { id: "license", label: "许可证", path: "/license" },
];

export default function SystemManagementHeader({
  active,
  description,
  actions,
  children,
}: {
  active: string;
  description: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const canManageSystem = hasPermission("*", [IAM_SCOPES.ADMIN_SERVER_INFO]);
  const navigate = useNavigate();
  // A pointer activation can emit both mouse-down and focus before
  // the destination route has rendered. Push just one history entry.
  const pending = useRef<string | null>(null);
  return (
    <>
      <header className="mina-heading">
        <h1>系统管理</h1>
        <div className="mina-actions">{actions}</div>
        <div className="mina-muted">{description}</div>
      </header>
      <Tabs
        label="系统管理"
        value={active}
        onValueChange={(id) => {
          const page = pages.find((p) => p.id === id);
          if (!page || id === active || pending.current === id) return;
          pending.current = id;
          navigate(page.path);
        }}
        items={pages
          .filter(
            ({ id }) => canManageSystem || id === "license" || id === active,
          )
          .map(({ id, label }) => ({
            value: id,
            label,
            content: id === active ? children : null,
          }))}
      />
    </>
  );
}
