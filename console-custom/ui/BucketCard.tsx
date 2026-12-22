// SPDX-License-Identifier: AGPL-3.0-or-later
import React from "react";
import { Link, useNavigate } from "react-router-dom";
import { CardAction, IconButton, ResourceCard, Tooltip } from "@eacsu/mina-ui";
import { Database, Files, HardDrive, Settings2 } from "lucide-react";
import { hasPermission } from "../common/SecureComponent";
import type { Bucket } from "../api/consoleApi";
import { bytes } from "./V2";

export default function BucketCard({ bucket }: { bucket: Bucket }) {
  const name = encodeURIComponent(bucket.name);
  const path = "/browser/" + name;
  const versioning = bucket.details?.versioningSuspended
    ? "版本控制已暂停"
    : bucket.details?.versioning === undefined
      ? "版本控制未知"
      : bucket.details.versioning
        ? "版本控制已启用"
        : "版本控制未启用";
  const access =
    bucket.access?.toLowerCase() === "private"
      ? "私有"
      : bucket.access ||
        (bucket.rw_access?.read && bucket.rw_access.write
          ? "可读写"
          : bucket.rw_access?.read
            ? "可读"
            : bucket.rw_access?.write
              ? "可写"
              : "访问权限未知");
  const navigate = useNavigate();
  const config = hasPermission(
    bucket.name,
    ["s3:GetBucketPolicy", "s3:GetBucketVersioning"],
    true,
  );
  const stats = [];
  if (bucket.objects !== undefined)
    stats.push({
      icon: <Files />,
      value: bucket.objects.toLocaleString("zh-CN") + " 个对象",
      label: "对象数量",
    });
  if (bucket.size !== undefined)
    stats.push({
      icon: <HardDrive />,
      value: bytes(bucket.size),
      label: "已用容量",
    });
  return (
    <ResourceCard
      title={bucket.name}
      leading={<Database aria-hidden />}
      renderAction={(title) => (
        <CardAction asChild>
          <Link to={path}>{title}</Link>
        </CardAction>
      )}
      actions={
        config && (
          <Tooltip
            content="查看配置"
            trigger={
              <IconButton
                label={"配置 " + bucket.name}
                onClick={() => navigate("/manage/buckets/" + name)}
              >
                <Settings2 />
              </IconButton>
            }
          />
        )
      }
      meta={[access, versioning]}
      stats={stats}
      trailing={stats.length ? undefined : "暂无对象统计"}
    />
  );
}
