// SPDX-License-Identifier: AGPL-3.0-or-later
import React, { useLayoutEffect } from "react";
import { ThemeProvider as LegacyTheme } from "styled-components";
import {
  Button,
  ThemeProvider,
  ThemeToggle,
  ToastProvider,
  useMinaTheme,
  Card,
  CardAction,
  CardGrid,
  CardHeader,
  CardDescription,
  CardTitle,
} from "@eacsu/mina-ui";
import { useNavigate } from "react-router-dom";
import { Check, Monitor, Sun, Moon } from "lucide-react";
import { useAppDispatch } from "../store";
import { setDarkMode } from "../systemSlice";
import "./tokens.css";
import "./workspace.css";
import "./license.css";
import "./v2.css";
import "@eacsu/mina-ui/styles.css";
import "./mina.css";
import "./controls/controls.css";

export function useAppearance() {
  const { theme, preference, setPreference } = useMinaTheme();
  return { effective: theme, preference, choose: setPreference };
}

const css = (name: string) => `var(--${name})`;
function adaptTheme(base: any): any {
  // Preserve MDS's full theme shape; replace color leaves using their semantic roles.
  const map = (object: any, path = ""): any =>
    Object.fromEntries(
      Object.entries(object).map(([key, value]) => {
        const p = `${path}.${key}`;
        if (value && typeof value === "object") return [key, map(value, p)];
        if (typeof value !== "string" || !/^(#|rgb)/.test(value))
          return [key, value];
        let token = /border|divider/i.test(key)
          ? "border"
          : /background|bg|containerColor/i.test(key)
            ? "surface"
            : /disabled|muted|secondary|placeholder|subtitle/i.test(key)
              ? "text-secondary"
              : "text-primary";
        if (/hover/i.test(p) && /background|bg/i.test(key)) token = "hover";
        if (/focus/i.test(p)) token = "focus";
        if (/danger|error|delete/i.test(p)) token = "av-danger";
        return [key, css(token)];
      }),
    );
  const theme = map(base);
  theme.bgColor = css("bg-primary");
  theme.borderColor = css("border");
  theme.boxBackground = css("surface");
  theme.dataTable = {
    ...theme.dataTable,
    selected: css("text-primary"),
    hoverColor: css("hover"),
  };
  theme.pageHeader = {
    background: css("bg-primary"),
    border: css("border"),
    color: css("text-primary"),
  };
  theme.modalBox = {
    ...theme.modalBox,
    containerColor: css("bg-primary"),
    overlayColor: "color-mix(in srgb, var(--bg-secondary) 85%, transparent)",
  };
  for (const variant of ["callAction", "secondary", "regular", "text"]) {
    for (const state of ["enabled", "hover", "pressed", "disabled"]) {
      const primary = variant === "callAction";
      theme.buttons[variant][state] = {
        background: css(
          primary
            ? "button-primary-bg"
            : state === "hover"
              ? "hover"
              : "surface",
        ),
        text: css(primary ? "button-primary-text" : "text-primary"),
        iconColor: css(primary ? "button-primary-text" : "text-primary"),
        border: css(primary ? "button-primary-bg" : "border"),
      };
    }
  }
  return theme;
}
// Keep library portals, legacy views and the favicon on the same palette.
function ThemeBridge({ children }: { children: React.ReactNode }) {
  const { theme } = useMinaTheme();
  const dispatch = useAppDispatch();
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme =
      theme === "abyssus" ? "dark" : "light";
    dispatch(setDarkMode(theme === "abyssus"));
  }, [theme, dispatch]);
  return <LegacyTheme theme={adaptTheme}>{children}</LegacyTheme>;
}

export function AppearanceProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ThemeProvider storageKey="minio-appearance">
      <ThemeBridge>
        <ToastProvider>{children}</ToastProvider>
      </ThemeBridge>
    </ThemeProvider>
  );
}

const choices = [
  ["vallum", "浅色 · 白垣", "温和的浅色界面，适合日常管理。", Sun],
  ["abyssus", "深色 · 苍渊", "深色背景，适合低光环境。", Moon],
  ["system", "跟随系统", "随设备外观自动切换。", Monitor],
] as const;
export function AppearancePage() {
  const navigate = useNavigate();
  const { preference, choose } = useAppearance();
  return (
    <main className="mina-page mina-appearance" aria-label="外观设置">
      <header className="mina-heading">
        <h1>外观设置</h1>
        <Button onClick={() => navigate(-1)}>返回</Button>
      </header>
      <CardGrid>
        {choices.map(([p, title, description, Glyph]) => (
          <Card key={p} variant="flat" className="mina-choice">
            <CardHeader>
              <Glyph aria-hidden />
              <CardAction
                aria-pressed={preference === p}
                onClick={() => choose(p)}
              >
                <CardTitle>{title}</CardTitle>
              </CardAction>
              {preference === p && <Check aria-label="已选择" />}
            </CardHeader>
            <CardDescription>{description}</CardDescription>
          </Card>
        ))}
      </CardGrid>
      <p className="mina-muted">
        切换主题保留当前对象、播放位置、音量、倍速与时间选区。
      </p>
    </main>
  );
}

export default ThemeToggle;
