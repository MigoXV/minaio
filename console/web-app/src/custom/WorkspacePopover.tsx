// SPDX-License-Identifier: AGPL-3.0-or-later
import React, { useState } from "react";
import { Button, Dropdown, Popover, type MenuAction } from "@eacsu/mina-ui";

type ActionProps = {
  children: React.ReactNode;
  disabled?: boolean;
  onClick?: () => void;
};
type Props = {
  label: string;
  trigger: React.ReactNode;
  className: string;
  children: React.ReactNode;
};
export function SiblingPopover({ label, trigger, className, children }: Props) {
  const [open, setOpen] = useState(false);
  const control = (
    <Button variant="ghost" className={className} aria-label={label}>
      {trigger}
    </Button>
  );
  return (
    <Popover
      trigger={control}
      label={label}
      open={open}
      onOpenChange={setOpen}
      align="start"
    >
      <div
        className="mina-siblings"
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("button,a")) setOpen(false);
        }}
        onKeyDown={(e) => {
          const list = Array.from(
            e.currentTarget.querySelectorAll<HTMLElement>(
              "button:enabled,a[href]",
            ),
          );
          if (
            !list.length ||
            !["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)
          )
            return;
          e.preventDefault();
          const current = list.indexOf(document.activeElement as HTMLElement);
          list[
            e.key === "Home"
              ? 0
              : e.key === "End"
                ? list.length - 1
                : (current + list.length + (e.key === "ArrowDown" ? 1 : -1)) %
                  list.length
          ].focus();
        }}
      >
        {children}
      </div>
    </Popover>
  );
}
export default function WorkspacePopover({
  label,
  trigger,
  className,
  children,
}: Props) {
  const control = (
    <Button variant="ghost" className={className} aria-label={label}>
      {trigger}
    </Button>
  );
  // Reuse the same actions for compact menus and the inline desktop toolbar.
  const items: MenuAction[] = React.Children.toArray(children).flatMap(
    (node, i) => {
      if (!React.isValidElement<ActionProps>(node)) return [];
      const caption = String(node.props.children);
      return [
        {
          id: String(i),
          label: caption,
          disabled: node.props.disabled,
          tone: /^(删除|移除|停用|撤销)/.test(caption)
            ? ("danger" as const)
            : ("default" as const),
          onSelect: () => node.props.onClick?.(),
        },
      ];
    },
  );
  return <Dropdown label={label} trigger={control} items={items} />;
}
