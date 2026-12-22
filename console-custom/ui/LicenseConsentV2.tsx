// SPDX-License-Identifier: AGPL-3.0-or-later
import React, { useState } from "react";
import { useSelector } from "react-redux";
import { AppState, useAppDispatch } from "../store";
import { setAcknowledgeLicense } from "../systemSlice";
import { setLicenseConsent } from "../screens/Console/License/utils";
import LicenseFAQ from "../screens/Console/License/LicenseFAQ";
import { Button, Dialog } from "@eacsu/mina-ui";
export default function LicenseConsentV2() {
  const dispatch = useAppDispatch(),
    ack = useSelector((s: AppState) => s.system.licenseAcknowledged),
    [faq, setFaq] = useState(false);
  if (ack) return null;
  return (
    <Dialog
      open
      title="许可确认"
      dismissible={false}
      onOpenChange={() => {}}
      description="确认后继续使用控制台，取消将退出当前登录。"
      footer={
        <>
          <Button onClick={() => window.location.assign("/logout")}>
            取消并退出登录
          </Button>
          <Button
            variant="primary"
            id="acknowledge-confirm"
            onClick={() => {
              setLicenseConsent();
              dispatch(setAcknowledgeLicense(true));
            }}
          >
            确认并继续
          </Button>
        </>
      }
    >
      <div className="mina-consent">
        <p>
          MinaIO is licensed under the GNU Affero General Public License v3.
        </p>
        <p>
          Please review the license statement before continuing. Community and
          Enterprise editions have different terms and intended uses.
        </p>
        <Button
          variant="ghost"
          onClick={() => setFaq(!faq)}
          aria-expanded={faq}
        >
          Frequently Asked Questions
        </Button>
        {faq && (
          <div className="v2-license-faq">
            <p>
              By using this software, you acknowledge that MinaIO software is
              licensed under the{" "}
              <a
                href="https://www.gnu.org/licenses/agpl-3.0.html"
                target="_blank"
                rel="noreferrer"
              >
                GNU AGPL v3
              </a>
              , for which, the full text can be found here:
              https://www.gnu.org/licenses/agpl-3.0.html.
            </p>
            <p>
              Please review the terms carefully and ensure you are in compliance
              with the obligations of the license. If you are not able to
              satisfy the license obligations, we offer a commercial license
              which is available here:{" "}
              <a
                href="https://min.io/signup?ref=con"
                target="_blank"
                rel="noreferrer"
              >
                https://min.io/signup.
              </a>
            </p>
            <LicenseFAQ />
          </div>
        )}
      </div>
    </Dialog>
  );
}
