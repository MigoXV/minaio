// SPDX-License-Identifier: AGPL-3.0-or-later
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Form, LocalDateTime } from "custom/controls/Forms";
import {
  Button,
  ContextMenu,
  Input,
  SearchInput,
  Checkbox,
  Select,
} from "@eacsu/mina-ui";
import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import BucketDirectory from "./BucketDirectory";
import { useLocation, useNavigate } from "react-router-dom";
import { useSelector } from "react-redux";
import { AppState } from "../store";
import { getSessionGrantsWildCard } from "../screens/Console/Buckets/ListBuckets/UploadPermissionUtils";
import { permissionItems } from "../screens/Console/Buckets/ListBuckets/Objects/utils";
import { api } from "../api";
import { Bucket, BucketObject } from "../api/consoleApi";
import { hasPermission } from "../common/SecureComponent";
import {
  Modal,
  State,
  FieldLabel,
  V2Icon,
  bytes,
  shortDate,
  errorMessage,
} from "./V2";
import {
  expiryChoices,
  expiryLabel,
  shareLimit,
  localTimestamp,
} from "./objectActions";
import ObjectUpload from "./ObjectUpload";
import ObjectPreview from "./ObjectPreview";
import ObjectBreadcrumbs from "./ObjectBreadcrumbs";
import ObjectDetailsPanel from "./ObjectDetailsPanel";
import WorkspacePopover from "./WorkspacePopover";
import {
  isAudioObject,
  objectBrowserPath,
  subscribeObjectList,
} from "./objectListing";

