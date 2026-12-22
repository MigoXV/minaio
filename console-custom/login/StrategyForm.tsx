// SPDX-License-Identifier: AGPL-3.0-or-later
import { Form } from "custom/controls/Forms";
import React, { useState } from "react";
import { useSelector } from "react-redux";
import { AppState, useAppDispatch } from "../../store";
import { setAccessKey, setSecretKey } from "./loginSlice";
import { doLoginAsync } from "./loginThunks";
import { RedirectRule } from "api/consoleApi";
import {
  Button,
  Field,
  IconButton,
  Input,
  TextField,
  Loading,
} from "@eacsu/mina-ui";
import { Eye, EyeOff } from "lucide-react";

export default function StrategyForm(_props: {
  redirectRules: RedirectRule[];
}) {
  const dispatch = useAppDispatch();
  const [showPassword, setShowPassword] = useState(false);
  const { accessKey, secretKey, loginSending, loginFailure } = useSelector(
    (s: AppState) => s.login,
  );
  const state = loginSending ? "sending" : loginFailure ? "error" : "default";
  return (
    <Form
      className="av-login-form"
      aria-busy={loginSending}
      onSubmit={(e) => {
        e.preventDefault();
        if (!loginSending && accessKey && secretKey) dispatch(doLoginAsync());
      }}
    >
      <div className="av-login-title">
        <h1>登录控制台</h1>
        <p>访问存储桶、对象与音频工具。</p>
      </div>
      <div className="av-login-credentials">
        <TextField
          label="用户名"
          id="accessKey"
          name="accessKey"
          autoComplete="username"
          placeholder="请输入用户名"
          value={accessKey}
          disabled={loginSending}
          aria-invalid={!!loginFailure}
          required
          aria-describedby="login-feedback"
          onChange={(e) => dispatch(setAccessKey(e.target.value))}
        />
        <Field
          id="secretKey"
          label="密码"
          describedBy="login-feedback"
          renderControl={(props) => (
            <div className="mina-password">
              <Input
                {...props}
                name="secretKey"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                placeholder="请输入密码"
                value={secretKey}
                disabled={loginSending}
                aria-invalid={!!loginFailure}
                required
                onChange={(e) => dispatch(setSecretKey(e.target.value))}
              />
              <IconButton
                label={showPassword ? "隐藏密码" : "显示密码"}
                aria-pressed={showPassword}
                disabled={loginSending}
                onClick={() => setShowPassword(!showPassword)}
              >
                {showPassword ? <EyeOff /> : <Eye />}
              </IconButton>
            </div>
          )}
        />
      </div>
      <Button
        variant="primary"
        id="do-login"
        type="submit"
        disabled={loginSending}
      >
        {loginSending ? "登录中…" : "登录"}
      </Button>
      <div
        id="login-feedback"
        className="av-login-feedback"
        data-state={state}
        aria-live="polite"
        aria-atomic="true"
      >
        {loginSending ? (
          <Loading label="正在验证凭据，请稍候。" />
        ) : loginFailure ? (
          <>
            <p role="alert">{loginFailure.message}</p>
          </>
        ) : (
          <p>使用管理员分配的用户名和密码登录。</p>
        )}
      </div>
    </Form>
  );
}
