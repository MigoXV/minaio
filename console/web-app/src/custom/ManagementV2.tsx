// SPDX-License-Identifier: AGPL-3.0-or-later
import { Form, JsonEditor } from "custom/controls/Forms";
import {
  ConfirmDialog,
  Tabs,
  Button,
  Input,
  SearchInput,
  Checkbox,
  Select,
} from "@eacsu/mina-ui";
import {
  accessNavigation,
  availableAccessNavigation,
} from "./accessNavigation";
import SystemManagementHeader from "./SystemManagementHeader";
import React, { useEffect, useState, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { api } from "../api";
import { useLeaveGuard } from "./managementHistory";
import { hasPermission } from "../common/SecureComponent";
import { PageHeader, Modal, State, FieldLabel, errorMessage } from "./V2";
import WorkspacePopover from "./WorkspacePopover";

import SystemOverview from "./SystemOverview";
import type { Overview } from "./overview";
export async function manage<T = any>(
  path: string,
  method = "GET",
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const r = await fetch("/api/v1/manage" + path, {
    method,
    signal,
    credentials: "same-origin",
    cache: "no-store",
    headers:
      body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok)
    throw Object.assign(
      new Error(data.error || "请求失败 (" + r.status + ")"),
      { status: r.status },
    );
  return data;
}
const builtIn = new Set([
  "readonly",
  "readwrite",
  "writeonly",
  "diagnostics",
  "consoleAdmin",
]);
const configNames: Record<string, string> = {
  api: "HTTP API 行为与限制",
  browser: "浏览器访问设置",
  identity_openid: "OIDC 身份提供方",
  identity_ldap: "LDAP 身份提供方",
  notify_webhook: "Webhook 事件目标",
  audit_webhook: "Webhook 审计目标",
};
const areas: Record<string, [string, string]> = {
  buckets: ["存储桶配置", "选择存储桶，查看访问策略与版本控制。"],
  users: ["用户管理", "管理本地账户、启停状态和策略关联。"],
  groups: ["用户组", "通过用户组集中管理成员与策略。"],
  policies: ["策略管理", "查看策略内容，编辑自定义 JSON。"],
  keys: ["访问密钥", "密钥继承当前账户的权限。"],
  config: ["系统配置", "查看服务端配置字段的含义。"],
};
const status = (s: string) =>
  ["enabled", "on"].includes(s)
    ? "已启用"
    : ["disabled", "off"].includes(s)
      ? "已停用"
      : s || "—";
type Dialog = { kind: string; title: string; item?: any; description?: string };
const readOverview = (signal: AbortSignal) =>
  manage<Overview>("/overview", "GET", undefined, signal);

export default function ManagementV2() {
  const { pathname } = useLocation();
  const [, area = "overview", rawName = ""] = pathname
    .replace(/^\/manage/, "")
    .split("/");
  if (area === "overview") return <SystemOverview read={readOverview} />;
  return (
    <ManagementArea
      key={pathname}
      area={area}
      name={decodeURIComponent(rawName)}
    />
  );
}

function ManagementArea({ area, name }: { area: string; name: string }) {
  const navigate = useNavigate();
  const [rows, setRows] = useState<any[]>([]),
    [info, setInfo] = useState<any>({}),
    [error, setError] = useState(""),
    [denied, setDenied] = useState(false),
    [loading, setLoading] = useState(true),
    [revision, setRevision] = useState(0);
  const [filter, setFilter] = useState("");
  const [dialog, setDialog] = useState<Dialog | null>(null),
    [form, setForm] = useState<Record<string, string>>({}),
    [dialogError, setDialogError] = useState(""),
    [dialogNotice, setDialogNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  const [savedPolicy, setSavedPolicy] = useState("");
  const [policyError, setPolicyError] = useState("");
  const [copyStatus, setCopyStatus] = useState<Record<string, string>>({});
  const [policy, setPolicy] = useState(""),
    [version, setVersion] = useState(""),
    [tab, setTab] = useState("policy");
  const [options, setOptions] = useState<string[]>([]),
    [members, setMembers] = useState<string[]>([]),
    [secret, setSecret] = useState<any>(null);
  const [associations, setAssociations] = useState<string[]>([]);
  const [memberFilter, setMemberFilter] = useState("");
  const [originalJson, setOriginalJson] = useState("");
  const epoch = useRef(0);
  const policyDirty = policy !== savedPolicy;
  const editorDirty =
    dialog?.kind === "policy" &&
    ((form.json ?? "") !== originalJson || (!dialog.item && !!form.name));
  const unsaved = policyDirty || editorDirty || !!secret;
  const blocker = useLeaveGuard(unsaved);
  const [discard, setDiscard] = useState(false);
  const leaving = useRef(false);
  const can = (scope: string, resource = "*") =>
    hasPermission(resource, [scope]);
  const policyReadonly = (item?: string) =>
    !!item && (builtIn.has(item) || !can("admin:CreatePolicy"));
  const reload = () => setRevision((v) => v + 1),
    go = (a: string, n = "") =>
      navigate("/manage/" + a + (n ? "/" + encodeURIComponent(n) : ""));
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError("");
    setDenied(false);
    setRows([]);
    setDialog(null);
    setSecret(null);
    (async () => {
      try {
        if (area === "config") {
          const data = await manage(
            "/config/" + encodeURIComponent(name || "api"),
          );
          if (alive) setInfo(data);
        } else if (area === "buckets") {
          const r = await api.buckets.listBuckets();
          if (alive) setRows(r.data.buckets || []);
          if (name) {
            const [p, v] = await Promise.all([
              manage("/buckets/" + encodeURIComponent(name) + "/policy"),
              manage("/buckets/" + encodeURIComponent(name) + "/versioning"),
            ]);
            if (alive) {
              setSavedPolicy(p.policy || "");
              setPolicy(p.policy || "");
              setPolicyError("");
              setVersion(v.status || "");
            }
          }
        } else {
          let data = await manage("/" + area);
          if (area === "groups")
            data = await Promise.all(
              data.map((g: string) =>
                manage("/groups/" + encodeURIComponent(g)),
              ),
            );
          if (alive) setRows(data);
        }
      } catch (e) {
        if (alive) {
          const status = (e as { status?: number }).status;
          setError(errorMessage(e));
          setDenied(status === 403);
        }
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [area, name, revision]);
  const open = async (d: Dialog, initial: Record<string, string> = {}) => {
    const id = ++epoch.current;
    setDialog(d);
    setCopyStatus({});
    setMemberFilter("");
    setOriginalJson(initial.json || "");
    setAssociations(
      d.item?.policy
        ?.split(",")
        .map((s: string) => s.trim())
        .filter(Boolean) || [],
    );
    setForm(
      d.kind === "association"
        ? { policy: d.item?.policy?.split(",")[0] || "", ...initial }
        : initial,
    );
    setDialogNotice("");
    setDialogError("");
    setOptions([]);
    setMembers(d.item?.members || []);
    try {
      if (d.kind === "association") {
        const p = await manage<string[]>("/policies");
        if (id === epoch.current) setOptions(p);
      }
      if (d.kind === "policy" && d.item) {
        const p = await manage("/policies/" + encodeURIComponent(d.item));
        if (id === epoch.current) {
          const json = JSON.stringify(p, null, 2);
          setForm({ name: d.item, json });
          setOriginalJson(json);
        }
      }
      if (d.kind === "group" || d.kind === "add-member") {
        const u = await manage<any[]>("/users");
        if (id === epoch.current)
          setOptions(
            u.map((x) => x.name).filter((x) => !d.item?.members?.includes(x)),
          );
      }
    } catch (e) {
      if (id === epoch.current) setDialogError(errorMessage(e));
    }
  };
  const close = () => {
    epoch.current++;
    setDialog(null);
    setDialogError("");
    setForm({});
  };
  const dismiss = () => {
    if (busy || secret) return;
    if (editorDirty) return setDiscard(true);
    close();
    if (
      dialog &&
      ["association", "members", "remove-member", "add-member"].includes(
        dialog.kind,
      )
    )
      reload();
  };
  const change = (key: string, value: string) =>
    setForm((f) => ({ ...f, [key]: value }));
  const mutate = async (
    action: () => Promise<any>,
    after?: (r: any) => void,
  ) => {
    if (busy) return;
    setBusy(true);
    setDialogNotice("");
    setDialogError("");
    setNotice("");
    try {
      const r = await action();
      if (after) after(r);
      else {
        close();
        reload();
        setNotice("已保存");
      }
    } catch (e) {
      setDialogError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const field = (
    label: string,
    key: string,
    type = "text",
    required = true,
  ) => (
    <FieldLabel label={label}>
      <Input
        type={type}
        autoComplete={type === "password" ? "new-password" : "off"}
        required={required}
        minLength={type === "password" ? 8 : undefined}
        placeholder={
          key === "password"
            ? "至少 8 位"
            : key === "name"
              ? dialog?.kind === "user"
                ? "输入用户名"
                : dialog?.kind === "group"
                  ? "输入组名"
                  : dialog?.kind === "key"
                    ? "输入用途说明"
                    : "输入策略名称"
              : key === "members"
                ? "选择用户，支持多个"
                : undefined
        }
        value={form[key] || ""}
        onChange={(e) => change(key, e.target.value)}
        disabled={busy}
      />
    </FieldLabel>
  );
  const action = (text: string, onClick: () => void, disabled = false) => (
    <Button
      type="button"
      variant="ghost"
      className={
        "mina-inline" +
        (/^(移除|删除|停用|撤销)/.test(text) ? " v2-danger-text" : "")
      }
      disabled={disabled}
      onClick={onClick}
    >
      {text}
    </Button>
  );
  const isAccess = accessNavigation.some((item) => item.area === area);
  const visibleTabs = isAccess ? availableAccessNavigation() : [];
  // A direct URL can point at a tab hidden by permissions. Render the API
  // response outside Tabs so a denied request still has a visible error.
  const hasActiveTab = visibleTabs.some((item) => item.area === area);
  const visibleRows = rows.filter((row) =>
    String(row.name || row.accessKey || row)
      .toLocaleLowerCase()
      .includes(filter.trim().toLocaleLowerCase()),
  );
  const recordActions = (
    name: string,
    children: React.ReactElement<{ children: React.ReactNode }>,
  ) => {
    const [primary, ...rest] = React.Children.toArray(children.props.children);
    return (
      <>
        <div className="v2-actions v2-record-desktop-actions">{children}</div>
        <div className="v2-record-mobile-actions">
          {primary}
          {rest.length > 0 && (
            <WorkspacePopover
              className="v2-record-menu"
              label={"管理 " + name}
              trigger="更多"
            >
              {rest}
            </WorkspacePopover>
          )}
        </div>
      </>
    );
  };
  const table = (
    heads: string[],
    data: React.ReactNode,
    widths?: Array<string | number | undefined>,
    memberTable = false,
  ) => (
    <div className="v2-table-wrap">
      <table
        className={
          memberTable
            ? "v2-table v2-member-table"
            : "v2-table" + (isAccess ? " v2-management-records" : "")
        }
        role="table"
        style={
          {
            "--v2-record-meta": Math.max(1, heads.length - 2),
          } as React.CSSProperties
        }
      >
        <colgroup>
          {heads.map((h, i) => (
            <col key={h} style={{ width: widths?.[i] }} />
          ))}
        </colgroup>
        <thead>
          <tr>
            {heads.map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{data}</tbody>
      </table>
    </div>
  );

  const create =
    area === "users" && can("admin:CreateUser")
      ? ["创建用户", "user"]
      : area === "groups" && can("admin:AddUserToGroup")
        ? ["创建组", "group"]
        : area === "keys" && can("admin:CreateServiceAccount")
          ? ["生成密钥", "key"]
          : area === "policies" && can("admin:CreatePolicy")
            ? ["创建策略", "policy"]
            : null;
  const submit = () => {
    if (!dialog) return;
    const d = dialog,
      i = d.item,
      n = encodeURIComponent(typeof i === "string" ? i : i?.name || "");
    if (d.kind === "user")
      return mutate(() =>
        manage("/users", "POST", { name: form.name, password: form.password }),
      );
    if (d.kind === "group" && members.length)
      return mutate(() =>
        manage("/groups", "POST", {
          name: form.name,
          members,
        }),
      );
    if (d.kind === "key")
      return mutate(
        () =>
          manage("/keys", "POST", {
            name: form.name,
            description: form.description || "",
          }),
        (r) => {
          setSecret(r);
          setDialog({ kind: "secret", title: "访问密钥已创建" });
          setRows((a) => [
            ...a,
            { accessKey: r.accessKey, name: form.name, accountStatus: "on" },
          ]);
        },
      );
    if (d.kind === "association") return;
    if (d.kind === "policy") {
      if (policyReadonly(i) || !form.name) return;
      if (!i && (builtIn.has(form.name) || rows.includes(form.name)))
        return setDialogError("策略名称已存在，请使用其他名称。");
      let body;
      try {
        body = JSON.parse(form.json);
        if (!body || Array.isArray(body) || typeof body !== "object")
          throw Error();
      } catch {
        setDialogError("JSON 格式不正确，请检查后重试。");
        return;
      }
      return mutate(() =>
        manage("/policies/" + encodeURIComponent(form.name), "PUT", body),
      );
    }
    if (d.kind === "add-member")
      return mutate(
        () =>
          manage("/groups/" + n, "PUT", { member: form.member, remove: false }),
        async () => {
          const next = [...members, form.member];
          setMembers(next);
          setDialog({
            kind: "members",
            title: i.name,
            item: { ...i, members: next },
          });
          setDialogNotice("已添加成员");
          setForm({});
        },
      );
    if (d.kind === "remove-member" && members.includes(form.member))
      return mutate(
        () =>
          manage("/groups/" + n, "PUT", { member: form.member, remove: true }),
        () => {
          const next = members.filter((m) => m !== form.member);
          setMembers(next);
          setDialogNotice("已移除成员");
          setDialog({
            kind: "members",
            title: i.name,
            item: { ...i, members: next },
          });
          setForm({});
        },
      );
    if (d.kind === "version")
      return mutate(
        () =>
          manage(
            "/buckets/" + encodeURIComponent(name) + "/versioning",
            "PUT",
            {
              status: form.status,
            },
          ),
        () => {
          setVersion(form.status);
          close();
          setNotice("版本控制已更新");
        },
      );
    if (d.kind === "remove-policy")
      return mutate(() =>
        manage("/buckets/" + encodeURIComponent(name) + "/policy", "DELETE"),
      );
    if (d.kind === "bucket-policy" && form.json?.trim()) {
      try {
        if (form.json) JSON.parse(form.json);
      } catch {
        setDialogError("JSON 格式不正确，请检查后重试。");
        return;
      }
      return mutate(() =>
        manage("/buckets/" + encodeURIComponent(name) + "/policy", "PUT", {
          policy: form.json,
        }),
      );
    }
  };
  const confirm = (
    title: string,
    description: string,
    path: string,
    method: string,
    body?: unknown,
  ) =>
    open({ kind: "confirm", title, description, item: { path, method, body } });
  const checkDraft = (mode: "save" | "preview" | "format") => {
    try {
      const parsed = JSON.parse(policy);
      if (!parsed || Array.isArray(parsed) || typeof parsed !== "object")
        throw Error();
      const json = JSON.stringify(parsed, null, 2);
      setPolicyError("");
      if (mode === "format") return setPolicy(json);
      if (mode === "preview")
        return open({ kind: "preview-policy", title: "预览 JSON" }, { json });
      return open(
        {
          kind: "bucket-policy",
          title: "保存访问策略",
          description: name + " · 请核对资源与权限。",
        },
        { json },
      );
    } catch {
      setPolicyError("策略必须是有效的 JSON 对象。请检查后重试。");
    }
  };
  const destructive =
    dialog &&
    (["remove-member", "remove-policy"].includes(dialog.kind) ||
      (dialog.kind === "confirm" && /^(删除|撤销|停用)/.test(dialog.title)));
  const footer =
    dialog?.kind === "secret" ? (
      <Button
        variant="primary"
        onClick={() => {
          setSecret(null);
          close();
        }}
      >
        已保存，关闭
      </Button>
    ) : ["members", "association", "preview-policy"].includes(
        dialog?.kind || "",
      ) ||
      (dialog?.kind === "policy" && policyReadonly(dialog.item)) ? (
      <Button variant="primary" disabled={busy} onClick={dismiss}>
        关闭
      </Button>
    ) : (
      <>
        <Button disabled={busy} onClick={dismiss}>
          取消
        </Button>
        <Button
          type="submit"
          form="v2-management-form"
          variant={destructive ? "secondary" : "primary"}
          data-tone={destructive ? "danger" : undefined}
          disabled={
            busy ||
            (dialog?.kind === "policy" &&
              (policyReadonly(dialog.item) || !form.json?.trim())) ||
            (dialog?.kind === "group" && !members.length)
          }
        >
          {busy
            ? "正在保存…"
            : dialog?.kind === "remove-policy"
              ? "确认移除"
              : dialog?.kind === "user"
                ? "创建用户"
                : dialog?.kind === "group"
                  ? "创建组"
                  : dialog?.kind === "key"
                    ? "生成密钥"
                    : dialog?.kind === "policy"
                      ? "保存策略"
                      : dialog?.kind === "add-member"
                        ? "添加成员"
                        : dialog?.kind === "remove-member"
                          ? "移除成员"
                          : dialog?.kind === "version"
                            ? form.status === "Enabled"
                              ? version === "Suspended"
                                ? "恢复版本控制"
                                : "启用版本控制"
                              : "暂停版本控制"
                            : "保存"}
        </Button>
      </>
    );
  const refreshAction = (
    <Button className="v2-refresh" onClick={reload} disabled={loading || busy}>
      刷新
    </Button>
  );
  const actions = (
    <>
      {area === "buckets" && name ? (
        <Button
          onClick={() => {
            navigate("/browser/" + encodeURIComponent(name));
          }}
        >
          浏览对象
        </Button>
      ) : (
        refreshAction
      )}
      {create && (
        <Button
          variant="primary"
          className="v2-access-create"
          onClick={() =>
            open(
              { kind: create[1], title: create[0] },
              create[1] === "policy"
                ? {
                    json: JSON.stringify(
                      { Version: "2012-10-17", Statement: [] },
                      null,
                      2,
                    ),
                  }
                : {},
            )
          }
        >
          {create[0]}
        </Button>
      )}
    </>
  );
  const contents = (
    <>
      {isAccess && !error && (
        <div className="v2-toolbar v2-record-filter">
          <SearchInput
            aria-label={"筛选" + areas[area][0]}
            placeholder={"筛选" + areas[area][0]}
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          />
          {refreshAction}
        </div>
      )}
      {notice && (
        <p className="v2-notice" role="status">
          {notice}
        </p>
      )}
      {loading ? (
        <State title="正在加载…">请稍候。</State>
      ) : error ? (
        <State
          title={denied ? "没有访问权限" : "无法加载内容"}
          error
          action={!denied && <Button onClick={reload}>重试</Button>}
        >
          {denied
            ? "当前账户无权访问此管理功能。请联系管理员检查权限。"
            : error}
        </State>
      ) : (
        <>
          {area === "users" &&
            table(
              ["用户名", "状态", "策略", "来源", "操作"],
              visibleRows.map((u) => (
                <tr key={u.name}>
                  <td>{u.name}</td>
                  <td>{status(u.status)}</td>
                  <td>{u.policy || "未分配"}</td>
                  <td>{u.auth?.type === "ldap" ? "LDAP" : "本地"}</td>
                  <td>
                    {recordActions(
                      u.name,
                      <>
                        {action(
                          "管理策略",
                          () =>
                            open({
                              kind: "association",
                              title: "管理策略 · " + u.name,
                              item: u,
                            }),
                          !can("admin:AttachUserOrGroupPolicy"),
                        )}
                        {action(
                          u.status === "enabled" ? "停用" : "启用",
                          () =>
                            confirm(
                              (u.status === "enabled" ? "停用 " : "启用 ") +
                                u.name +
                                "？",
                              "此操作将改变 " + u.name + " 的访问状态。",
                              "/users/" + encodeURIComponent(u.name),
                              "PUT",
                              {
                                status:
                                  u.status === "enabled"
                                    ? "disabled"
                                    : "enabled",
                              },
                            ),
                          u.auth?.type === "ldap" ||
                            !can(
                              u.status === "enabled"
                                ? "admin:DisableUser"
                                : "admin:EnableUser",
                            ),
                        )}
                        {action(
                          "删除",
                          () =>
                            confirm(
                              "删除用户 " + u.name + "？",
                              "删除后，" +
                                u.name +
                                " 将无法登录。此操作无法撤销。",
                              "/users/" + encodeURIComponent(u.name),
                              "DELETE",
                            ),
                          !can("admin:DeleteUser"),
                        )}
                      </>,
                    )}
                  </td>
                </tr>
              )),
              [undefined, 144, 200, 136, 312],
            )}
          {area === "groups" &&
            table(
              ["组名", "状态", "成员", "策略", "操作"],
              visibleRows.map((g) => (
                <tr key={g.name}>
                  <td>{g.name}</td>
                  <td>{status(g.status)}</td>
                  <td>{g.members?.join(" · ") || "无"}</td>
                  <td>
                    {action(
                      g.policy || "未分配",
                      () =>
                        open({
                          kind: "association",
                          title: "管理组策略",
                          item: { ...g, group: true },
                        }),
                      !can("admin:AttachUserOrGroupPolicy"),
                    )}
                  </td>
                  <td>
                    {recordActions(
                      g.name,
                      <>
                        {action("管理成员", () =>
                          open({
                            kind: "members",
                            title: "用户组 · " + g.name,
                            item: g,
                          }),
                        )}
                        {action(
                          g.status === "enabled" ? "停用组" : "启用组",
                          () =>
                            confirm(
                              (g.status === "enabled" ? "停用 " : "启用 ") +
                                g.name +
                                "？",
                              "更改组状态将影响该组成员获得的权限。",
                              "/groups/" + encodeURIComponent(g.name),
                              "PUT",
                              {
                                status:
                                  g.status === "enabled"
                                    ? "disabled"
                                    : "enabled",
                              },
                            ),
                          !can(
                            g.status === "enabled"
                              ? "admin:DisableGroup"
                              : "admin:EnableGroup",
                          ),
                        )}
                      </>,
                    )}
                  </td>
                </tr>
              )),
              [undefined, 120, 320, 192, 248],
            )}
          {area === "policies" && (
            <>
              {table(
                ["策略名", "来源", "操作"],
                visibleRows.map((p) => (
                  <tr key={p}>
                    <td>{p}</td>
                    <td>{builtIn.has(p) ? "内置" : "自定义"}</td>
                    <td>
                      {recordActions(
                        p,
                        <>
                          {action(
                            policyReadonly(p) ? "查看 JSON" : "编辑 JSON",
                            () =>
                              open({
                                kind: "policy",
                                title: builtIn.has(p) ? "查看策略" : "编辑策略",
                                item: p,
                              }),
                          )}
                          {!builtIn.has(p) &&
                            action(
                              "删除",
                              () =>
                                confirm(
                                  "删除 " + p + "？",
                                  "确认删除 " +
                                    p +
                                    "？请先确认没有用户或组依赖此策略。",
                                  "/policies/" + encodeURIComponent(p),
                                  "DELETE",
                                ),
                              !can("admin:DeletePolicy"),
                            )}
                        </>,
                      )}
                    </td>
                  </tr>
                )),
                [undefined, 200, 280],
              )}
              <p className="v2-table-caption">
                <span>
                  内置策略只读；自定义策略的资源 ARN 与动作请在保存前核对。
                </span>
              </p>
            </>
          )}
          {area === "keys" && (
            <>
              {table(
                ["名称", "状态", "到期时间", "操作"],
                visibleRows.map((k) => (
                  <tr key={k.accessKey}>
                    <td>{k.name || k.accessKey}</td>
                    <td>{status(k.accountStatus)}</td>
                    <td>
                      {!k.expiration || k.expiration.startsWith("0001")
                        ? "未设置"
                        : new Date(k.expiration).toLocaleDateString("sv-SE")}
                    </td>
                    <td>
                      {recordActions(
                        k.name || k.accessKey,
                        <>
                          {action(
                            "撤销",
                            () =>
                              confirm(
                                "撤销 " + (k.name || k.accessKey) + "？",
                                "撤销 " +
                                  (k.name || k.accessKey) +
                                  " 后，使用此密钥的客户端将无法继续访问。",
                                "/keys/" + encodeURIComponent(k.accessKey),
                                "DELETE",
                              ),
                            !can("admin:RemoveServiceAccount"),
                          )}
                        </>,
                      )}
                    </td>
                  </tr>
                )),
                [undefined, 160, 240, 200],
              )}
              <p className="v2-table-caption">秘密值仅在创建成功时显示一次。</p>
            </>
          )}
          {["users", "groups"].includes(area) && (
            <p className="v2-table-caption">
              {visibleRows.length} 个{area === "users" ? "用户" : "用户组"}
            </p>
          )}
          {isAccess && filter.trim() && !visibleRows.length ? (
            <State title="没有匹配的条目">尝试其他名称。</State>
          ) : (
            isAccess &&
            !rows.length && (
              <State
                title={
                  area === "keys"
                    ? "尚未创建访问密钥"
                    : area === "users"
                      ? "暂无用户"
                      : area === "groups"
                        ? "暂无用户组"
                        : "暂无策略"
                }
              >
                创建后将在此处显示。
              </State>
            )
          )}
          {area === "config" && (
            <div className="v2-split">
              <div className="v2-subnav">
                {Object.entries(configNames).map(([key, label]) => (
                  <Button
                    key={key}
                    aria-current={(name || "api") === key ? "page" : undefined}
                    onClick={() => go("config", key)}
                  >
                    {key}
                    <small>{label}</small>
                  </Button>
                ))}
              </div>
              <div>
                <h2>{info.subSys || name || "api"}</h2>
                <div style={{ height: 24 }} />
                {table(
                  ["字段", "说明"],
                  (info.keysHelp || []).map((k: any) => (
                    <tr key={k.key}>
                      <td>{k.key}</td>
                      <td>
                        {(
                          {
                            requests_max: "最大并发请求数",
                            cluster_deadline: "集群请求等待时间",
                          } as Record<string, string>
                        )[k.key] || k.description}
                      </td>
                    </tr>
                  )),
                  [280, undefined],
                )}
                <p className="v2-table-caption">
                  此处仅提供字段目录，不回显密码、令牌或当前配置值。
                </p>
              </div>
            </div>
          )}
          {area === "buckets" &&
            !name &&
            table(
              ["存储桶", "访问权限", "操作"],
              rows.map((b) => (
                <tr key={b.name}>
                  <td>{b.name}</td>
                  <td>{b.access === "PRIVATE" ? "私有" : b.access || "—"}</td>
                  <td>{action("查看配置", () => go("buckets", b.name))}</td>
                </tr>
              )),
            )}
          {area === "buckets" && name && (
            <>
              <Tabs
                value={tab}
                label="存储桶配置"
                onValueChange={setTab}
                items={[
                  {
                    value: "policy",
                    label: "访问策略",
                    content: (
                      <div className="v2-management-flow">
                        <h2 id="bucket-policy-section">匿名访问策略</h2>
                        <p className="v2-muted">
                          {savedPolicy
                            ? "已设置匿名访问策略。"
                            : "当前不允许匿名访问。"}
                          保存前核对 JSON 中的资源与动作。
                        </p>
                        <div className="v2-bucket-policy-field">
                          <FieldLabel label="策略 JSON">
                            <JsonEditor
                              className="v2-code"
                              rows={8}
                              spellCheck={false}
                              value={policy}
                              placeholder={
                                '{ "Version": "2012-10-17", "Statement": [] }'
                              }
                              onChange={(e) => {
                                setPolicy(e.target.value);
                                setPolicyError("");
                              }}
                              readOnly={!can("s3:PutBucketPolicy", name)}
                            />
                          </FieldLabel>
                        </div>
                        {policyError && (
                          <p role="alert" className="v2-alert">
                            {policyError}
                          </p>
                        )}
                        {policy !== savedPolicy && (
                          <p className="v2-muted">草稿尚未保存</p>
                        )}
                        <div className="v2-actions">
                          <Button
                            disabled={!policy.trim()}
                            onClick={() => checkDraft("preview")}
                          >
                            预览 JSON
                          </Button>
                          <Button
                            disabled={
                              !policy.trim() || !can("s3:PutBucketPolicy", name)
                            }
                            onClick={() => checkDraft("format")}
                          >
                            格式化
                          </Button>
                          <Button
                            variant="primary"
                            disabled={
                              !policy.trim() ||
                              policy === savedPolicy ||
                              !can("s3:PutBucketPolicy", name)
                            }
                            onClick={() => checkDraft("save")}
                          >
                            保存桶策略
                          </Button>
                          {savedPolicy && (
                            <Button
                              className="v2-danger-outline"
                              disabled={!can("s3:DeleteBucketPolicy", name)}
                              onClick={() =>
                                open({
                                  kind: "remove-policy",
                                  title: "移除访问策略",
                                  description:
                                    "将移除 " +
                                    name +
                                    " 已保存的访问策略并丢弃草稿。此操作无法撤销。",
                                })
                              }
                            >
                              移除策略
                            </Button>
                          )}
                        </div>
                      </div>
                    ),
                  },
                  {
                    value: "version",
                    label: "版本控制",
                    content: (
                      <div className="v2-management-flow">
                        <h2 id="bucket-version-section">版本控制</h2>
                        <dl className="v2-data">
                          <dt>当前状态</dt>
                          <dd>
                            {version === "Enabled"
                              ? "已启用"
                              : version === "Suspended"
                                ? "已暂停"
                                : "未启用"}
                          </dd>
                        </dl>
                        <div className="v2-actions v2-version-actions">
                          <Button
                            disabled={!can("s3:PutBucketVersioning", name)}
                            onClick={() =>
                              open(
                                { kind: "version", title: "版本控制" },
                                {
                                  status:
                                    version === "Enabled"
                                      ? "Suspended"
                                      : "Enabled",
                                },
                              )
                            }
                          >
                            {version === "Enabled"
                              ? "暂停版本控制"
                              : version === "Suspended"
                                ? "恢复版本控制"
                                : "启用版本控制"}
                          </Button>
                          <p className="v2-muted">
                            暂停不会删除历史版本。恢复后，新写入的对象将继续保留版本。
                          </p>
                        </div>
                      </div>
                    ),
                  },
                ]}
              />
            </>
          )}
        </>
      )}
      {(discard || blocker.state === "blocked") && (
        <ConfirmDialog
          open
          title="放弃未保存的内容？"
          description={
            secret
              ? "离开后将无法再次查看密钥。"
              : "离开后，尚未保存的修改将丢失。"
          }
          tone="danger"
          confirmLabel="确认放弃"
          cancelLabel="继续编辑"
          onOpenChange={(value) => {
            if (value) return;
            if (!leaving.current && blocker.state === "blocked")
              blocker.reset();
            leaving.current = false;
            setDiscard(false);
          }}
          onConfirm={() => {
            if (blocker.state === "blocked") {
              leaving.current = true;
              blocker.proceed();
            } else close();
          }}
        />
      )}
      {dialog?.kind === "confirm" ? (
        <ConfirmDialog
          open
          title={dialog.title}
          description={dialog.description}
          confirmLabel={
            "确认" + (dialog.title.match(/^(删除|撤销|停用|启用)/)?.[0] ?? "")
          }
          cancelLabel="取消"
          tone={destructive ? "danger" : "default"}
          onOpenChange={(v) => {
            if (!v) close();
          }}
          onConfirm={async () => {
            const { path, method, body } = dialog.item;
            try {
              await manage(path, method, body);
              reload();
              setNotice("已保存");
            } catch (error) {
              throw new Error(errorMessage(error));
            }
          }}
        />
      ) : (
        dialog && (
          <Modal
            explicitClose={dialog.kind === "secret"}
            title={
              dialog.kind === "user"
                ? "创建本地用户"
                : dialog.kind === "group"
                  ? "创建用户组"
                  : dialog.kind === "key"
                    ? "生成访问密钥"
                    : dialog.kind === "association"
                      ? dialog.item?.group
                        ? "管理组策略"
                        : "管理用户策略"
                      : dialog.kind === "members"
                        ? dialog.item.name
                        : dialog.kind === "policy"
                          ? builtIn.has(dialog.item)
                            ? "查看内置策略"
                            : dialog.item
                              ? policyReadonly(dialog.item)
                                ? "查看策略"
                                : "编辑策略"
                              : "创建策略"
                          : dialog.kind === "version"
                            ? "版本控制"
                            : dialog.title
            }
            description={
              dialog.kind === "user"
                ? "创建后可在用户列表中分配策略。"
                : dialog.kind === "group"
                  ? "通过用户组统一管理成员权限。"
                  : dialog.kind === "key"
                    ? "密钥继承当前账户权限。"
                    : dialog.kind === "secret"
                      ? "请保存以下信息，秘密值仅显示一次。"
                      : dialog.kind === "association"
                        ? (dialog.item?.group
                            ? "当前用户组 · "
                            : "当前用户 · ") + dialog.item.name
                        : dialog.kind === "members"
                          ? (dialog.item.status === "enabled"
                              ? "已启用"
                              : "已停用") +
                            " · 策略 " +
                            (dialog.item.policy || "未分配")
                          : ["add-member", "remove-member"].includes(
                                dialog.kind,
                              )
                            ? "用户组 · " + dialog.item.name
                            : dialog.kind === "policy"
                              ? builtIn.has(dialog.item)
                                ? dialog.item + " · 内置策略不可编辑"
                                : "保存前核对资源 ARN 与动作。"
                              : dialog.kind === "version"
                                ? "存储桶 · " + name
                                : dialog.description
            }
            onClose={dismiss}
            busy={busy}
            footer={footer}
          >
            {dialogNotice && (
              <p className="v2-notice" role="status">
                {dialogNotice}
              </p>
            )}
            {dialogError && (
              <div className="v2-alert" role="alert">
                {dialogError}
              </div>
            )}
            <Form
              id="v2-management-form"
              onSubmit={(e) => {
                e.preventDefault();
                submit();
              }}
            >
              {dialog.kind === "user" && (
                <>
                  {field("用户名", "name")}
                  {field("初始密码", "password", "password")}
                </>
              )}
              {dialog.kind === "group" && (
                <>
                  {field("组名", "name")}
                  <FieldLabel
                    label={
                      "搜索用户（至少 1 人，已选 " + members.length + " 人）"
                    }
                  >
                    <SearchInput
                      value={memberFilter}
                      placeholder="搜索用户"
                      onChange={(e) => setMemberFilter(e.target.value)}
                    />
                  </FieldLabel>
                  <div
                    className="v2-member-options"
                    role="group"
                    aria-label="选择组成员"
                  >
                    {options
                      .filter((u) =>
                        u
                          .toLowerCase()
                          .includes(memberFilter.trim().toLowerCase()),
                      )
                      .map((u) => (
                        <label key={u} className="v2-check">
                          <Checkbox
                            disabled={busy}
                            checked={members.includes(u)}
                            onChange={(e) =>
                              setMembers(
                                e.target.checked
                                  ? [...members, u]
                                  : members.filter((v) => v !== u),
                              )
                            }
                          />
                          {u}
                        </label>
                      ))}
                    {!options.some((u) =>
                      u
                        .toLowerCase()
                        .includes(memberFilter.trim().toLowerCase()),
                    ) && <span className="v2-muted">没有可选用户</span>}
                  </div>
                </>
              )}
              {dialog.kind === "key" && (
                <>
                  {field("名称", "name")}
                  <p className="v2-muted">
                    创建成功后，请立即保存秘密值；关闭后无法再次查看。
                  </p>
                </>
              )}
              {dialog.kind === "secret" && secret && (
                <>
                  {(["Access Key", "Secret Key"] as const).map((key) => {
                    const value =
                      key === "Access Key"
                        ? secret.accessKey
                        : secret.secretKey;
                    return (
                      <div key={key} className="v2-secret-field">
                        <FieldLabel label={key}>
                          <Input
                            readOnly
                            value={value}
                            onFocus={(e) => e.currentTarget.select()}
                          />
                        </FieldLabel>
                        <Button
                          type="button"
                          aria-label={"复制 " + key}
                          onClick={async () => {
                            const id = epoch.current;
                            let result = "已复制";
                            try {
                              await navigator.clipboard.writeText(value);
                            } catch {
                              result = "复制失败，请选择后手动复制";
                            }
                            if (id === epoch.current)
                              setCopyStatus((v) => ({ ...v, [key]: result }));
                          }}
                        >
                          复制
                        </Button>
                        {copyStatus[key] && (
                          <small role="status">
                            {key} · {copyStatus[key]}
                          </small>
                        )}
                      </div>
                    );
                  })}
                  <p className="v2-muted">
                    关闭后无法再次查看秘密值，请妥善保管。
                  </p>
                </>
              )}
              {dialog.kind === "association" && (
                <>
                  <p className="v2-muted">
                    当前关联 · {associations.join("、") || "未分配"}
                    。附加或撤销立即生效。
                  </p>
                  <FieldLabel label="策略">
                    <Select
                      required
                      value={form.policy || ""}
                      disabled={busy}
                      label="策略"
                      options={options.map((v) => ({ label: v, value: v }))}
                      placeholder="选择策略"
                      onValueChange={(v) => change("policy", v)}
                    />
                  </FieldLabel>
                  <div className="v2-actions">
                    {[false, true].map((remove) => (
                      <Button
                        key={String(remove)}
                        type="button"
                        disabled={
                          busy ||
                          !form.policy ||
                          associations.includes(form.policy) !== remove
                        }
                        onClick={() =>
                          mutate(
                            () =>
                              manage("/associations", "POST", {
                                policy: form.policy,
                                [dialog.item.group ? "group" : "user"]:
                                  dialog.item.name,
                                remove,
                              }),
                            () => {
                              setAssociations((a) =>
                                remove
                                  ? a.filter((x) => x !== form.policy)
                                  : [...a, form.policy],
                              );
                              setDialogNotice(
                                remove ? "已撤销关联" : "已附加策略",
                              );
                            },
                          )
                        }
                      >
                        {remove ? "撤销关联" : "附加策略"}
                      </Button>
                    ))}
                  </div>
                </>
              )}
              {dialog.kind === "policy" && (
                <>
                  {!dialog.item ? field("名称", "name") : <p>{dialog.item}</p>}
                  <>
                    <JsonEditor
                      className="v2-code"
                      style={{ height: 220 }}
                      aria-label="策略 JSON"
                      required
                      readOnly={
                        busy ||
                        policyReadonly(dialog.item) ||
                        (!!dialog.item && !originalJson)
                      }
                      value={form.json || ""}
                      onChange={(e) => change("json", e.target.value)}
                    />
                    {!policyReadonly(dialog.item) && (
                      <Button
                        type="button"
                        disabled={!form.json || busy}
                        onClick={() => {
                          try {
                            change(
                              "json",
                              JSON.stringify(JSON.parse(form.json), null, 2),
                            );
                            setDialogError("");
                          } catch {
                            setDialogError("JSON 格式不正确，请检查后重试。");
                          }
                        }}
                      >
                        格式化
                      </Button>
                    )}
                  </>
                </>
              )}
              {dialog.kind === "members" && (
                <>
                  {table(
                    ["用户名", "来源", "状态", "操作"],
                    members.map((m) => (
                      <tr key={m}>
                        <td>{m}</td>
                        <td>本地用户</td>
                        <td>已加入</td>
                        <td>
                          {action(
                            "移除",
                            () =>
                              open(
                                {
                                  kind: "remove-member",
                                  title: "移除组成员",
                                  item: { ...dialog.item, members },
                                },
                                { member: m },
                              ),
                            !can("admin:RemoveUserFromGroup"),
                          )}
                        </td>
                      </tr>
                    )),
                    undefined,
                    true,
                  )}
                  {!members.length && (
                    <p className="v2-muted">此组暂无成员。</p>
                  )}
                  <div className="v2-actions">
                    <Button
                      type="button"
                      disabled={!can("admin:AddUserToGroup")}
                      onClick={() =>
                        open({
                          kind: "add-member",
                          title: "添加组成员",
                          item: { ...dialog.item, members },
                        })
                      }
                    >
                      添加成员
                    </Button>
                    <Button
                      type="button"
                      disabled={
                        !can(
                          dialog.item.status === "enabled"
                            ? "admin:DisableGroup"
                            : "admin:EnableGroup",
                        )
                      }
                      onClick={() =>
                        confirm(
                          (dialog.item.status === "enabled"
                            ? "停用 "
                            : "启用 ") +
                            dialog.item.name +
                            "？",
                          "更改组状态将影响该组成员获得的权限。",
                          "/groups/" + encodeURIComponent(dialog.item.name),
                          "PUT",
                          {
                            status:
                              dialog.item.status === "enabled"
                                ? "disabled"
                                : "enabled",
                          },
                        )
                      }
                    >
                      {dialog.item.status === "enabled" ? "停用组" : "启用组"}
                    </Button>
                  </div>
                </>
              )}
              {dialog.kind === "remove-member" && (
                <>
                  <FieldLabel label="成员">
                    <Input readOnly value={form.member} />
                  </FieldLabel>
                  <p className="v2-muted">移除成员不会删除用户账户。</p>
                </>
              )}
              {dialog.kind === "add-member" && (
                <FieldLabel label="成员">
                  <Select
                    required
                    value={form.member || ""}
                    label="成员"
                    options={options.map((v) => ({ label: v, value: v }))}
                    placeholder="选择用户"
                    onValueChange={(v) => change("member", v)}
                  />
                </FieldLabel>
              )}
              {dialog.kind === "version" && (
                <>
                  <FieldLabel label="当前状态">
                    <Input
                      readOnly
                      value={
                        version === "Enabled"
                          ? "已启用"
                          : version === "Suspended"
                            ? "已暂停"
                            : "未启用"
                      }
                    />
                  </FieldLabel>
                  <p className="v2-muted">
                    {version === "Suspended"
                      ? "恢复后，新写入的对象将继续保留版本。"
                      : version
                        ? "暂停不会删除历史版本。实际可用性由服务端权限决定。"
                        : "启用后保存对象历史版本。实际可用性由服务端权限决定。"}
                  </p>
                </>
              )}
              {dialog.kind === "preview-policy" && (
                <pre className="v2-code">{form.json}</pre>
              )}
              {dialog.kind === "bucket-policy" && (
                <pre className="v2-code">{form.json || "无匿名访问策略"}</pre>
              )}
            </Form>
          </Modal>
        )
      )}
    </>
  );
  return (
    <main
      className={
        "v2-page v2-management v2-management-" +
        area +
        (area === "config" ? " mina-page" : "")
      }
      aria-label="MinaIO 管理工作区"
    >
      {area === "config" ? (
        <SystemManagementHeader
          active={area}
          description={areas[area][1]}
          actions={actions}
        >
          {contents}
        </SystemManagementHeader>
      ) : (
        <>
          <PageHeader
            title={
              area === "buckets" && name
                ? name
                : areas[area]?.[0] || "管理工作区"
            }
            description={
              area === "buckets" && name
                ? "存储桶配置 · " +
                  (savedPolicy ? "已设置访问策略" : "当前访问权限为私有")
                : areas[area]?.[1]
            }
            actions={actions}
          />
          {hasActiveTab ? (
            <Tabs
              value={area}
              label="访问管理"
              onValueChange={(target) => {
                if (target !== area) go(target);
              }}
              items={visibleTabs.map(({ area: target, label }) => ({
                value: target,
                label: target === "groups" ? "组" : label,
                content: target === area ? contents : null,
              }))}
            />
          ) : (
            contents
          )}
        </>
      )}
    </main>
  );
}
