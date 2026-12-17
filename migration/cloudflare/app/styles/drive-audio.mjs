// Shared controls for the same consent-on-click player in editor and visitor views.
export const DRIVE_AUDIO_STYLE=`
.drive-audio-play{min-height:44px;max-width:100%;padding:8px 13px;border:1px solid #bdc7ce;border-radius:8px;background:#fff;color:#26343c;font:inherit;cursor:pointer}
.drive-audio-play:hover,.drive-audio-play:focus-visible{background:#edf4f1}
.drive-audio-fallback{display:block;width:fit-content;max-width:100%;margin-top:7px;overflow-wrap:anywhere}
.drive-audio-frame{display:block;box-sizing:border-box;width:100%;max-width:100%;height:clamp(130px,38vw,180px);border:0;border-radius:8px;background:#f4f4f4}
.trial-audio-title,.audio-title-caption{overflow-wrap:anywhere}
.stage-editor .audio-title-caption[hidden],.stage-editor .audio-block-player[hidden]{display:none}
`;
