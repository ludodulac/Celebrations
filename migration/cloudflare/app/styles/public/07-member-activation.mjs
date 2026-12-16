export const CSS_07_MEMBER_ACTIVATION = `
.member-activation {
 display:grid; gap:1rem; width:100%; max-width:32rem; margin-inline:auto;
 padding:clamp(.875rem,4vw,1.5rem); box-sizing:border-box;
 border:1px solid #dfe3e7; border-radius:.875rem; background:#fff; color:#202124;
}
.member-activation-email {margin:0; font-size:1rem; overflow-wrap:anywhere}
.member-activation-field {display:grid; gap:.375rem; min-width:0; font-weight:600; font-size:1rem}
.member-activation :is(input,select) {
 box-sizing:border-box; width:100%; min-width:0; min-height:48px; padding:.625rem .75rem;
 font:inherit; font-weight:400; color:#202124; background:#fff;
 border:1px solid #69737f; border-radius:.5rem;
}
.member-activation .general-tab {width:100%; min-height:48px; font-size:1rem; margin:0}
.member-activation :is(input,select,button):focus-visible {
 outline:3px solid #574cbd; outline-offset:2px;
}
`;
