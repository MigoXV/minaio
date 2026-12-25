// SPDX-License-Identifier: AGPL-3.0-or-later
import { Tooltip, Button, Slider } from "@eacsu/mina-ui";
import React, {
  lazy,
  Suspense,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Document, Page, pdfjs } from "react-pdf";
import { api } from "../api";
import { BucketObject } from "../api/consoleApi";
import PreviewAudio from "../screens/Console/Buckets/ListBuckets/Objects/Preview/PreviewAudio";
import { State, V2Icon } from "./V2";
import { objectURL } from "./BrowserWorkspace";
import { isAudioObject } from "./objectListing";
import { knownBinary } from "./textPreview";
import videoPlayIcon from "./assets/v2/v2-video-play.svg";
import "./objectPreview.css";
pdfjs.GlobalWorkerOptions.workerSrc = "/scripts/pdf.worker.min.mjs";
const TextPreview = lazy(() => import("./TextPreview"));
export default function ObjectPreview({
  bucket,
  object,
  loading,
  onPrevious,
  onNext,
  onClose,
  download,
}: {
  bucket: string;
  object: BucketObject;
  loading: boolean;
  onPrevious?: () => void;
  onNext?: () => void;
  onClose: () => void;
  download: () => void;
}) {
  const name = object.name || "";
  const [resolvedType, setResolvedType] = useState<string | null>(null);
  useEffect(() => {
    if (object.content_type || isAudioObject(name)) return;
    const request = new AbortController();
    api.buckets
      .getObjectMetadata(
        bucket,
        {
          prefix: name,
          versionID: object.version_id || "",
        },
        { signal: request.signal },
      )
      .then(({ data }) => {
        if (request.signal.aborted) return;
        const metadata = data.objectMetadata;
        setResolvedType(
          String(
            metadata?.["Content-Type"] || metadata?.["content-type"] || "",
          ),
        );
      })
      .catch(() => {
        if (!request.signal.aborted) setResolvedType("");
      });
    return () => request.abort();
  }, [bucket, name, object.content_type, object.version_id]);
  const type = object.content_type || resolvedType || "";
  if (isAudioObject(name, type)) {
    const path = objectURL(bucket, name, object.version_id, true);
    return (
      <PreviewAudio
        key={path}
        path={path}
        name={name}
        size={object.size}
        onLoad={() => {}}
        onClose={onClose}
        downloadFile={download}
      />
    );
  }
  return (
    <FileDialog
      {...{
        bucket,
        object: { ...object, content_type: type },
        loading: loading || (!object.content_type && resolvedType === null),
        onPrevious,
        onNext,
        onClose,
        download,
      }}
    />
  );
}

