// SPDX-License-Identifier: AGPL-3.0-or-later
import React from "react";
const Workbench = React.lazy(() => import("./MinaAudio"));
export interface Props {
  path: string;
  size?: number;
  name?: string;
  bucket?: string;
  onClose?: () => void;
  onLoad: () => void;
  downloadFile: () => void;
}
export default function PreviewAudio(props: Props) {
  return (
    <div data-testid="audio-preview">
      <React.Suspense fallback="正在加载音频工作台…">
        <Workbench key={props.path} {...props} />
      </React.Suspense>
    </div>
  );
}
