// CRA's node resolution does not follow subpath exports.
declare module "@eacsu/mina-audio/workbench" {
  export const AudioAnalysisDialog: typeof import("@eacsu/mina-audio/dist/workbench").AudioAnalysisDialog;
}
declare module "@eacsu/mina-audio/playback" {
  export const useAudioPlayer: typeof import("@eacsu/mina-audio/dist/playback").useAudioPlayer;
  export const PlaybackControls: typeof import("@eacsu/mina-audio/dist/playback").PlaybackControls;
}
