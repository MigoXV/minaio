// SPDX-License-Identifier: AGPL-3.0-or-later
import { Breadcrumb, Button, Input, Dropdown } from "@eacsu/mina-ui";
import React, {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useNavigate } from "react-router-dom";
import { ChevronDown, Ellipsis, FolderSync, Pencil } from "lucide-react";
import type { Bucket } from "../api/consoleApi";
import { V2Icon, useCompact } from "./V2";
import { SiblingPopover } from "./WorkspacePopover";
import { subscribeObjectList } from "./objectListing";
import { permissionItems } from "../screens/Console/Buckets/ListBuckets/Objects/utils";

type Grants = Parameters<typeof permissionItems>[2];

function useDirectories(
  bucket: string,
  parent: string,
  grants?: Grants,
  delay = 0,
) {
  const [result, setResult] = useState<{
    parent: string;
    folders: string[];
    error?: string;
  }>();
  useEffect(() => {
    let cancel: (() => void) | undefined;
    const load = () => {
      const paths = new Set<string>();
      const add = (items: Array<{ name?: string }>) => {
        for (const { name } of items) {
          if (!name?.startsWith(parent)) continue;
          const delimiter = name.indexOf("/", parent.length);
          if (delimiter >= 0) paths.add(name.slice(0, delimiter + 1));
        }
      };
      const complete = () =>
        setResult({
          parent,
          folders: [...paths].sort((a, b) =>
            a.localeCompare(b, undefined, { numeric: true }),
          ),
        });
      cancel = subscribeObjectList(bucket, parent, {
        items: add,
        done: complete,
        error: (message, code) => {
          const allowed =
            code === 403 ? permissionItems(bucket, parent, grants || []) : null;
          if (allowed?.length) {
            add(allowed);
            complete();
          } else {
            setResult({
              parent,
              folders: [],
              error: code === 403 ? "没有读取此层目录的权限。" : message,
            });
          }
        },
      });
    };
    const timer = window.setTimeout(load, delay);
    return () => {
      window.clearTimeout(timer);
      cancel?.();
    };
  }, [bucket, parent, grants, delay]);
  return result?.parent === parent ? result : undefined;
}

function SiblingOptions({
  bucket,
  parent,
  current,
  grants,
  go,
}: {
  bucket: string;
  parent: string;
  current: string;
  grants?: Grants;
  go: (bucket: string, path?: string) => void;
}) {
  const result = useDirectories(bucket, parent, grants);
  const folders = result?.folders.includes(current)
    ? result.folders
    : [...(result?.folders || []), current];
  return (
    <>
      {result?.error && <p role="status">{result.error}</p>}
      {folders.map((folder) => (
        <Button
          variant="ghost"
          type="button"
          key={folder}
          aria-current={folder === current ? "true" : undefined}
          onClick={() => {
            if (folder !== current) go(bucket, folder);
          }}
        >
          {folder.slice(parent.length, -1) || "/"}
          {folder === current && <V2Icon name="check" />}
        </Button>
      ))}
    </>
  );
}

function PrefixInput({
  bucket,
  prefix,
  grants,
  onNavigate,
  onCancel,
}: {
  bucket: string;
  prefix: string;
  grants?: Grants;
  onNavigate: (prefix: string) => void;
  onCancel: (restoreFocus: boolean) => void;
}) {
  const [value, setValue] = useState(prefix);
  const [active, setActive] = useState(-1);
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const parent = value.slice(0, value.lastIndexOf("/") + 1);
  const result = useDirectories(bucket, parent, grants, 150);
  const folders = (result?.folders || [])
    .filter((folder) => folder.startsWith(value))
    .slice(0, 20);
  const selected = folders[active];
  useLayoutEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);
  useEffect(() => {
    if (selected)
      document
        .getElementById(id + "-" + active)
        ?.scrollIntoView({ block: "nearest" });
  }, [active, id, selected]);

  return (
    <>
      <Input
        ref={input}
        className="v2-prefix-input"
        role="combobox"
        aria-label="对象前缀"
        aria-autocomplete="list"
        aria-expanded="true"
        aria-controls={id}
        aria-activedescendant={selected ? id + "-" + active : undefined}
        autoComplete="off"
        spellCheck={false}
        placeholder="输入对象前缀"
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
          setActive(-1);
        }}
        onBlur={() => onCancel(false)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || event.keyCode === 229) return;
          if (event.key === "Escape") {
            event.preventDefault();
            onCancel(true);
          } else if (event.key === "Enter") {
            event.preventDefault();
            onNavigate(
              selected || (value && !value.endsWith("/") ? value + "/" : value),
            );
          } else if (
            folders.length &&
            (event.key === "ArrowDown" || event.key === "ArrowUp")
          ) {
            event.preventDefault();
            setActive(
              event.key === "ArrowDown"
                ? (active + 1) % folders.length
                : active <= 0
                  ? folders.length - 1
                  : active - 1,
            );
          }
        }}
      />
      <div className="v2-prefix-options">
        {!folders.length && (
          <p role="status">
            {result ? result.error || "没有匹配的目录" : "正在读取目录…"}
          </p>
        )}
        <div id={id} role="listbox" aria-label="前缀补全">
          {folders.map((folder, index) => (
            <Button
              variant="ghost"
              type="button"
              role="option"
              id={id + "-" + index}
              aria-selected={active === index}
              key={folder}
              tabIndex={-1}
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => onNavigate(folder)}
            >
              <V2Icon name="folder" />
              <span>{folder}</span>
            </Button>
          ))}
        </div>
      </div>
    </>
  );
}