function FileDialog({
  bucket,
  object,
  loading,
  onPrevious,
  onNext,
  onClose,
  download,
}: React.ComponentProps<typeof ObjectPreview>) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const backdropPointer = useRef(false);
  const name = object.name || "";
  const filename = name.split("/").pop() || name;
  const version = object.version_id || "";

  useLayoutEffect(() => {
    panel.current?.focus({ preventScroll: true });
  }, []);
  useLayoutEffect(() => {
    if (body.current) body.current.scrollTop = 0;
  }, [bucket, name, version]);

  return (
    <div
      className="mi-modal-mask v2-preview-layer"
      onPointerDown={(event) => {
        backdropPointer.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        if (backdropPointer.current && event.target === event.currentTarget)
          onClose();
      }}
    >
      <div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        className="v2-preview"
        aria-labelledby={titleId}
        onKeyDown={(event) => {
          const target = event.target as HTMLElement;
          if (
            event.defaultPrevented ||
            target.closest(
              "[role='dialog'], [role='alertdialog'], [role='listbox'], [role='menu']",
            ) !== event.currentTarget
          )
            return;
          if (event.key === "Escape") {
            event.preventDefault();
            onClose();
            return;
          }
          if (
            event.altKey ||
            event.ctrlKey ||
            event.metaKey ||
            event.shiftKey ||
            target.closest(
              "input, select, textarea, [role='slider'], [role='combobox'], [contenteditable], [role='tab'], audio, video",
            )
          )
            return;
          const move =
            event.key === "ArrowLeft"
              ? onPrevious
              : event.key === "ArrowRight"
                ? onNext
                : undefined;
          if (move) {
            event.preventDefault();
            move();
          }
        }}
      >
        <header className="v2-preview-header">
          <h2 id={titleId} aria-live="polite">
            {filename}
          </h2>
          <div className="v2-preview-actions">
            <div
              className="v2-preview-navigation"
              role="group"
              aria-label="切换预览对象"
            >
              <Tooltip
                content="上一个对象（←）"
                trigger={
                  <Button
                    type="button"
                    variant="ghost"
                    aria-label="上一个对象"
                    disabled={!onPrevious}
                    onClick={onPrevious}
                  >
                    <V2Icon name="next" size={16} />
                  </Button>
                }
              />
              <Tooltip
                content="下一个对象（→）"
                trigger={
                  <Button
                    type="button"
                    variant="ghost"
                    aria-label="下一个对象"
                    disabled={!onNext}
                    onClick={onNext}
                  >
                    <V2Icon name="next" size={16} />
                  </Button>
                }
              />
            </div>
            <Button type="button" variant="ghost" onClick={download}>
              下载
            </Button>
          </div>
          <Tooltip
            content="关闭预览（Esc）"
            trigger={
              <Button
                type="button"
                variant="ghost"
                className="v2-preview-close"
                aria-label="关闭预览"
                onClick={onClose}
              >
                <V2Icon name="close" size={16} />
              </Button>
            }
          />
        </header>
        <div className="v2-preview-body" ref={body}>
          {loading ? (
            <p className="v2-preview-status" role="status">
              正在读取文件信息…
            </p>
          ) : (
            <PreviewContent
              key={JSON.stringify([bucket, name, version])}
              bucket={bucket}
              object={object}
              download={download}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function PreviewContent({
  bucket,
  object,
  download,
}: {
  bucket: string;
  object: BucketObject;
  download: () => void;
}) {
  const name = object.name || "",
    path = objectURL(bucket, name, object.version_id, true);
  const type = object.content_type || "";
  const ext = name.split(".").pop()?.toLowerCase() || "",
    pdf = type === "application/pdf" || ext === "pdf",
    video = type.startsWith("video/") || ["mp4", "webm", "mov"].includes(ext),
    picture =
      type.startsWith("image/") ||
      ["png", "jpg", "jpeg", "gif", "webp", "svg", "avif"].includes(ext);
  const [error, setError] = useState(""),
    [pages, setPages] = useState(0),
    [page, setPage] = useState(1),
    [width, setWidth] = useState(600),
    [playing, setPlaying] = useState(false),
    [videoTime, setVideoTime] = useState(0),
    [videoDuration, setVideoDuration] = useState(0);
  const videoRef = useRef<HTMLVideoElement>(null);
  const toggleVideo = () => {
    if (!videoRef.current) return;
    if (videoRef.current.paused)
      void videoRef.current
        .play()
        .catch(() => setError("浏览器无法播放此视频编码，请下载后查看。"));
    else videoRef.current.pause();
  };
  const clock = (n: number) =>
    String(Math.floor(n / 60)).padStart(2, "0") +
    ":" +
    String(Math.floor(n % 60)).padStart(2, "0");
  const frame = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const media = videoRef.current;
    return () => media?.pause();
  }, [video]);
  useEffect(() => {
    if (!pdf || !frame.current) return;
    const ro = new ResizeObserver((entries) =>
      setWidth(Math.min(520, Math.floor(entries[0].contentRect.width))),
    );
    ro.observe(frame.current);
    return () => ro.disconnect();
  }, [pdf]);
  return (
    <>
      {error ? (
        <State
          title="无法预览此文件"
          error
          action={<Button onClick={download}>下载文件</Button>}
        >
          {error}
        </State>
      ) : picture ? (
        <>
          <div ref={frame} className="v2-media-stage v2-image-stage">
            <img
              src={path}
              alt={name}
              onError={() => setError("图片无法读取，请下载后查看。")}
            />
          </div>
        </>
      ) : pdf ? (
        <>
          <div ref={frame} className="v2-media-stage v2-pdf-stage">
            <Document
              file={path}
              loading={<p role="status">正在加载文档…</p>}
              onLoadSuccess={({ numPages }) => setPages(numPages)}
              onLoadError={() => setError("PDF 无法读取，请下载后查看。")}
            >
              <Page
                pageNumber={page}
                width={width}
                renderAnnotationLayer={false}
                renderTextLayer={false}
                onRenderError={() => setError("此页无法渲染，请下载后查看。")}
              />
            </Document>
          </div>
          <div className="v2-media-controls">
            <Button
              variant="ghost"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
            >
              上一页
            </Button>
            <span>
              第 {page} 页 / 共 {pages || "—"} 页
            </span>
            <Button
              variant="ghost"
              disabled={page >= pages}
              onClick={() => setPage((p) => p + 1)}
            >
              下一页
            </Button>
          </div>
        </>
      ) : video ? (
        <>
          <div className="v2-media-stage v2-video-stage">
            <video
              ref={videoRef}
              preload="metadata"
              src={path}
              onLoadedMetadata={() =>
                setVideoDuration(videoRef.current?.duration || 0)
              }
              onTimeUpdate={() =>
                setVideoTime(videoRef.current?.currentTime || 0)
              }
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onClick={toggleVideo}
              onError={() =>
                setError("浏览器无法播放此视频编码，请下载后查看。")
              }
            />
            {!playing && (
              <Button
                className="v2-video-overlay"
                aria-label="播放视频"
                onClick={toggleVideo}
              >
                <span
                  style={{
                    maskImage: "url(" + videoPlayIcon + ")",
                    WebkitMaskImage: "url(" + videoPlayIcon + ")",
                  }}
                />
                {name.split("/").pop()}
              </Button>
            )}
          </div>
          <div className="v2-media-controls v2-video-controls">
            <Button onClick={toggleVideo}>{playing ? "暂停" : "播放"}</Button>
            <label className="v2-video-position">
              {clock(videoTime)} / {clock(videoDuration)}
              <Slider
                aria-label="视频播放位置"
                min={0}
                max={videoDuration || 1}
                step={0.1}
                value={videoTime}
                onChange={(e) => {
                  if (videoRef.current)
                    videoRef.current.currentTime = Number(e.target.value);
                }}
              />
            </label>
            <span style={{ flex: 1 }} />
            <span>播放能力取决于浏览器的编解码支持。</span>
          </div>
        </>
      ) : knownBinary(name, type) ? (
        <div className="v2-unsupported">
          <h2>此文件暂不支持在线预览</h2>
          <p>下载文件后，使用本地应用打开。</p>
          <Button variant="primary" onClick={download}>
            下载文件
          </Button>
        </div>
      ) : (
        <Suspense fallback={<p role="status">正在加载文本预览…</p>}>
          <TextPreview
            key={path}
            name={name}
            type={type}
            path={path}
            size={object.size}
            download={download}
          />
        </Suspense>
      )}
    </>
  );
}
