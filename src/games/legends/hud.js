import { Vector3 } from "three";
export const btn = (id, label, active = false) =>
  `<button data-action="${id}" ${active ? 'class="on"' : ""}>${label}</button>`;
export const skill = (key, label, cd = 0) =>
  btn(
    key,
    `<kbd>${key === "w" ? "X" : key.toUpperCase()}</kbd>${label}${cd > 0 ? ` · ${Math.ceil(cd)}s` : ""}`,
    cd <= 0,
  );
export const meter = (v, m, c = "#46dfab", label = "") =>
  `<div class="lgmeter"><div style="width:${Math.max(0, Math.min(100, (100 * v) / m)) | 0}%;background:${c}"></div><span>${label} ${Math.ceil(Math.max(0, v))} / ${m}</span></div>`;
export function pin(g, a, y, text) {
  const pt = new Vector3(a.x, y, a.z).project(g.camera);
  if (pt.z > 1 || Math.abs(pt.x) > 1 || Math.abs(pt.y) > 1) return "";
  return `<div class="lgpin" style="left:${(50 + pt.x * 50).toFixed(2)}%;top:${(50 - pt.y * 50).toFixed(2)}%">${text}</div>`;
}
export function radar(w, h, inside) {
  return `<svg class="lgradar" viewBox="${-w / 2} ${-h / 2} ${w} ${h}">${inside}</svg>`;
}
export const dot = (a, c, r = 1.1) =>
  `<circle cx="${a.x.toFixed(1)}" cy="${a.z.toFixed(1)}" r="${r}" fill="${c}"/>`;
export function hud(g, theme, title, top, goal, controls, hints, extra = "") {
  const s = g.s;
  g.ui(`<style>
 .lgui{--accent:#ffda8d;--base:#171a2aee;position:absolute;inset:0;color:#fff4d8;font:500 clamp(13px,1.05vw,17px)/1.4 'Segoe UI',sans-serif;text-shadow:0 1px 3px #000;pointer-events:none}
 .lgui.iron{--accent:#80faff;--base:#091d27ef;font:600 clamp(12px,1vw,16px)/1.5 'IBM Plex Mono',monospace}
 .lgui.crypt{--accent:#ffbd66;--base:#180f21ee}.lgui.vael{--base:#2b1d21ee}
 .lgui .panel,.lgradar,.lgpin{position:absolute;background:var(--base);border:1px solid color-mix(in srgb,var(--accent) 70%,transparent);box-shadow:0 4px 14px #09061566,inset 0 0 0 3px #0f0b1855;padding:10px 14px;border-radius:4px}
 .lgui *{box-sizing:border-box}.lgui.iron .panel{border-radius:0}.lgui .lghead{top:2%;left:1.5%;min-width:215px;max-width:min(38vw,365px)}.lgui .lghead strong{font:700 1.24em Georgia,serif;letter-spacing:.025em;display:block;margin:0 0 4px}
 .lgui.iron strong{font:700 1.2em 'IBM Plex Mono',monospace;text-transform:uppercase}.lgui b,.lgui strong{color:var(--accent)}
 .lgui .lggoal{top:2%;left:50%;transform:translateX(-50%);max-width:37%;text-align:center}.lgui .lgfoot{bottom:2%;left:50%;transform:translateX(-50%);width:max-content;max-width:68%;text-align:center}
 .lgui .lgfoot small{display:block;color:#e3ddda;margin-top:3px;font-size:.88em}.lgui .lgtoast{bottom:24%;left:50%;transform:translateX(-50%);text-align:center;border:0}
 .lgui button{font:inherit;background:#ffffff0b;color:inherit;border:1px solid #ffffff50;cursor:pointer;padding:7px 10px;margin:2px;pointer-events:auto;border-radius:3px;line-height:1.25;min-height:32px}
 .lgui button.on{background:color-mix(in srgb,var(--accent) 13%,transparent);border-color:var(--accent);color:var(--accent)}.lgui button:hover{background:var(--accent);color:#161725}
 .lgui kbd{font:bold .9em monospace;color:#1b1721;background:var(--accent);padding:2px 5px;border-radius:2px;margin-right:6px}
 .lgmeter{position:relative;text-align:center;background:#090e1f;height:1.18em;margin:4px 0;border-radius:4px;overflow:hidden}.lgmeter div{height:100%;opacity:.78}.lgmeter span{position:absolute;inset:0;font:700 .83em/1.4 'Segoe UI',sans-serif;color:white;text-shadow:1px 1px 2px #151031,-1px -1px 1px #151031}
 .lgui .lgradar{bottom:2%;left:1.5%;width:13vw;max-width:240px;padding:4px}.lgui .lgpin{transform:translate(-50%,-100%);padding:2px 5px;font-size:.9em;white-space:nowrap}
 .lgui .lgmenu{left:50%;top:48%;transform:translate(-50%,-50%);width:min(88vw,580px);max-height:68vh;overflow:auto;pointer-events:auto;padding:20px;line-height:1.8;z-index:5}
 @media(max-width:980px){.lgui .lggoal{top:62px;left:auto;right:1.5%;transform:none}.lgui .lgfoot{left:auto;right:1.5%;transform:none;max-width:78%}.lgui .panel{padding:6px 9px}.lgui button{padding:4px 7px}.lgui .lgradar{width:16vw}}
 @media(max-width:600px){.lgui{font-size:11px}.lgui .lghead{min-width:0;max-width:46%}.lgui .lggoal{max-width:45%}.lgui .lgradar{bottom:28%;width:24vw}.lgui .lgfoot{max-width:96%}.lgui .lgtoast{bottom:35%}}
 </style><div class="lgui ${theme}"><div class="panel lghead"><strong>${title}</strong>${top}</div><div class="panel lggoal">${goal}</div>${extra}${s.noticeT > 0 ? `<div class="panel lgtoast">${s.notice}</div>` : ""}<div class="panel lgfoot">${controls}<small>${hints}</small></div></div>`);
}
