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

export const CSS_MEMBER_SECRET_VISIBILITY = `
.member-secret-field {
 display:grid; grid-template-columns:minmax(0,1fr) 48px; align-items:stretch;
 gap:.375rem; min-width:0; width:100%;
}
.member-secret-field input {box-sizing:border-box; width:100%; min-width:0; min-height:48px}
.member-secret-field input::-ms-reveal {display:none}
.member-secret-toggle {
 display:grid; place-items:center; box-sizing:border-box; inline-size:48px; min-block-size:48px;
 margin:0; padding:.625rem; border:1px solid #69737f; border-radius:.5rem;
 background:#fff; color:#263344; font:inherit; font-size:1rem; cursor:pointer;
}
.member-secret-toggle:hover {background:#f1eefb}
.member-secret-toggle:focus-visible {outline:3px solid #574cbd; outline-offset:2px}
.member-secret-toggle svg {inline-size:1.375rem; block-size:1.375rem; fill:none; stroke:currentColor; stroke-width:1.8}
`;
