// SPDX-License-Identifier: AGPL-3.0-or-later
import React, { useEffect, useId, useState } from "react";
import { Button, ListRow, Loading, SearchInput } from "@eacsu/mina-ui";
import { useNavigate } from "react-router-dom";
import { Database, ArrowRight } from "lucide-react";
import { api } from "../api";
import { availableAccessNavigation } from "./accessNavigation";
import { hasPermission } from "../common/SecureComponent";
import { IAM_SCOPES } from "../common/SecureComponent/permissions";
import { objectBrowserPath } from "./objectListing";
import { Modal, errorMessage } from "./V2";

export default function CommandBar({ browserOnly }: { browserOnly: boolean }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const [names, setNames] = useState<string[]>();
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const id = useId();
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (
        event.key.toLowerCase() !== "k" ||
        !(event.ctrlKey || event.metaKey) ||
        event.defaultPrevented
      )
        return;
      if (
        !open &&
        document.querySelector(
          '[role="dialog"],[role="alertdialog"],.v2-workspace-appearance',
        )
      )
        return;
      event.preventDefault();
      setOpen(!open);
      setQuery("");
      setIndex(0);
      setError("");
      setNames(undefined);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    let active = true;
    api.buckets
      .listBuckets()
      .then((res) => {
        if (active)
          setNames(
            (res.data.buckets ?? []).flatMap((bucket) =>
              bucket.name ? [bucket.name] : [],
            ),
          );
      })
      .catch((e) => {
        if (active) setError(errorMessage(e));
      });
    return () => {
      active = false;
    };
  }, [open]);
  useEffect(() => {
    if (open)
      document
        .getElementById(id + "-" + index)
        ?.scrollIntoView({ block: "nearest" });
  }, [id, open, index]);
  if (!open) return null;
  const pages = [{ label: "存储桶", path: "/browser" }];
  if (!browserOnly) {
    if (hasPermission("*", [IAM_SCOPES.ADMIN_SERVER_INFO]))
      pages.push({ label: "系统概览", path: "/manage/overview" });
    pages.push(
      ...availableAccessNavigation().map(({ area, label }) => ({
        label,
        path: "/manage/" + area,
      })),
      { label: "许可证", path: "/license" },
    );
  }
  const rows = pages
    .concat(
      (names ?? []).map((label) => ({ label, path: objectBrowserPath(label) })),
    )
    .filter((r) =>
      r.label.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
    );
  function go(path: string) {
    setOpen(false);
    navigate(path);
  }
  return (
    <Modal title="快速跳转" onClose={() => setOpen(false)}>
      <div className="mina-command">
        <SearchInput
          autoFocus
          role="combobox"
          aria-expanded
          aria-autocomplete="list"
          aria-controls={id}
          aria-activedescendant={rows.length ? id + "-" + index : undefined}
          aria-label="搜索页面或存储桶"
          placeholder="搜索页面或存储桶"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setIndex(0);
          }}
          onKeyDown={(e) => {
            if (!rows.length || e.nativeEvent.isComposing) return;
            if (e.key === "Enter" && rows[index]) go(rows[index].path);
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              setIndex(
                (index + (e.key === "ArrowUp" ? -1 : 1) + rows.length) %
                  rows.length,
              );
            }
          }}
        />
        <div id={id} role="listbox" aria-label="搜索结果">
          {rows.map(({ path, label }, i) => (
            <ListRow key={path}>
              <Button
                id={id + "-" + i}
                role="option"
                aria-selected={index === i}
                selected={index === i}
                tabIndex={-1}
                variant="ghost"
                onClick={() => go(path)}
              >
                {path.startsWith("/browser/") ? (
                  <Database size={16} />
                ) : (
                  <ArrowRight size={16} />
                )}
                {label}
              </Button>
            </ListRow>
          ))}
        </div>
        {error ? (
          <p role="alert">{error}</p>
        ) : !names ? (
          <Loading label="正在读取存储桶…" />
        ) : !rows.length ? (
          <p role="status">未找到匹配项</p>
        ) : null}
      </div>
    </Modal>
  );
}