export default function ObjectBreadcrumbs({
  bucket,
  prefix,
  buckets,
  grants,
  go,
}: {
  bucket: string;
  prefix: string;
  buckets: Bucket[];
  grants?: Grants;
  go: (bucket: string, path?: string) => void;
}) {
  const compact = useCompact();
  const navigate = useNavigate();
  const editButton = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const [editing, setEditing] = useState(false);
  useLayoutEffect(() => {
    if (!editing && restoreFocus.current) {
      editButton.current?.focus();
      restoreFocus.current = false;
    }
  }, [editing]);
  const levels = prefix ? prefix.replace(/\/$/, "").split("/") : [];
  const paths = [bucket, ...levels].map((label, index) => ({
    label: label || "/",
    path: index ? levels.slice(0, index).join("/") + "/" : "",
  }));
  const [index, setIndex] = useState(levels.length);
  const [choosing, setChoosing] = useState(false);
  const items = [
    { label: "存储桶", onSelect: () => navigate("/browser") },
    ...paths.map(({ label, path }) => ({
      label,
      onSelect: () => go(bucket, path),
    })),
  ];
  const shown = compact ? 2 : items.length > 6 ? 3 : items.length;
  const hidden = items.slice(0, -shown);
  return (
    <div className="v2-object-address">
      {editing ? (
        <PrefixInput
          bucket={bucket}
          prefix={prefix}
          grants={grants}
          onNavigate={(path) => {
            setEditing(false);
            if (path !== prefix) go(bucket, path);
          }}
          onCancel={(focus) => {
            restoreFocus.current = focus;
            setEditing(false);
          }}
        />
      ) : (
        <>
          {hidden.length > 0 && (
            <Dropdown
              label="上级路径"
              trigger={
                <Button aria-label="上级路径" variant="ghost">
                  <Ellipsis size={16} />
                </Button>
              }
              items={hidden.map(({ label, onSelect }, i) => ({
                id: String(i),
                label,
                onSelect,
              }))}
            />
          )}
          <Breadcrumb
            className="v2-breadcrumb"
            aria-label="当前位置"
            items={items.slice(-shown)}
          />
          <SiblingPopover
            label={prefix ? "同级目录" : "切换存储桶"}
            className="mina-path-switch"
            trigger={
              compact ? (
                <FolderSync size={17} />
              ) : (
                <>
                  {prefix ? "同级目录" : "切换存储桶"}
                  <ChevronDown size={14} />
                </>
              )
            }
          >
            {levels.length > 0 && (
              <div className="mina-levels" onClick={(e) => e.stopPropagation()}>
                {choosing ? (
                  paths.map(({ label }, i) => (
                    <Button
                      key={i}
                      variant="ghost"
                      onClick={() => {
                        setIndex(i);
                        setChoosing(false);
                      }}
                    >
                      {i + 1} · {label}
                    </Button>
                  ))
                ) : (
                  <Button
                    variant="ghost"
                    aria-label="切换层级"
                    onClick={() => setChoosing(true)}
                  >
                    {index + 1} · {paths[index].label}
                    <ChevronDown size={14} />
                  </Button>
                )}
              </div>
            )}
            {!choosing &&
              (index === 0 ? (
                [...new Set([bucket, ...buckets.map((entry) => entry.name)])]
                  .sort()
                  .map((name) => (
                    <Button
                      variant="ghost"
                      type="button"
                      key={name}
                      aria-current={name === bucket ? "true" : undefined}
                      onClick={() => {
                        if (name !== bucket) go(name);
                      }}
                    >
                      {name}
                      {name === bucket && <V2Icon name="check" />}
                    </Button>
                  ))
              ) : (
                <SiblingOptions
                  key={index}
                  bucket={bucket}
                  parent={paths[index - 1].path}
                  current={paths[index].path}
                  grants={grants}
                  go={go}
                />
              ))}
          </SiblingPopover>
          <Button
            variant="ghost"
            type="button"
            className="v2-address-edit"
            aria-label="编辑路径"
            ref={editButton}
            onClick={() => setEditing(true)}
          >
            <Pencil size={15} />
            {!compact && "编辑路径"}
          </Button>
        </>
      )}
    </div>
  );
}
