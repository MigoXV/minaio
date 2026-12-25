// SPDX-License-Identifier: AGPL-3.0-or-later
import { Form } from "custom/controls/Forms";
import React, { useEffect, useRef, useState } from "react";
import {
  Button,
  CardGrid,
  Dialog,
  IconButton,
  Loading,
  SearchInput,
  TextField,
  Toolbar,
  Tooltip,
  useToast,
} from "@eacsu/mina-ui";
import { Database, Plus, RefreshCw } from "lucide-react";
import { api } from "../api";
import type { Bucket } from "../api/consoleApi";
import BucketCard from "./BucketCard";
import { errorMessage } from "./V2";

type Props = {
  buckets: Bucket[];
  error: string;
  loading: boolean;
  canCreate: boolean;
  requestCreate?: boolean;
  refresh: () => void;
};

export default function BucketDirectory({
  buckets,
  error,
  loading,
  canCreate,
  requestCreate,
  refresh,
}: Props) {
  const [filter, setFilter] = useState("");
  const [create, setCreate] = useState(!!requestCreate && canCreate);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const [created, setCreated] = useState<{
    name: string;
    attempts: number;
  } | null>(null);
  // AccountInfo can serve the previous one-second bucket cache while it
  // refreshes. Only reconcile a successful create that hasn't appeared yet.
  useEffect(() => {
    if (!created || loading) return;
    if (
      error ||
      buckets.some((b) => b.name === created.name) ||
      created.attempts >= 2
    ) {
      setCreated(null);
      return;
    }
    const retry = window.setTimeout(() => {
      setCreated({ ...created, attempts: created.attempts + 1 });
      refresh();
    }, 1100);
    return () => window.clearTimeout(retry);
  }, [buckets, created, error, loading, refresh]);
  const trigger = useRef<HTMLButtonElement>(null);
  const notify = useToast();
  const query = filter.trim().toLowerCase();
  const matches = buckets.filter((b) => b.name.toLowerCase().includes(query));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || !canCreate) return;
    setBusy(true);
    setFailure("");
    try {
      await api.buckets.makeBucket({ name });
      setCreate(false);
      setFilter("");
      setCreated({ name, attempts: 0 });
      refresh();
      notify({ title: "已创建存储桶", description: name, tone: "success" });
    } catch (err) {
      setFailure(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <main className="mina-page mina-directory">
      <header className="mina-heading">
        <h1>存储桶</h1>
        {canCreate && (
          <Button
            variant="primary"
            ref={trigger}
            onClick={() => {
              setName("");
              setFailure("");
              setCreate(true);
            }}
          >
            <Plus aria-hidden />
            创建存储桶
          </Button>
        )}
      </header>
      <Toolbar label="筛选和刷新存储桶">
        <SearchInput
          aria-label="筛选存储桶"
          placeholder="筛选存储桶"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        <Tooltip
          content="刷新"
          trigger={
            <IconButton label="刷新" disabled={loading} onClick={refresh}>
              <RefreshCw />
            </IconButton>
          }
        />
        <span className="mina-muted" role="status">
          {loading ? "" : error ? "" : matches.length + " 个存储桶"}
        </span>
      </Toolbar>
      {loading ? (
        <Loading label="正在加载存储桶…" />
      ) : error ? (
        <div role="alert" className="mina-empty">
          <h2>无法加载存储桶</h2>
          <p>{error}</p>
          <Button onClick={refresh}>重新加载</Button>
        </div>
      ) : matches.length ? (
        <CardGrid aria-label="存储桶列表">
          {matches.map((b) => (
            <BucketCard key={b.name} bucket={b} />
          ))}
        </CardGrid>
      ) : (
        <div className="mina-empty">
          <Database aria-hidden />
          <h2>{query ? "没有匹配的存储桶" : "尚无存储桶"}</h2>
          {query ? (
            <Button onClick={() => setFilter("")}>清除筛选</Button>
          ) : (
            canCreate && <p>创建存储桶后，即可上传对象。</p>
          )}
        </div>
      )}
      <Dialog
        open={create}
        onOpenChange={setCreate}
        title="创建存储桶"
        busy={busy}
        returnFocusTo={trigger.current}
        description="为对象创建一个独立的存储空间。"
        footer={
          <>
            <Button disabled={busy} onClick={() => setCreate(false)}>
              取消
            </Button>
            <Button
              form="new-bucket"
              type="submit"
              variant="primary"
              disabled={busy}
            >
              {busy ? "正在创建…" : "创建存储桶"}
            </Button>
          </>
        }
      >
        <Form id="new-bucket" onSubmit={submit}>
          <TextField
            label="存储桶名称"
            description="使用 3 到 63 个小写字母、数字、点或连字符，以字母或数字开头和结尾。"
            required
            minLength={3}
            maxLength={63}
            placeholder="输入存储桶名称"
            pattern="[a-z0-9][a-z0-9.\-]*[a-z0-9]"
            value={name}
            disabled={busy}
            error={failure}
            onChange={(e) => {
              setFailure("");
              setName(e.target.value);
            }}
          />
        </Form>
      </Dialog>
    </main>
  );
}
