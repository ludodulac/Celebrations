// M13 — Original stage-only responsive layout. Separate nonce-protected style
// element and its order are intentionally kept unchanged.
export const ADMIN_STAGE_LAYOUT = ".stage-editor .list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;overflow:visible}.stage-editor .list .item{white-space:normal;min-height:44px}.stage-editor .layout{grid-template-columns:minmax(210px,260px) minmax(0,1fr)}.stage-editor [data-tab='members-spaces'][hidden]{display:none!important}.stage-editor .m021-private-warning{color:#805316;background:#fff7dd;padding:.6rem;border-radius:8px;font-size:.93rem}.stage-editor .m021b-mode-choice{min-height:44px}@media(max-width:850px){.stage-editor .layout{grid-template-columns:1fr}.stage-editor .list{grid-template-columns:repeat(2,minmax(0,1fr));gap:5px}}.stage-editor .m022-save,#save-btn{border:1px solid #79b998!important;box-shadow:0 0 0 1px rgba(100,169,124,.14)}.stage-editor .m022-save:focus-visible,#save-btn:focus-visible{outline:2px solid #227b50;outline-offset:2px}.stage-editor .general-page-row>.page-options[open]{position:relative;z-index:250}.stage-editor .page-options-menu{z-index:260}.stage-editor .general-page-row>.item{opacity:1;cursor:pointer;pointer-events:auto}.stage-editor .celebration-editor .panel .general-page-row>.item{color:#343d42!important}.stage-editor .general-page-row>.item:focus-visible,.stage-editor .page-options>summary:focus-visible{outline:2px solid #237352;outline-offset:2px}.stage-editor .page-options-menu>.page-options-protected{display:block;padding:7px 9px;color:#52606b;font-size:12px;line-height:1.35;max-width:260px}.stage-editor .page-options-menu .publication-status-controls{display:block}.stage-editor .page-options-menu .publication-status-controls .editor-language-choice{display:flex;flex-wrap:wrap;gap:6px;align-items:center}.stage-editor .page-options-menu .publication-status-controls select{max-width:185px;min-height:40px}.stage-editor .publication-badge{min-width:17px}" + `
.stage-editor #save-btn[data-save-pending]:not(.save-failed),
.stage-editor .m022-save[data-save-pending]{
 background:#f9e3e3!important;border-color:#ce9292!important;color:#742e34!important;
 box-shadow:0 0 0 1px #e8bbbb66;
}
.stage-editor #save-btn[data-save-pending]:focus-visible,
.stage-editor .m022-save[data-save-pending]:focus-visible{
 outline-color:#a34b52;
}
`;
