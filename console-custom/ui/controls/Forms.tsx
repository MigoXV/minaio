// SPDX-License-Identifier: AGPL-3.0-or-later
import React, { useId, useRef, useState } from "react";
import { Button, Input, Popover, IconButton, Select } from "@eacsu/mina-ui";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { calendarDays, formatLocal, parseLocal, jsonIssue } from "./values";

type FormProps = React.ComponentPropsWithRef<"form">;
export function Form({ children, onSubmit, ...props }: FormProps) {
  const [message, setMessage] = useState("");
  const id = useId();
  return (
    <form
      {...props}
      noValidate
      onInput={() => setMessage("")}
      onSubmit={(event) => {
        const form = event.currentTarget;
        if (!form.checkValidity()) {
          event.preventDefault();
          const invalid = form.querySelector<
            HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
          >(":invalid");
          const focus =
            invalid
              ?.closest(".mi-field")
              ?.querySelector<HTMLElement>(
                '[role="combobox"],input:not([type=hidden]),textarea',
              ) ?? invalid;
          focus?.focus();
          const label =
            invalid?.labels?.[0]?.textContent ||
            focus?.getAttribute("aria-label") ||
            "当前字段";
          const reason = invalid?.validity.valueMissing
            ? "不能为空"
            : invalid?.validity.tooShort && "minLength" in invalid
              ? "至少需要 " + invalid.minLength + " 个字符"
              : invalid?.validity.customError
                ? invalid.validationMessage
                : "格式不正确";
          setMessage(label + " · " + reason);
          return;
        }
        setMessage("");
        onSubmit?.(event);
      }}
    >
      {children}
      {message && (
        <div id={id} role="alert" className="mi-field-error">
          {message}
        </div>
      )}
    </form>
  );
}
export function TextArea({
  className = "",
  ...props
}: React.ComponentPropsWithRef<"textarea">) {
  return (
    <textarea {...props} className={"mi-input mina-textarea " + className} />
  );
}
export function JsonEditor({
  className = "",
  value,
  ...props
}: React.ComponentPropsWithRef<"textarea">) {
  const code = String(value ?? "");
  const lineNums = useRef<HTMLDivElement>(null);
  const issue = jsonIssue(code);
  const id = useId();
  return (
    <div className="mina-editor">
      <div className="mina-editor-frame">
        <div ref={lineNums} aria-hidden>
          {code
            .split("\n")
            .map((_, i) => i + 1)
            .join("\n")}
        </div>
        <TextArea
          {...props}
          value={code}
          spellCheck={false}
          wrap="off"
          aria-invalid={!!issue}
          aria-describedby={issue ? id : props["aria-describedby"]}
          className={className}
          onScroll={(e) => {
            if (lineNums.current)
              lineNums.current.scrollTop = e.currentTarget.scrollTop;
          }}
        />
      </div>
      {issue && (
        <span className="mi-field-error" id={id} role="status">
          {issue}
        </span>
      )}
    </div>
  );
}
const two = (v: number) => String(v).padStart(2, "0");
export function LocalDateTime({
  value,
  onValueChange,
  ...props
}: {
  value: string;
  onValueChange: (v: string) => void;
  id?: string;
  "aria-labelledby"?: string;
}) {
  const selected = parseLocal(value);
  const [month, setMonth] = useState(() => selected ?? new Date());
  const [open, setOpen] = useState(false);
  const now = new Date();
  const date = selected ?? now;
  const yr = month.getFullYear(),
    mo = month.getMonth();
  const days = calendarDays(yr, mo);
  function move(delta: number) {
    setMonth(new Date(yr, mo + delta, 1));
  }
  function choose(day: Date) {
    const val = new Date(
      day.getFullYear(),
      day.getMonth(),
      day.getDate(),
      date.getHours(),
      date.getMinutes(),
      date.getSeconds(),
    );
    onValueChange(formatLocal(val > now ? now : val));
    setOpen(false);
  }
  const invalid = !selected || selected > now;
  return (
    <div className="mina-datetime">
      <div>
        <Input
          {...props}
          ref={(node) => {
            node?.setCustomValidity(
              invalid ? "请输入有效的本地时间，不能晚于当前时间。" : "",
            );
          }}
          required
          placeholder="YYYY-MM-DD HH:mm:ss"
          value={value.replace("T", " ")}
          onChange={(e) => onValueChange(e.target.value.replace(" ", "T"))}
          aria-invalid={invalid}
        />
        <Popover
          surface="solid"
          label="选择日期"
          align="end"
          open={open}
          onOpenChange={(next) => {
            if (next && selected) setMonth(selected);
            setOpen(next);
          }}
          trigger={
            <IconButton label="选择日期">
              <CalendarDays />
            </IconButton>
          }
        >
          <div className="mina-calendar">
            <header>
              <IconButton label="上个月" onClick={() => move(-1)}>
                <ChevronLeft />
              </IconButton>
              <Input
                aria-label="年份"
                type="number"
                numberStyle="plain"
                min={1000}
                max={now.getFullYear()}
                key={yr}
                defaultValue={yr}
                onBlur={(e) => {
                  e.target.value = String(yr);
                }}
                onChange={(e) => {
                  let y = Number(e.target.value);
                  if (y > 999 && y <= now.getFullYear())
                    setMonth(new Date(y, mo, 1));
                }}
              />
              <Select
                label="月份"
                options={Array.from({ length: 12 }, (_, i) => ({
                  value: String(i),
                  label: i + 1 + "月",
                }))}
                value={String(mo)}
                onValueChange={(m) => setMonth(new Date(yr, +m, 1))}
              />
              <IconButton
                label="下个月"
                disabled={new Date(yr, mo + 1, 1) > now}
                onClick={() => move(1)}
              >
                <ChevronRight />
              </IconButton>
            </header>
            <div className="mina-days">
              {Array.from("一二三四五六日", (s) => (
                <span key={s}>{s}</span>
              ))}
              {days.map((day) => (
                <Button
                  key={day.toISOString()}
                  variant="ghost"
                  aria-label={formatLocal(day).slice(0, 10)}
                  selected={
                    !!selected && selected.toDateString() === day.toDateString()
                  }
                  disabled={day > now}
                  data-outside={day.getMonth() !== mo}
                  onClick={() => choose(day)}
                >
                  {day.getDate()}
                </Button>
              ))}
            </div>
          </div>
        </Popover>
      </div>
      <div>
        {["小时", "分钟", "秒"].map((label, i) => (
          <Select
            key={label}
            label={label}
            options={Array.from({ length: i ? 60 : 24 }, (_, n) => ({
              value: two(n),
              label: two(n),
            }))}
            value={two(
              [date.getHours(), date.getMinutes(), date.getSeconds()][i],
            )}
            onValueChange={(num) => {
              const dt = formatLocal(date),
                start = 11 + i * 3;
              onValueChange(dt.slice(0, start) + num + dt.slice(start + 2));
            }}
          />
        ))}
        <Button
          variant="ghost"
          onClick={() => {
            setMonth(new Date());
            onValueChange(formatLocal(new Date()));
          }}
        >
          现在
        </Button>
      </div>
      {invalid && (
        <span role="status" className="mi-field-error">
          请按年-月-日 时:分:秒填写，不得晚于当前时间。
        </span>
      )}
    </div>
  );
}
