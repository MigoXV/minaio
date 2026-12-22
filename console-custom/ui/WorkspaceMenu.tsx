// SPDX-License-Identifier: AGPL-3.0-or-later
import React from "react";
import {
  Button,
  Dropdown,
  IconButton,
  TopBar,
  type MenuAction,
} from "@eacsu/mina-ui";
import {
  ChevronDown,
  CircleHelp,
  Ellipsis,
  LogOut,
  Menu,
  Palette,
} from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { hasPermission } from "../common/SecureComponent";
import { IAM_SCOPES } from "../common/SecureComponent/permissions";
import ProjectBrand from "./ProjectBrand";
import {
  accessNavigation,
  availableAccessNavigation,
} from "./accessNavigation";
import "./navigation.css";

// Mina only exposes aria-current on href items. Keep router navigation
// and announce the selected action in the menu's secondary text.
const withCurrent = (items: MenuAction[]) =>
  items.map((item) => (item.current ? { ...item, shortcut: "当前" } : item));
const docs = "https://docs.min.io/community/minio-object-store/index.html";
export default function WorkspaceMenu({
  appearanceOpen,
  openAppearance,
}: {
  appearanceOpen: boolean;
  openAppearance: () => void;
}) {
  const { pathname, key } = useLocation();
  const navigate = useNavigate();
  const path = pathname.replace(/\/+$/, "");
  const bucketContext = path.match(
    /^\/(?:browser|manage\/buckets)\/([^/]+)/,
  )?.[1];
  const context = bucketContext ? { bucketContext } : undefined;
  const match = (to: string) =>
    !appearanceOpen && (path === to || path.startsWith(to + "/"));
  const storage =
    match("/browser") || match("/buckets") || match("/manage/buckets");
  const system =
    (!appearanceOpen && path === "/manage") ||
    match("/manage/overview") ||
    match("/manage/config") ||
    match("/license");
  const target = hasPermission("*", [IAM_SCOPES.ADMIN_SERVER_INFO])
    ? "/manage/overview"
    : "/license";
  const access = accessNavigation.some(({ area }) => match("/manage/" + area));
  const accessItems: MenuAction[] = availableAccessNavigation().map(
    ({ area, label }) => ({
      id: area,
      label,
      current: match("/manage/" + area),
      onSelect: () => navigate("/manage/" + area),
    }),
  );
  const more: MenuAction[] = [
    {
      id: "appearance",
      label: "外观设置",
      icon: <Palette />,
      current: appearanceOpen,
      onSelect: openAppearance,
    },
    {
      id: "help",
      label: "使用文档",
      icon: <CircleHelp />,
      onSelect: () => {
        window.open(docs, "_blank", "noopener,noreferrer");
      },
    },
    {
      id: "logout",
      label: "退出登录",
      icon: <LogOut />,
      separatorBefore: true,
      onSelect: () => navigate("/logout"),
    },
  ];
  const mobile: MenuAction[] = [
    {
      id: "buckets",
      label: "存储桶",
      current: storage,
      onSelect: () => navigate("/browser"),
    },
    {
      id: "overview",
      label: "系统管理",
      current: system,
      onSelect: () => navigate(target, { state: context }),
    },
    ...accessItems.map((item, i) =>
      i === 0
        ? { ...item, groupLabel: "访问管理", separatorBefore: true }
        : item,
    ),
    ...more.map((item, i) =>
      i === 0 ? { ...item, separatorBefore: true } : item,
    ),
  ];
  return (
    <TopBar
      brand={<ProjectBrand />}
      navigation={
        <nav aria-label="主导航" className="mi-topbar-links">
          <Link to="/browser" aria-current={storage ? "page" : undefined}>
            存储桶
          </Link>
          <Link
            to={target}
            state={context}
            aria-current={system ? "page" : undefined}
          >
            系统管理
          </Link>
          <Dropdown
            key={"access" + key}
            label="访问管理"
            items={withCurrent(accessItems)}
            trigger={
              <Button
                variant="ghost"
                aria-current={access ? "page" : undefined}
              >
                访问管理
                <ChevronDown aria-hidden />
              </Button>
            }
          />
        </nav>
      }
      actions={
        <Dropdown
          key={"more" + key}
          label="更多"
          items={withCurrent(more)}
          trigger={
            <IconButton
              label="更多"
              className="mina-more"
              aria-current={appearanceOpen ? "true" : undefined}
            >
              <Ellipsis />
            </IconButton>
          }
        />
      }
      mobileNavigation={
        <Dropdown
          key={"mobile" + key}
          label="页面导航"
          items={withCurrent(mobile)}
          trigger={
            <IconButton label="打开导航">
              <Menu />
            </IconButton>
          }
        />
      }
    />
  );
}
