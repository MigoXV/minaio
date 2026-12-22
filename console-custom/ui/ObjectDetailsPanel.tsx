// SPDX-License-Identifier: AGPL-3.0-or-later
import React from "react";
import { Drawer, IconButton, Tooltip } from "@eacsu/mina-ui";
import { X } from "lucide-react";
import { useCompact } from "./V2";

export default function ObjectDetailsPanel({
  children,
  closing,
  onClose,
}: {
  children: React.ReactNode;
  closing: boolean;
  onClose: () => void;
}) {
  const compact = useCompact();
  if (compact)
    return (
      <Drawer
        open={!closing}
        side="bottom"
        title="对象详情"
        closeLabel="关闭对象详情"
        onOpenChange={(v) => {
          if (!v) onClose();
        }}
      >
        <div className="mina-detail">{children}</div>
      </Drawer>
    );
  return (
    <aside
      className="v2-object-details mina-detail"
      aria-label="对象详情"
      inert={closing}
    >
      <header>
        <h2>对象详情</h2>
        <Tooltip
          content="关闭对象详情"
          trigger={
            <IconButton label="关闭对象详情" onClick={onClose}>
              <X />
            </IconButton>
          }
        />
      </header>
      {children}
    </aside>
  );
}
