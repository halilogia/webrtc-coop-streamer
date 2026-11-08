// Ambient declarations for browser globals and custom coop bridge
declare var CoopMask: any;
declare var CoopControls: any;
declare var CoopVideo: any;
declare var CoopVoice: any;

interface Window {
  CoopMask?: any;
  CoopVideo?: any;
  CoopControls?: any;
  CoopVoice?: any;
  __pads?: any;
  __setPad?: any;
  __pc0?: any;
  __coopControls?: any;
  __coopVideo?: any;
  __coopAudioTrack?: any;
  coopMeasurement?: any;
  webkitAudioContext?: typeof AudioContext;
  playBtn?: any;
  fbrqSA?: any;
  __audioHooked?: any;
  setView?: any;
  __coopControls?: any;
}

interface Document {
  webkitFullscreenElement?: any;
  webkitExitFullscreen?: any;
}

interface Element {
  webkitRequestFullscreen?: any;
}

interface Navigator {
  connection?: any;
}

interface BaseAudioContext {
  __coopDest?: any;
}

interface HTMLVideoElement {
  captureStream?: (fps?: number) => MediaStream;
  requestVideoFrameCallback?: (cb: (now: DOMHighResTimeStamp, metadata: any) => void) => number;
  getVideoPlaybackQuality?: () => any;
}
