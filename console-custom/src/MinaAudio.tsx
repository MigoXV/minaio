// SPDX-License-Identifier: AGPL-3.0-or-later
import React, { useEffect, useRef, useState } from "react";
import { Button, Dialog } from "@eacsu/mina-ui";
import { AudioAnalysisDialog } from "@eacsu/mina-audio/workbench";
import { useAudioPlayer, PlaybackControls } from "@eacsu/mina-audio/playback";
import "@eacsu/mina-audio/styles.css";
import type { Props } from "./PreviewAudio";
import {
  analysisLimit,
  MAX_PCM_BYTES,
  readLimitedAudio,
} from "./audioAnalysis";

// The native dialog accepts WAV, MP3 and FLAC. Adapt other short browser
// codecs to an in-memory float WAV without changing the playback source.
async function browserWave(path: string, signal: AbortSignal) {
  const blob = await readLimitedAudio(await fetch(path, { signal }));
  const context = new AudioContext();
  try {
    const pcm = await context.decodeAudioData(await blob.arrayBuffer());
    signal.throwIfAborted();
    const bytes = pcm.length * 4;
    if (
      bytes * pcm.numberOfChannels > MAX_PCM_BYTES ||
      analysisLimit(blob.size, pcm.duration)
    )
      throw new Error("PCM limit");
    const header = new DataView(new ArrayBuffer(44));
    header.setUint32(0, 0x52494646);
    header.setUint32(4, 36 + bytes, true);
    header.setUint32(8, 0x57415645);
    header.setUint32(12, 0x666d7420);
    header.setUint32(16, 16, true);
    header.setUint16(20, 3, true);
    header.setUint16(22, 1, true);
    header.setUint32(24, pcm.sampleRate, true);
    header.setUint32(28, pcm.sampleRate * 4, true);
    header.setUint16(32, 4, true);
    header.setUint16(34, 32, true);
    header.setUint32(36, 0x64617461);
    header.setUint32(40, bytes, true);
    return new Blob([header, pcm.getChannelData(0).slice()], {
      type: "audio/wav",
    });
  } finally {
    void context.close();
  }
}

export default function MinaAudio({
  path,
  name = "",
  size,
  onLoad,
  onClose,
  downloadFile,
}: Props) {
  const player = useAudioPlayer(path, undefined, "metadata");
  const native = /\.(wav|mp3|flac)$/i.test(name);
  const [wave, setWave] = useState<Blob | null>();
  const loaded = useRef(onLoad);
  const duration = player.duration;
  const [open, setOpen] = useState(true);
  const failed = player.state === "error";
  useEffect(() => {
    if (duration || failed) loaded.current();
    if (native || !duration || failed || !open) return;
    if (analysisLimit(size ?? 0, duration)) {
      setWave(null);
      return;
    }
    const controller = new AbortController();
    browserWave(path, controller.signal).then(
      (blob) => {
        if (!controller.signal.aborted) setWave(blob);
      },
      () => {
        if (!controller.signal.aborted) setWave(null);
      },
    );
    return () => controller.abort();
  }, [duration, failed, native, path, size, open]);
  function change(next: boolean) {
    if (!next) {
      player.pause();
      setOpen(false);
      onClose?.();
    }
  }
  const source = native ? path : wave;
  if (!open) return null;
  return (
    <>
      {player.media}
      {source && !failed ? (
        <AudioAnalysisDialog
          src={source}
          player={player}
          open
          onOpenChange={change}
        />
      ) : (
        <Dialog open title={name || "音频预览"} onOpenChange={change}>
          {failed ? (
            <p role="alert">音频无法播放，请检查格式或访问权限。</p>
          ) : wave === null ? (
            <PlaybackControls player={player} />
          ) : (
            <p role="status">正在读取音频…</p>
          )}
          <Button onClick={downloadFile}>下载文件</Button>
        </Dialog>
      )}
    </>
  );
}
