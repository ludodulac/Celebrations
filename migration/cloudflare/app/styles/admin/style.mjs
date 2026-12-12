// M13 — Explicit layering; the array order IS the historical cascade.
// Do not reorder or merge overrides without a new pixel-level approval.
import {CSS_01_FOUNDATIONS} from './01-foundations.mjs';
import {CSS_02_BLOCK_CONTROLS} from './02-block-controls.mjs';
import {CSS_03_THEMES_PAGES_MEDIA} from './03-themes-pages-media.mjs';
import {CSS_04_SECTION_COMPOSER} from './04-section-composer.mjs';
import {CSS_05_GUIDE_PUBLICATION} from './05-guide-publication.mjs';
import {CSS_06_LIBRARY_DIALOGS} from './06-library-dialogs.mjs';
import {CSS_07_DRAG_RESOURCES} from './07-drag-resources.mjs';
import {CSS_08_COLUMN_OVERRIDES} from './08-column-overrides.mjs';
// Cover previews simulate the desktop crop and complete phone image below their headers.
const HOME_VIEWPORT_PREVIEW_CSS = `
.m049-home-viewport{position:relative;display:block;overflow:hidden;width:100%;max-width:100%;background:#f2f3f4;border:1px solid #ccd4d0;border-radius:8px;box-sizing:border-box}
.m049-home-viewport.is-desktop{aspect-ratio:1440 / 600}
.m049-home-viewport.is-mobile{aspect-ratio:390 / 782;max-width:390px;margin-inline:auto}
.m049-home-viewport .m048-image-preview{display:block!important;width:100%!important;height:100%!important;max-width:none!important;max-height:none!important;aspect-ratio:auto!important;object-fit:cover!important;object-position:center top!important;margin:0!important;padding:0!important;border:0!important;border-radius:0!important}
.m049-home-viewport.is-mobile .m048-image-preview{object-fit:contain!important;object-position:center!important}
.m049-home-viewport{container-type:inline-size}
.m049-home-viewport .m050-device-button{
 position:absolute;box-sizing:border-box;left:50%;bottom:6%;transform:translateX(-50%);
 display:inline-flex;align-items:center;justify-content:center;text-align:center;
 min-width:min(36%,105px);max-width:92%;padding:.32em .64em;
 font:700 clamp(10px,4cqw,17px)/1.2 system-ui,sans-serif;
 border-style:solid;cursor:ns-resize;touch-action:none;overflow-wrap:anywhere;box-shadow:0 2px 6px #0005
}
.m049-home-viewport .m050-device-button[hidden]{display:none}
.m049-home-viewport .m050-device-button.is-placed{bottom:auto;transform:translate(-50%,-50%)}
.m050-home-content-note{margin-top:14px}
.m048-home-images{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px;align-items:start}
.m048-home-images .m048-image-field{min-width:0}
@media(max-width:700px){.m048-home-images{grid-template-columns:minmax(0,1fr)}}
`;
export const ADMIN_STYLE = [CSS_01_FOUNDATIONS,CSS_02_BLOCK_CONTROLS,CSS_03_THEMES_PAGES_MEDIA,CSS_04_SECTION_COMPOSER,CSS_05_GUIDE_PUBLICATION,CSS_06_LIBRARY_DIALOGS,CSS_07_DRAG_RESOURCES,CSS_08_COLUMN_OVERRIDES].join('') + HOME_VIEWPORT_PREVIEW_CSS;