import "./objectWorkspace.css";
export function objectURL(
  bucket: string,
  name: string,
  version = "",
  preview = false,
) {
  return (
    "/api/v1/buckets/" +
    encodeURIComponent(bucket) +
    "/objects/download?" +
    new URLSearchParams({
      prefix: name,
      ...(version ? { version_id: version } : {}),
      ...(preview ? { preview: "true" } : {}),
    }).toString()
  );
}
type Item = BucketObject & { delete_flag?: boolean };
export default function BrowserWorkspace() {
  const location = useLocation(),
    navigate = useNavigate(),
    parts = location.pathname.split("/"),
    bucket = decodeURIComponent(parts[2] || ""),
    prefix = decodeURIComponent(parts.slice(3).join("/") || "");
  const query = new URLSearchParams(location.search);
  const previewName = bucket ? query.get("preview") || "" : "";
  const previewOpen = !!previewName;
  const [buckets, setBuckets] = useState<Bucket[]>([]),
    [records, setRecords] = useState<Item[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [denied, setDenied] = useState(false),
    [revision, setRevision] = useState(0);
  const [filter, setFilter] = useState(""),
    [selected, setSelected] = useState<string[]>([]),
    [detail, setDetail] = useState<Item | null>(null),
    [detailsState, setDetailsState] = useState<"closed" | "open" | "closing">(
      "closed",
    ),
    [metadata, setMetadata] = useState<Record<string, any>>({}),
    [detailError, setDetailError] = useState(""),
    [detailBusy, setDetailBusy] = useState(false);
  const [sort, setSort] = useState<{
      key: "name" | "size" | "last_modified";
      desc: boolean;
    }>({ key: "name", desc: false }),
    [page, setPage] = useState(0),
    [pageSize, setPageSize] = useState(100);
  const [dialog, setDialog] = useState(""),
    [value, setValue] = useState(""),
    [busy, setBusy] = useState(false),
    [dialogError, setDialogError] = useState(""),
    [copied, setCopied] = useState(false),
    [notice, setNotice] = useState("");
  const [rewind, setRewind] = useState(""),
    [versions, setVersions] = useState<Item[]>([]),
    [chosenVersion, setChosenVersion] = useState<Item | null>(null),
    [allVersions, setAllVersions] = useState(false);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!loading || !bucket) return;
    const timer = window.setTimeout(() => setSlow(true), 800);
    return () => window.clearTimeout(timer);
  }, [loading, bucket, prefix, revision, rewind]);
  const [targets, setTargets] = useState<Item[]>([]);
  const [tags, setTags] = useState<Array<[string, string]>>([]),
    [expires, setExpires] = useState("3600"),
    [maxExpiry, setMaxExpiry] = useState(0),
    [share, setShare] = useState("");
  const epoch = useRef(0);
  const objectLayout = useRef<HTMLDivElement>(null);
  const objectRecords = useRef<HTMLTableSectionElement>(null);
  const detailTrigger = useRef<HTMLButtonElement | null>(null);
  const workspace = useRef<HTMLElement>(null);
  const detailPreview = useRef<HTMLButtonElement>(null);
  const previewTrigger = useRef<HTMLButtonElement | null>(null);
  const anonymous = useSelector((s: AppState) => s.system.anonymousMode);
  const session = useSelector((s: AppState) => s.console.session);
  const can = (action: string, name = prefix) => {
    if (anonymous)
      return (
        !!bucket &&
        ["s3:GetObject", "s3:PutObject", "s3:ListBucket"].includes(action)
      );
    const resource = bucket ? (name ? bucket + "/" + name : bucket) : "*";
    if (resource === "*") return hasPermission("*", [action]);
    const scopeResource = /s3:(ListBucket|GetBucket)/.test(action)
      ? bucket
      : resource;
    return hasPermission(
      [
        scopeResource,
        ...getSessionGrantsWildCard(session?.permissions || {}, resource, [
          action,
        ]),
      ],
      [action],
    );
  };
  const canPreviewObject = (object: Item) =>
    !!object.name &&
    !object.name.endsWith("/") &&
    !object.is_delete_marker &&
    can("s3:GetObject", object.name);
  const refresh = useCallback(() => setRevision((x) => x + 1), []);
  const go = (b: string, p = "") => navigate(objectBrowserPath(b, p));
  const showDetails = (object: Item, trigger: HTMLButtonElement) => {
    detailTrigger.current =
      trigger
        .closest("tr")
        ?.querySelector<HTMLButtonElement>(".v2-file-name") ?? trigger;
    setDetailsState("open");
    setDetail(object);
  };
  const closeDetails = () => {
    setDetailsState("closing");
    detailTrigger.current?.focus({ preventScroll: true });
  };
  useLayoutEffect(() => {
    if (detailsState !== "closing") return;
    const layout = objectLayout.current;
    // Flush the updated grid tracks before looking for the closing transition.
    layout?.getBoundingClientRect();
    const transition = layout?.getAnimations()[0];
    let current = true;
    const finish = () => {
      if (!current) return;
      setDetail(null);
      setDetailsState("closed");
    };
    if (transition) void transition.finished.then(finish, finish);
    else finish();
    return () => {
      current = false;
    };
  }, [detailsState]);
  const setPreview = (object: Item, replace = false) => {
    const search = new URLSearchParams(location.search);
    search.set("preview", object.name || "");
    navigate(
      { pathname: location.pathname, search: search.toString() },
      {
        replace,
        state: {
          ...location.state,
          previewObject: object,
          previewFromList: !replace || location.state?.previewFromList === true,
        },
      },
    );
  };
  const choosePreview = (object: Item, trigger: HTMLButtonElement) => {
    if (!canPreviewObject(object)) {
      setNotice(
        object.is_delete_marker
          ? "删除标记没有可预览的内容。"
          : "当前账户没有读取此对象的权限。",
      );
      return;
    }
    setNotice("");
    previewTrigger.current =
      trigger
        .closest("tr")
        ?.querySelector<HTMLButtonElement>(".v2-file-name") ?? null;
    setPreview(object);
  };
  const closePreview = () => {
    if (location.state?.previewFromList === true) {
      navigate(-1);
      return;
    }
    const search = new URLSearchParams(location.search);
    search.delete("preview");
    navigate(
      { pathname: location.pathname, search: search.toString() },
      { replace: true },
    );
  };
  useLayoutEffect(() => {
    const list = workspace.current;
    if (!list) return;
    const wasPreviewing = list.inert;
    list.inert = previewOpen;
    if (previewOpen || !wasPreviewing) return;
    const trigger = previewTrigger.current;
    previewTrigger.current = null;
    const target = trigger?.isConnected
      ? trigger
      : (detailPreview.current ?? objectRecords.current);
    target?.focus({ preventScroll: true });
  }, [previewOpen]);
  useLayoutEffect(() => {
    setFilter("");
    setSelected([]);
    setDetail(null);
    setDetailsState("closed");
    setPage(0);
    setRewind("");
    setNotice("");
    ++epoch.current;
    setDialog("");
    setBusy(false);
  }, [bucket, prefix, location.pathname]);
  useEffect(() => {
    if (anonymous) {
      setBuckets(bucket ? [{ name: bucket }] : []);
      if (!bucket) {
        setLoading(false);
        setError("请打开带有存储桶名称的分享链接。");
      }
      return;
    }
    let alive = true;
    if (!bucket) {
      setLoading(true);
      setError("");
    }
    api.buckets
      .listBuckets()
      .then((r) => {
        if (alive) setBuckets(r.data.buckets || []);
      })
      .catch((e) => {
        if (alive && !bucket) setError(errorMessage(e));
      })
      .finally(() => {
        if (alive && !bucket) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [bucket, revision, anonymous]);
  useLayoutEffect(() => {
    if (!bucket) return;
    setSlow(false);
    setLoading(true);
    setError("");
    setDenied(false);
    setRecords([]);
    const pendingRecords: Item[] = [];
    return subscribeObjectList(
      bucket,
      prefix,
      {
        items: (items) => {
          for (const item of items) pendingRecords.push(item);
        },
        done: () => {
          setRecords(pendingRecords);
          setLoading(false);
        },
        error: (message, status) => {
          if (status === 403) {
            const paths = permissionItems(
              bucket,
              prefix,
              session?.allowResources || [],
            );
            if (paths?.length) {
              setRecords(paths);
              setLoading(false);
              return;
            }
          }
          setDenied(status === 403);
          setError(status === 403 ? "当前账户没有查看此路径的权限。" : message);
          setLoading(false);
        },
      },
      rewind,
    );
  }, [bucket, prefix, revision, rewind, session?.allowResources]);
  useEffect(() => {
    setPage(0);
  }, [filter, sort]);
  useEffect(() => {
    let alive = true;
    setMetadata({});
    setDetailError("");
    if (!detail?.name || detail.name.endsWith("/")) return;
    setDetailBusy(true);
    Promise.all([
      api.buckets.getObjectMetadata(bucket, {
        prefix: detail.name,
        versionID: detail.version_id || "",
      }),
      api.buckets.listObjects(bucket, {
        prefix: detail.name,
        with_metadata: true,
        with_versions: !!detail.version_id,
      }),
    ])
      .then(([m, r]) => {
        if (!alive) return;
        setMetadata(m.data.objectMetadata || {});
        const full = r.data.objects?.find(
          (o) =>
            o.name === detail.name &&
            (!detail.version_id || o.version_id === detail.version_id),
        );
        if (full) setDetail((d) => (d ? { ...d, ...full } : d));
      })
      .catch((e) => {
        if (alive) setDetailError(errorMessage(e));
      })
      .finally(() => {
        if (alive) setDetailBusy(false);
      });
    return () => {
      alive = false;
    };
  }, [bucket, detail?.name, detail?.version_id, revision]);
  const visible = useMemo(
    () =>
      records
        .filter((o) =>
          (o.name || "").toLowerCase().includes(filter.toLowerCase()),
        )
        .sort((a, b) => {
          const k = sort.key,
            cmp =
              k === "size"
                ? (a.size || 0) - (b.size || 0)
                : String(a[k] || "").localeCompare(
                    String(b[k] || ""),
                    undefined,
                    { numeric: true },
                  );
          return sort.desc ? -cmp : cmp;
        }),
    [records, filter, sort],
  );
  const pageCount = Math.max(1, Math.ceil(visible.length / pageSize));
  const currentPage = Math.min(page, pageCount - 1);
  useLayoutEffect(() => {
    if (objectRecords.current) objectRecords.current.scrollTop = 0;
  }, [bucket, prefix, currentPage, pageSize, filter, sort]);
  useEffect(() => {
    if (!loading && page !== currentPage) setPage(currentPage);
  }, [loading, page, currentPage]);
  const bucketInfo = buckets.find((b) => b.name === bucket);
  const objectBytes = useMemo(
    () => records.reduce((sum, object) => sum + (object.size || 0), 0),
    [records],
  );
  const generateShare = async (seconds: string, id = epoch.current) => {
    if (!detail?.name) return;
    setBusy(true);
    setShare("");
    setCopied(false);
    setDialogError("");
    try {
      const r = await api.buckets.shareObject(bucket, {
        prefix: detail.name,
        version_id: detail.version_id || "null",
        expires: seconds + "s",
      });
      if (id === epoch.current) setShare(r.data);
    } catch (e) {
      if (id === epoch.current) setDialogError(errorMessage(e));
    } finally {
      if (id === epoch.current) setBusy(false);
    }
  };
  const copyShare = async () => {
    if (!share || busy) return;
    const id = epoch.current;
    try {
      await navigator.clipboard.writeText(share);
      if (id === epoch.current) {
        setCopied(true);
        setDialogError("");
      }
    } catch {
      if (id === epoch.current)
        setDialogError("无法自动复制，请选择链接手动复制。");
    }
  };
  const open = async (kind: string, initial = "") => {
    const id = ++epoch.current;
    setDialog(kind);
    setValue(
      kind === "rewind"
        ? localTimestamp(rewind ? new Date(rewind) : new Date())
        : initial,
    );
    setDialogError("");
    setShare("");
    setCopied(false);
    setChosenVersion(null);
    setAllVersions(false);
    if (kind === "tags")
      setTags(
        Object.keys(detail?.tags || {}).length
          ? Object.entries(detail?.tags || {}).map(([k, v]) => [k, String(v)])
          : [["", ""]],
      );
    if (kind === "share")
      try {
        setBusy(true);
        setMaxExpiry(0);
        const r = await api.buckets.getMaxShareLinkExp();
        if (id === epoch.current) {
          const limit = shareLimit(r.data.exp);
          setMaxExpiry(limit);
          setExpires(String(limit));
          await generateShare(String(limit), id);
        }
      } catch (e) {
        if (id === epoch.current) {
          setDialogError(errorMessage(e));
          setBusy(false);
        }
      }
    if (kind === "versions" && detail?.name) {
      setVersions([]);
      setBusy(true);
      try {
        const r = await api.buckets.listObjects(bucket, {
          prefix: detail.name,
          with_versions: true,
          with_metadata: true,
          limit: 10000,
        });
        if (id === epoch.current)
          setVersions(
            (r.data.objects || []).filter((o) => o.name === detail.name),
          );
      } catch (e) {
        if (id === epoch.current) setDialogError(errorMessage(e));
      } finally {
        if (id === epoch.current) setBusy(false);
      }
    }
  };
  const close = () => {
    epoch.current++;
    setBusy(false);
    setDialog("");
    setDialogError("");
  };
  const task = async (fn: () => Promise<any>, after?: () => void) => {
    if (busy) return;
    const id = epoch.current;
    setBusy(true);
    setDialogError("");
    try {
      await fn();
      if (id !== epoch.current) return;
      if (after) after();
      else {
        close();
        refresh();
        setNotice("操作已完成");
      }
    } catch (e) {
      if (id === epoch.current) setDialogError(errorMessage(e));
    } finally {
      if (id === epoch.current) setBusy(false);
    }
  };
  const download = (o = detail) => {
    if (o?.name) {
      const a = document.createElement("a");
      a.href = objectURL(bucket, o.name, o.version_id);
      a.download = o.name.split("/").pop() || "download";
      document.body.append(a);
      a.click();
      a.remove();
    }
  };
  const downloadSelected = async () => {
    if (selected.length === 1 && !selected[0].endsWith("/")) {
      download(records.find((o) => o.name === selected[0]));
      return;
    }
    setNotice("正在准备下载…");
    try {
      const r = await fetch(
        "/api/v1/buckets/" +
          encodeURIComponent(bucket) +
          "/objects/download-multiple",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(selected),
        },
      );
      if (!r.ok) throw new Error("下载失败 (" + r.status + ")");
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = bucket + ".zip";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      setNotice("下载已开始");
    } catch (e) {
      setError(errorMessage(e));
    }
  };
  const confirmDelete = (items: Item[]) => {
    if (!items.length || items.some((item) => !item.name)) return;
    setTargets(
      items.map(({ name, size, version_id }) => ({ name, size, version_id })),
    );
    void open("delete");
  };
  const removeTargets = async () => {
    if (busy || !targets.length) return;
    const id = epoch.current;
    setBusy(true);
    setDialogError("");
    const failed: Item[] = [];
    const removed = new Set<string>();
    let firstError = "";
    for (const item of targets) {
      const path = item.name!;
      try {
        // A single batch stops at the first error without per-key results.
        await api.buckets.deleteMultipleObjects(
          bucket,
          [
            {
              path,
              recursive: path.endsWith("/"),
              versionID: allVersions ? undefined : item.version_id,
            },
          ],
          { all_versions: allVersions },
        );
        removed.add(path);
      } catch (e) {
        failed.push(item);
        firstError ||= errorMessage(e);
      }
    }
    if (id !== epoch.current) return;
    setBusy(false);
    setSelected((previous) => previous.filter((key) => !removed.has(key)));
    if (detail?.name && removed.has(detail.name)) {
      setDetail(null);
      setDetailsState("closed");
    }
    refresh();
    setTargets(failed);
    if (failed.length) {
      setDialogError(
        "已删除 " +
          removed.size +
          " 项，以下 " +
          failed.length +
          " 项未确认完成。目录可能已部分删除，请核对后重试。" +
          firstError,
      );
    } else {
      close();
      setNotice("已删除所选对象");
    }
  };
  const submit = () => {
    if (dialog === "path") {
      const clean = value.split("/").filter(Boolean).join("/");
      if (!clean) return setDialogError("请输入路径名称。");
      go(bucket, prefix + clean + "/");
      close();
      return;
    }
    if (dialog === "rewind") {
      const date = new Date(value);
      if (!Number.isFinite(date.getTime()) || date.getTime() > Date.now())
        return setDialogError("请选择当前时间或更早的本地时间。");
      setSelected([]);
      setDetail(null);
      setDetailsState("closed");
      setRewind(date.toISOString());
      close();
      return;
    }
    if (dialog === "share") return copyShare();
    if (dialog === "tags" && detail?.name) {
      if (new Set(tags.map((t) => t[0])).size !== tags.length) {
        setDialogError("标签键不能重复。");
        return;
      }
      return task(() =>
        api.buckets.putObjectTags(
          bucket,
          { prefix: detail.name!, version_id: detail.version_id || "null" },
          { tags: Object.fromEntries(tags.filter((t) => t[0])) },
        ),
      );
    }
    if (dialog === "delete") return removeTargets();
    if (dialog === "restore" && chosenVersion?.name)
      return task(() =>
        api.buckets.putObjectRestore(bucket, {
          prefix: chosenVersion.name!,
          version_id: chosenVersion.version_id || "",
        }),
      );
  };
  const text = (label: string, fn: () => void, disabled = false) => (
    <Button
      type="button"
      variant="ghost"
      className="mina-inline"
      disabled={disabled}
      onClick={fn}
    >
      {label}
    </Button>
  );
  const sortHead = (key: typeof sort.key, label: string) => (
    <th
      className={key === "size" ? "v2-number" : undefined}
      aria-sort={
        sort.key === key ? (sort.desc ? "descending" : "ascending") : undefined
      }
    >
      <Button
        type="button"
        variant="ghost"
        className="mina-inline v2-file-sort"
        onClick={() =>
          setSort({ key, desc: sort.key === key ? !sort.desc : false })
        }
      >
        {label}
        {sort.key === key && (
          <span data-descending={sort.desc}>
            <V2Icon name="objectSort" />
          </span>
        )}
      </Button>
    </th>
  );
  const allSelected =
    visible.length > 0 &&
    visible.every((item) => selected.includes(item.name || ""));
  const someSelected =
    !allSelected && visible.some((item) => selected.includes(item.name || ""));
  const selectedItems = records.filter((o) => selected.includes(o.name || ""));
  const selectedSize = selectedItems.reduce((s, o) => s + (o.size || 0), 0);
  const detailType = String(
    metadata["Content-Type"] ||
      metadata["content-type"] ||
      detail?.content_type ||
      "",
  );
  const requestedPreview = location.state?.previewObject as Item | undefined;
  const previewRecord = previewOpen
    ? requestedPreview?.name === previewName
      ? requestedPreview
      : records.find((object) => object.name === previewName)
    : undefined;
  const previewObject = previewRecord ?? { name: previewName };
  const previewIndex = previewOpen
    ? visible.findIndex((object) => object.name === previewName)
    : -1;
  const adjacentPreview = (step: number) => {
    if (previewIndex < 0) return;
    for (let i = previewIndex + step; i >= 0 && i < visible.length; i += step) {
      if (canPreviewObject(visible[i])) return visible[i];
    }
  };
  const previous = adjacentPreview(-1);
  const next = adjacentPreview(1);
  if (!bucket)
    return (
      <BucketDirectory
        buckets={buckets}
        loading={loading}
        error={error}
        refresh={refresh}
        canCreate={can("s3:CreateBucket")}
        requestCreate={location.state?.createBucket === true}
      />
    );
  return (
    <>
      {previewOpen && (
        <ObjectPreview
          key={JSON.stringify([bucket, previewName, previewObject.version_id])}
          bucket={bucket}
          object={previewObject}
          loading={loading && !previewRecord}
          onPrevious={previous && (() => setPreview(previous, true))}
          onNext={next && (() => setPreview(next, true))}
          onClose={closePreview}
          download={() => download(previewObject)}
        />
      )}
      <main
        ref={workspace}
        className={
          "v2-page v2-browser" +
          (detailsState === "open" ? " v2-with-details" : "")
        }
        data-list-pending={bucket && loading ? true : undefined}
      >
        <ObjectBreadcrumbs
          key={location.pathname}
          bucket={bucket}
          prefix={prefix}
          buckets={buckets}
          grants={session?.allowResources}
          go={go}
        />
        <div className="v2-toolbar v2-object-toolbar">
          <label className="v2-object-filter">
            <SearchInput
              aria-label="筛选对象"
              placeholder="筛选对象"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
            />
          </label>
          <span className="v2-object-count">
            {bucketInfo?.access?.toLowerCase() === "private" && "私有 · "}
            {records.length} 个对象 · {bytes(objectBytes)}
          </span>
          <span className="v2-object-toolbar-gap" />
          <WorkspacePopover
            className="v2-object-more"
            label="更多操作"
            trigger={
              <>
                <span>更多操作</span>
                <V2Icon name="more" />
              </>
            }
          >
            {text("刷新", refresh, loading)}
            {text("新建路径", () => open("path"), !can("s3:PutObject"))}
            {text(
              "历史回溯",
              () => open("rewind"),
              !can("s3:ListBucketVersions"),
            )}
            {rewind &&
              text("退出回溯", () => {
                setSelected([]);
                setDetail(null);
                setDetailsState("closed");
                setRewind("");
              })}
          </WorkspacePopover>
          <Button
            variant="primary"
            className="v2-object-upload"
            disabled={!can("s3:PutObject")}
            onClick={() => open("upload")}
          >
            上传
          </Button>
        </div>
        {notice && (
          <p className="v2-notice" role="status">
            {notice}
          </p>
        )}
        {rewind && (
          <p className="v2-notice">
            历史快照 · {localTimestamp(new Date(rewind)).replace("T", " ")}
            （本地时间）
          </p>
        )}
        {error ? (
          <State
            title={denied ? "没有访问权限" : "对象读取失败"}
            error
            action={
              <Button onClick={denied ? () => go("") : refresh}>
                {denied ? "返回存储桶" : "重新加载"}
              </Button>
            }
          >
            {denied
              ? "当前账户无法读取此存储桶，请联系管理员核对策略。"
              : error}
          </State>
        ) : (
          <div
            ref={objectLayout}
            className={
              "v2-object-layout" +
              (detailsState === "open" ? " v2-with-details" : "")
            }
          >
            <div className="v2-object-list">
              <table
                className="v2-table v2-files"
                aria-label="对象列表"
                role="table"
              >
                <thead>
                  <tr>
                    <th>
                      <Checkbox
                        aria-label="选择全部对象"
                        checked={allSelected}
                        ref={(input) => {
                          if (input) input.indeterminate = someSelected;
                        }}
                        onChange={(e) =>
                          setSelected(
                            e.target.checked
                              ? visible.map((o) => o.name || "")
                              : [],
                          )
                        }
                      />
                    </th>
                    {sortHead("name", "名称")}
                    {sortHead("last_modified", "修改时间")}
                    {sortHead("size", "大小")}
                    <th aria-label="操作" />
                  </tr>
                </thead>
                <tbody
                  className="v2-file-records"
                  ref={objectRecords}
                  tabIndex={0}
                  aria-busy={loading}
                >
                  {visible
                    .slice(currentPage * pageSize, (currentPage + 1) * pageSize)
                    .map((object, index) => {
                      const name = object.name || "";
                      const label = name.slice(prefix.length) || name;
                      const folder = name.endsWith("/");
                      const audio = isAudioObject(name, object.content_type);
                      const canPreview = canPreviewObject(object);
                      const checked = selected.includes(name);
                      const actionsActive =
                        (checked && selected.length === 1) ||
                        (detail?.name === name && detailsState !== "closed");
                      return (
                        <tr
                          key={name + object.version_id + index}
                          role="row"
                          aria-selected={checked}
                        >
                          <td role="cell">
                            <Checkbox
                              aria-label={"选择 " + name}
                              checked={checked}
                              onChange={(event) =>
                                setSelected((previous) =>
                                  event.target.checked
                                    ? [...previous, name]
                                    : previous.filter((item) => item !== name),
                                )
                              }
                            />
                          </td>
                          <td role="cell">
                            <ObjectName
                              folder={folder}
                              label={label}
                              audio={audio}
                              canRead={canPreview}
                              onPreview={(trigger) =>
                                choosePreview(object, trigger)
                              }
                              onDetails={(trigger) =>
                                showDetails(object, trigger)
                              }
                              onDownload={() => download(object)}
                              onEnter={() => go(bucket, name)}
                            />

                            <small className="v2-file-secondary">
                              {folder
                                ? "目录"
                                : shortDate(object.last_modified) +
                                  " · " +
                                  bytes(object.size)}
                            </small>
                          </td>
                          <td role="cell">{shortDate(object.last_modified)}</td>
                          <td role="cell" className="v2-number">
                            {folder ? "—" : bytes(object.size)}
                          </td>
                          <td role="cell">
                            {!folder && (
                              <div
                                className="v2-actions v2-file-desktop-actions"
                                data-active={actionsActive || undefined}
                              >
                                <Button
                                  type="button"
                                  variant="ghost"
                                  className="mina-inline"
                                  disabled={!canPreview}
                                  onClick={(event) =>
                                    choosePreview(object, event.currentTarget)
                                  }
                                >
                                  <V2Icon name="objectPlay" />
                                  {audio ? "试听" : "预览"}
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  className="mina-inline"
                                  onClick={(event) =>
                                    showDetails(object, event.currentTarget)
                                  }
                                >
                                  <V2Icon name="objectPanel" />
                                  详情
                                </Button>
                              </div>
                            )}
                            <Button
                              type="button"
                              variant="ghost"
                              className="v2-file-next"
                              aria-label={
                                (folder ? "打开目录 " : "查看对象详情 ") + name
                              }
                              onClick={(event) => {
                                if (folder) {
                                  go(bucket, name);
                                  return;
                                }
                                showDetails(object, event.currentTarget);
                              }}
                            >
                              <V2Icon name="next" />
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  {loading && slow && (
                    <tr className="v2-file-empty">
                      <td colSpan={5}>
                        <p role="status">正在读取对象…</p>
                      </td>
                    </tr>
                  )}
                  {!loading && !visible.length && (
                    <tr className="v2-file-empty">
                      <td colSpan={5}>
                        <State
                          title={
                            filter
                              ? "没有找到匹配的对象"
                              : prefix
                                ? "此路径暂无对象"
                                : "此存储桶还没有对象"
                          }
                          action={
                            filter ? (
                              <Button onClick={() => setFilter("")}>
                                清除筛选
                              </Button>
                            ) : can("s3:PutObject") ? (
                              <Button onClick={() => open("upload")}>
                                上传文件
                              </Button>
                            ) : undefined
                          }
                        >
                          {filter
                            ? "调整关键词，或清除筛选查看全部对象。"
                            : "上传文件或创建路径，开始整理对象。"}
                        </State>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              <div className="v2-table-caption">
                <div className="v2-actions v2-file-statistics">
                  <span className="v2-file-totals">
                    {records.length} 个对象 · {bytes(objectBytes)}
                  </span>
                  {selected.length ? (
                    <span className="v2-file-selection">
                      已选 {selected.length} 项 · {bytes(selectedSize)}
                    </span>
                  ) : (
                    <span className="v2-file-filter-count">
                      {visible.length} 个对象
                    </span>
                  )}
                  {selected.length > 0 && (
                    <WorkspacePopover
                      className="v2-file-batch"
                      label="批量操作"
                      trigger="批量操作"
                    >
                      {text(
                        "下载",
                        () => void downloadSelected(),
                        !can("s3:GetObject"),
                      )}
                      {text(
                        "删除",
                        () => confirmDelete(selectedItems),
                        loading ||
                          selectedItems.length !== selected.length ||
                          selected.some((key) => !can("s3:DeleteObject", key)),
                      )}
                    </WorkspacePopover>
                  )}
                </div>
                <div className="v2-actions v2-file-pagination">
                  <label>
                    每页{" "}
                    <Select
                      label="每页显示数量"
                      value={String(pageSize)}
                      options={[50, 100, 200, 500].map((n) => ({
                        value: String(n),
                        label: String(n),
                      }))}
                      onValueChange={(n) => {
                        setPageSize(+n);
                        setPage(0);
                      }}
                    />{" "}
                    条
                  </label>
                  <Button
                    type="button"
                    aria-label="上一页"
                    className="v2-file-page-button"
                    disabled={currentPage === 0}
                    onClick={() => setPage(currentPage - 1)}
                  >
                    <ChevronLeft aria-hidden />
                    <span>上一页</span>
                  </Button>
                  <label>
                    <Select
                      label="跳转页码"
                      value={String(currentPage)}
                      options={Array.from({ length: pageCount }, (_, i) => ({
                        value: String(i),
                        label: String(i + 1),
                      }))}
                      onValueChange={(n) => setPage(+n)}
                    />{" "}
                    / {pageCount}
                  </label>
                  <Button
                    type="button"
                    aria-label="下一页"
                    className="v2-file-page-button"
                    disabled={currentPage + 1 >= pageCount}
                    onClick={() => setPage(currentPage + 1)}
                  >
                    <ChevronRight aria-hidden />
                    <span>下一页</span>
                  </Button>
                </div>
              </div>
            </div>
            <div className="v2-detail-track">
              {detail && detailsState !== "closed" && !previewName && (
                <ObjectDetailsPanel
                  closing={detailsState === "closing"}
                  onClose={closeDetails}
                >
                  <h3>{detail.name?.split("/").pop()}</h3>
                  <div className="v2-actions v2-detail-primary-actions">
                    <Button
                      ref={detailPreview}
                      onClick={(event) =>
                        choosePreview(
                          { ...detail, content_type: detailType },
                          event.currentTarget,
                        )
                      }
                      disabled={!canPreviewObject(detail)}
                    >
                      {isAudioObject(detail.name, detailType) ? "试听" : "预览"}
                    </Button>
                    <Button
                      onClick={() => download()}
                      disabled={!can("s3:GetObject", detail.name)}
                    >
                      下载
                    </Button>
                    <WorkspacePopover
                      className="v2-detail-more"
                      label="更多对象操作"
                      trigger={<V2Icon name="objectMore" />}
                    >
                      {text(
                        "分享",
                        () => open("share"),
                        !can("s3:GetObject", detail.name),
                      )}
                      {text(
                        "标签",
                        () => open("tags"),
                        !can("s3:PutObjectTagging", detail.name),
                      )}
                      {text(
                        "版本",
                        () => open("versions"),
                        !can("s3:ListBucketVersions"),
                      )}
                      {text(
                        "删除",
                        () => confirmDelete([detail]),
                        !can("s3:DeleteObject", detail.name),
                      )}
                    </WorkspacePopover>
                  </div>
                  <div className="v2-object-properties">
                    {detailBusy && (
                      <p className="v2-muted" role="status">
                        正在读取详情…
                      </p>
                    )}
                    {detailError && <p role="alert">{detailError}</p>}
                    <dl>
                      <dt>大小</dt>
                      <dd>{bytes(detail.size)}</dd>
                      <dt>修改时间</dt>
                      <dd>{shortDate(detail.last_modified)}</dd>
                      <dt>内容类型</dt>
                      <dd>{detailType || "—"}</dd>
                    </dl>
                    <details key={detail.name}>
                      <summary>对象属性</summary>
                      <dl>
                        <dt>标签</dt>
                        <dd>{Object.keys(detail.tags || {}).length || "无"}</dd>
                        <dt>法律保留</dt>
                        <dd>
                          {detail.legal_hold_status === "ON"
                            ? "已开启"
                            : "已关闭"}
                        </dd>
                        <dt>保留策略</dt>
                        <dd>{detail.retention_mode || "无"}</dd>
                        <dt>ETag</dt>
                        <dd className="v2-etag">
                          {detail.etag || metadata.ETag || "—"}
                        </dd>
                      </dl>
                    </details>
                  </div>
                </ObjectDetailsPanel>
              )}
            </div>
          </div>
        )}
      </main>
      {dialog === "upload" ? (
        <ObjectUpload
          bucket={bucket}
          prefix={prefix}
          onClose={close}
          onDone={refresh}
        />
      ) : (
        dialog && (
          <Modal
            title={
              {
                path: "新建路径",
                rewind: "历史回溯",
                share: "分享 " + detail?.name?.split("/").pop(),
                tags: "对象标签",
                delete: "删除所选对象",
                versions: "对象版本",
                restore: "恢复对象版本",
              }[dialog] || "对象操作"
            }
            description={
              {
                path: "当前位置 · " + bucket + " / " + prefix,
                rewind: "按本地时间查看当时可见的对象。",
                share: "获得链接的人无需登录即可访问，到期后链接失效。",
                tags:
                  (detail?.name || "") +
                  " · " +
                  (Object.keys(detail?.tags || {}).length
                    ? "编辑对象标签"
                    : "当前没有标签"),
                delete: bucket + " · 将删除 " + targets.length + " 项",
                versions: (detail?.name || "") + " · 历史版本",
                restore: "将所选历史版本恢复为当前对象。",
              }[dialog]
            }
            busy={busy && dialog !== "share"}
            onClose={close}
            footer={
              dialog === "versions" ? (
                <>
                  <Button variant="primary" disabled={busy} onClick={close}>
                    关闭
                  </Button>
                </>
              ) : (
                <>
                  <Button onClick={close} disabled={busy}>
                    取消
                  </Button>
                  <Button
                    form="v2-object-form"
                    type="submit"
                    variant={dialog === "delete" ? "secondary" : "primary"}
                    data-tone={dialog === "delete" ? "danger" : undefined}
                    disabled={
                      busy ||
                      (dialog === "share" && !share) ||
                      (dialog === "delete" && !targets.length)
                    }
                  >
                    {busy
                      ? "正在处理…"
                      : dialog === "share"
                        ? "复制链接"
                        : dialog === "delete"
                          ? allVersions
                            ? "永久删除所有版本"
                            : "确认删除"
                          : dialog === "rewind"
                            ? "查看历史对象"
                            : dialog === "restore"
                              ? "恢复版本"
                              : dialog === "path"
                                ? "进入路径"
                                : dialog === "tags"
                                  ? "保存标签"
                                  : "保存"}
                  </Button>
                </>
              )
            }
          >
            {dialogError && (
              <div className="v2-alert" role="alert">
                {dialogError}
              </div>
            )}
            <Form
              id="v2-object-form"
              onSubmit={(e) => {
                e.preventDefault();
                submit();
              }}
            >
              {dialog === "path" && (
                <>
                  <FieldLabel label="路径名称">
                    <Input
                      required
                      value={value}
                      onChange={(e) => setValue(e.target.value)}
                    />
                  </FieldLabel>
                  <p className="v2-muted">进入路径后上传文件，路径才会保留。</p>
                </>
              )}
              {dialog === "rewind" && (
                <>
                  <FieldLabel label="回溯时间">
                    <LocalDateTime value={value} onValueChange={setValue} />
                  </FieldLabel>
                  <p className="v2-muted">
                    仅在存储桶与服务端支持历史版本时可用。
                  </p>
                </>
              )}
              {dialog === "share" && (
                <>
                  <FieldLabel label="有效期">
                    <Select
                      value={maxExpiry ? expires : ""}
                      disabled={busy || !maxExpiry}
                      label="有效期"
                      options={
                        maxExpiry
                          ? expiryChoices(maxExpiry).map((n) => ({
                              value: String(n),
                              label: expiryLabel(n),
                            }))
                          : []
                      }
                      placeholder={busy ? "正在读取时限…" : "时限不可用"}
                      onValueChange={(v) => {
                        setExpires(v);
                        setShare("");
                        setCopied(false);
                        void generateShare(v, ++epoch.current);
                      }}
                    />
                  </FieldLabel>
                  <FieldLabel label="分享链接">
                    <Input
                      readOnly
                      value={share}
                      placeholder="生成链接后显示"
                    />
                  </FieldLabel>
                  {!share && !busy && dialogError && (
                    <Button
                      type="button"
                      onClick={() =>
                        maxExpiry
                          ? generateShare(expires, ++epoch.current)
                          : open("share")
                      }
                    >
                      重试生成链接
                    </Button>
                  )}
                  {copied && (
                    <p className="v2-notice" role="status">
                      链接已复制。
                    </p>
                  )}
                </>
              )}
              {dialog === "tags" && (
                <>
                  <div className="v2-tag-rows">
                    {tags.map(([k, v], i) => (
                      <div key={i}>
                        <FieldLabel label="标签键">
                          <Input
                            required={!!v}
                            placeholder="输入标签键"
                            value={k}
                            onChange={(e) =>
                              setTags((t) =>
                                t.map((x, j) =>
                                  i === j ? [e.target.value, x[1]] : x,
                                ),
                              )
                            }
                          />
                        </FieldLabel>
                        <FieldLabel label="标签值">
                          <Input
                            placeholder="输入标签值"
                            value={v}
                            onChange={(e) =>
                              setTags((t) =>
                                t.map((x, j) =>
                                  i === j ? [x[0], e.target.value] : x,
                                ),
                              )
                            }
                          />
                        </FieldLabel>
                        {(tags.length > 1 || k || v) &&
                          text("移除", () =>
                            setTags((t) => t.filter((x, j) => j !== i)),
                          )}
                      </div>
                    ))}
                  </div>
                  <Button
                    type="button"
                    disabled={tags.length >= 10}
                    onClick={() => setTags((t) => [...t, ["", ""]])}
                  >
                    添加标签
                  </Button>
                </>
              )}
              {dialog === "delete" && (
                <>
                  <ul className="v2-delete-targets">
                    {targets.map((item) => (
                      <li key={item.name}>
                        <bdi>{item.name}</bdi> ·{" "}
                        {item.name!.endsWith("/")
                          ? "递归删除目录下全部对象"
                          : bytes(item.size)}
                        {!allVersions &&
                          item.version_id &&
                          " · 版本 " + item.version_id}
                      </li>
                    ))}
                  </ul>
                  <label className="v2-check">
                    <Checkbox
                      disabled={
                        busy ||
                        targets.some(
                          (item) => !can("s3:DeleteObjectVersion", item.name),
                        )
                      }
                      checked={allVersions}
                      onChange={(e) => setAllVersions(e.target.checked)}
                    />
                    同时删除所有版本
                  </label>
                  <p className={allVersions ? "v2-alert" : "v2-muted"}>
                    {allVersions
                      ? "将永久删除以上对象的所有版本及删除标记，无法撤销。"
                      : "未启用版本控制的对象或指定版本删除后无法恢复。"}
                    保留策略或法律保留可能阻止删除。
                  </p>
                </>
              )}
              {dialog === "versions" && (
                <>
                  <div className="v2-table-wrap">
                    <table className="v2-table mina-versions">
                      <thead>
                        <tr>
                          <th>版本</th>
                          <th>修改时间</th>
                          <th>大小</th>
                        </tr>
                      </thead>
                      <tbody>
                        {versions.map((v) => (
                          <tr
                            key={v.version_id}
                            aria-selected={
                              chosenVersion?.version_id === v.version_id
                            }
                          >
                            <td>
                              {v.is_latest ? (
                                v.is_delete_marker ? (
                                  "当前删除标记"
                                ) : (
                                  "当前版本"
                                )
                              ) : (
                                <Button
                                  variant="ghost"
                                  className="mina-inline"
                                  type="button"
                                  onClick={() => setChosenVersion(v)}
                                >
                                  {v.is_delete_marker ? "删除标记" : "历史版本"}
                                </Button>
                              )}
                            </td>
                            <td>{shortDate(v.last_modified)}</td>
                            <td>{v.is_delete_marker ? "—" : bytes(v.size)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {!versions.length && !busy && (
                    <p className="v2-muted">未找到历史版本。</p>
                  )}
                  <div className="v2-actions">
                    <Button
                      type="button"
                      disabled={
                        !chosenVersion ||
                        !!chosenVersion.is_delete_marker ||
                        !can("s3:PutObject", chosenVersion.name)
                      }
                      onClick={() => setDialog("restore")}
                    >
                      恢复此版本
                    </Button>
                    {chosenVersion && !chosenVersion.is_delete_marker && (
                      <Button
                        type="button"
                        variant="ghost"
                        className="mina-inline"
                        disabled={
                          !can("s3:GetObjectVersion", chosenVersion.name)
                        }
                        onClick={() => download(chosenVersion)}
                      >
                        下载此版本
                      </Button>
                    )}
                  </div>
                  <p className="v2-muted">
                    版本操作取决于存储桶配置和当前权限。
                  </p>
                </>
              )}
              {dialog === "restore" && (
                <>
                  <FieldLabel label="对象">
                    <Input readOnly value={chosenVersion?.name || ""} />
                  </FieldLabel>
                  <FieldLabel label="Version ID">
                    <Input
                      readOnly
                      value={chosenVersion?.version_id || "null"}
                    />
                  </FieldLabel>
                </>
              )}
            </Form>
          </Modal>
        )
      )}
    </>
  );
}

function ObjectName({
  label,
  folder,
  audio,
  canRead,
  onEnter,
  onPreview,
  onDetails,
  onDownload,
}: {
  label: string;
  folder: boolean;
  audio: boolean;
  canRead: boolean;
  onEnter: () => void;
  onDownload: () => void;
  onPreview: (element: HTMLButtonElement) => void;
  onDetails: (element: HTMLButtonElement) => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const trigger = (
    <Button
      ref={ref}
      variant="ghost"
      className="mina-inline v2-file-name"
      aria-haspopup={folder ? undefined : "dialog"}
      onClick={(e) => (folder ? onEnter() : onPreview(e.currentTarget))}
    >
      <V2Icon name={folder ? "folder" : audio ? "objectAudio" : "file"} />
      <span className="v2-file-label">{label}</span>
    </Button>
  );
  if (folder) return trigger;
  return (
    <ContextMenu
      label={label + " 的操作"}
      trigger={trigger}
      items={[
        {
          id: "preview",
          label: audio ? "试听" : "预览",
          disabled: !canRead,
          onSelect: () => {
            if (ref.current) onPreview(ref.current);
          },
        },
        {
          id: "detail",
          label: "详情",
          onSelect: () => {
            if (ref.current) onDetails(ref.current);
          },
        },
        {
          id: "download",
          label: "下载",
          disabled: !canRead,
          onSelect: onDownload,
        },
      ]}
    />
  );
}
