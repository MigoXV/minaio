// SPDX-License-Identifier: AGPL-3.0-or-later
import React, { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useSelector } from "react-redux";
import { AppState, useAppDispatch } from "../../store";
import { setHelpName } from "../../systemSlice";
import { getFetchConfigurationAsync } from "./loginThunks";
import { resetForm } from "./loginSlice";
import { loginStrategyType } from "./login.types";
import LoginCurves from "./LoginCurves";
import StrategyForm from "./StrategyForm";
import { Button, Card, Loading, ThemeToggle } from "@eacsu/mina-ui";
import ProjectBrand from "custom/ProjectBrand";
import "custom/login.css";

export const getTargetPath = () => {
  const target = localStorage.getItem("redirect-path") || "/browser";
  localStorage.removeItem("redirect-path");
  return target;
};

export default function Login() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const { loginStrategy, loadingFetchConfiguration, navigateTo } = useSelector(
    (s: AppState) => s.login,
  );
  useEffect(() => {
    dispatch(getFetchConfigurationAsync());
    dispatch(setHelpName("login"));
  }, [dispatch]);
  useEffect(() => {
    if (navigateTo) {
      dispatch(resetForm());
      navigate(navigateTo);
    }
  }, [navigateTo, dispatch, navigate]);
  return (
    <main className="av-login" aria-label="登录控制台">
      <LoginCurves />
      <header className="av-login-header">
        <ProjectBrand />
        <ThemeToggle />
      </header>
      <div className="av-login-center">
        <Card outlined className="mina-login-card">
          {loginStrategy.loginStrategy === loginStrategyType.form ? (
            <StrategyForm redirectRules={loginStrategy.redirectRules || []} />
          ) : (
            <div className="av-login-service" aria-live="polite">
              <h1>登录控制台</h1>
              {loadingFetchConfiguration ? (
                <Loading label="正在连接服务…" />
              ) : (
                <>
                  <p role="alert">暂时无法连接服务，请稍后重试。</p>
                  <Button
                    onClick={() => dispatch(getFetchConfigurationAsync())}
                  >
                    重试
                  </Button>
                </>
              )}
            </div>
          )}
        </Card>
      </div>
      <footer className="av-login-help">
        <a
          href="https://docs.min.io/community/minio-object-store/index.html?ref=con"
          target="_blank"
          rel="noopener noreferrer"
        >
          使用文档
        </a>
        <a
          href="https://github.com/MigoXV/minaio"
          target="_blank"
          rel="noopener noreferrer"
        >
          GitHub
        </a>
        <a
          href="https://github.com/MigoXV/minaio/issues"
          target="_blank"
          rel="noopener noreferrer"
        >
          技术支持
        </a>
        <a
          href="https://github.com/MigoXV/minaio/releases"
          target="_blank"
          rel="noopener noreferrer"
        >
          发布
        </a>
      </footer>
    </main>
  );
}
