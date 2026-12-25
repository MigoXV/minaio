// SPDX-License-Identifier: AGPL-3.0-or-later
import React, { Suspense, useEffect } from "react";
import { Button, Loading, TopBar, useToast } from "@eacsu/mina-ui";
import { useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import { AppState, useAppDispatch } from "../store";
import { resetSystem, setSnackBarMessage } from "../systemSlice";
import { selFeatures, resetSession } from "../screens/Console/consoleSlice";
import Console from "../screens/Console/Console";
import TrafficMonitor from "../screens/Console/Common/ObjectManager/TrafficMonitor";
import LicenseConsent from "./LicenseConsentV2";
import ProjectBrand from "./ProjectBrand";
import CommandBar from "./CommandBar";
import { Progress } from "./controls/Progress";

const Browser = React.lazy(() => import("./BrowserWorkspace"));

function Feedback() {
  const notify = useToast();
  const dispatch = useAppDispatch();
  const message = useSelector((s: AppState) => s.system.snackBar);
  const percent = useSelector((s: AppState) => s.system.loadingProgress);
  useEffect(() => {
    if (!message.message) return;
    notify({
      title: message.message,
      description: message.detailedErrorMsg || undefined,
      tone: message.type === "error" ? "error" : "info",
    });
    dispatch(setSnackBarMessage(""));
  }, [message, dispatch, notify]);
  return percent < 100 ? (
    <div className="mina-route-progress">
      <Progress value={percent} aria-label="加载进度" />
    </div>
  ) : null;
}

function Anonymous() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  return (
    <div className="v2-console">
      <TopBar
        brand={<ProjectBrand />}
        actions={
          <Button
            id="go-to-login"
            onClick={() => {
              dispatch(resetSession());
              dispatch(resetSystem());
              navigate("/login", { replace: true });
            }}
          >
            登录
          </Button>
        }
      />
      <div className="v2-workspace">
        <div className="v2-workspace-content">
          <Suspense fallback={<Loading label="正在加载…" />}>
            <Browser />
          </Suspense>
        </div>
      </div>
    </div>
  );
}

export default function ConsoleEntry() {
  const features = useSelector(selFeatures);
  const anonymous = useSelector((s: AppState) => s.system.anonymousMode);
  const menu = !features?.includes("hide-menu") && !anonymous;
  return (
    <>
      <TrafficMonitor />
      <Feedback />
      {menu && (
        <>
          <CommandBar
            browserOnly={!!features?.includes("object-browser-only")}
          />
          <LicenseConsent />
        </>
      )}
      {anonymous ? <Anonymous /> : <Console />}
    </>
  );
}
