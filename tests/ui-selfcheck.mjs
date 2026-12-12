#!/usr/bin/env node
/**
 * PitchLens UI 无视觉自检。
 * 前置：pnpm dev（1420）与 Chromium --remote-debugging-port=9223。
 * 运行：node tests/ui-selfcheck.mjs
 * 截图写到仓库外（默认 /tmp/pitchlens-ui-selfcheck）。
 */
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const PORT = Number(process.env.CDP_PORT ?? 9223);
const OUT =
  process.env.PITCHLENS_SCREEN_DIR ??
  fileURLToPath(new URL("../../.cache/screens/ui-selfcheck", import.meta.url));
mkdirSync(OUT, { recursive: true });

const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
const page = targets.find((target) => target.type === "page" && target.title === "PitchLens");
if (!page) throw new Error("PitchLens 页面不存在");

const ws = new WebSocket(page.webSocketDebuggerUrl);
let nextId = 0;
const pending = new Map();
ws.addEventListener("message", (event) => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) {
    const entry = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) entry.reject(new Error(JSON.stringify(message.error)));
    else entry.resolve(message.result);
  }
});
await new Promise((resolve, reject) => {
  ws.addEventListener("open", resolve, { once: true });
  ws.addEventListener("error", reject, { once: true });
});
const send = (method, params = {}) => {
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
};
const evaluate = async (expression) => {
  const result = await send("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
  return result.result.value;
};
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const reload = async () => {
  await send("Page.reload", { ignoreCache: true });
  await wait(700);
};
const screenshot = async (name) => {
  const result = await send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(OUT, name), Buffer.from(result.data, "base64"));
};

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
};
const near = (actual, expected, tolerance) => Math.abs(actual - expected) <= tolerance;
const rgb = (value) => value.match(/\d+/g)?.slice(0, 3).map(Number) ?? [];
const colorNear = (actual, expected, tolerance = 2) => {
  const a = rgb(actual);
  const b = rgb(expected);
  return a.length === 3 && b.length === 3 && a.every((value, index) => near(value, b[index], tolerance));
};

await send("Emulation.setDeviceMetricsOverride", {
  width: 1440,
  height: 900,
  deviceScaleFactor: 1,
  mobile: false,
});
await reload();

const tokens = await evaluate(`(()=>{const s=getComputedStyle(document.documentElement);const names=['--bg-menubar','--bg-toolbar','--bg-track-header','--bg-track-lane','--bg-bottombar','--btn-face','--btn-face-hover','--btn-face-active','--display-bg','--display-text','--text-primary','--text-secondary','--grid-bar-line-track','--grid-beat-line','--clip-fill','--clip-border','--clip-contour','--track-row-active-bg','--track-row-border','--track-num-bg','--track-num-active','--track-label-bg','--btn-emsr-face','--slider-fill','--slider-slot','--slider-handle','--meter-slot','--meter-green','--meter-yellow','--meter-red','--roll-row-white','--roll-row-black','--key-white','--key-black','--key-seam','--key-left-start','--key-left-end','--key-right-start','--key-right-end','--key-divider','--key-label','--key-hover-white','--key-hover-black','--note-fill','--note-edge','--playhead','--part-bar'];return Object.fromEntries(names.map(n=>[n,s.getPropertyValue(n).trim()]));})()`);
const expectedTokens = {
  "--bg-menubar": "#171819",
  "--bg-toolbar": "#4f4f4f",
  "--bg-track-header": "#2a2c2d",
  "--bg-track-lane": "#000000",
  "--bg-bottombar": "#1c1c1c",
  "--btn-face": "#393a3b",
  "--btn-face-hover": "#454647",
  "--btn-face-active": "#3d7ea5",
  "--display-bg": "#000000",
  "--display-text": "#29abe2",
  "--text-primary": "#ffffff",
  "--text-secondary": "#c8c8c8",
  "--grid-bar-line-track": "#666666",
  "--grid-beat-line": "#3f3f3f",
  "--clip-fill": "#004b7b",
  "--clip-border": "#337eae",
  "--clip-contour": "#267799",
  "--track-row-active-bg": "#565a5c",
  "--track-row-border": "#d0d0d0",
  "--track-num-bg": "#3c3c3c",
  "--track-num-active": "#0097f6",
  "--track-label-bg": "#000000",
  "--btn-emsr-face": "#4e4e4e",
  "--slider-fill": "#356c84",
  "--slider-slot": "#1e1e1e",
  "--slider-handle": "#5fd0ff",
  "--meter-slot": "#181b1d",
  "--meter-green": "#66b88a",
  "--meter-yellow": "#d9df75",
  "--meter-red": "#b51926",
  "--roll-row-white": "#1b1d20",
  "--roll-row-black": "#020203",
  "--key-white": "#fefefe",
  "--key-black": "#000000",
  "--key-seam": "#b2b2b2",
  "--key-left-start": "#0f0f0f",
  "--key-left-end": "#383838",
  "--key-right-start": "#5e5e5e",
  "--key-right-end": "#0c0c0c",
  "--key-divider": "#656565",
  "--key-label": "#686868",
  "--key-hover-white": "#d8d8d8",
  "--key-hover-black": "#1b1b1b",
  "--note-fill": "#0057ab",
  "--note-edge": "#008fec",
  "--playhead": "#e6e6e6",
  "--part-bar": "#0e5989",
};
for (const [name, value] of Object.entries(expectedTokens)) {
  check(`token ${name}`, tokens[name] === value, `${tokens[name]} / ${value}`);
}

const sizes = await evaluate(`(()=>{const r=s=>{const e=document.querySelector(s);if(!e)return null;const b=e.getBoundingClientRect();return {w:b.width,h:b.height,x:b.x,y:b.y}};return {menu:r('.menubar'),main:r('.main-toolbar'),pianoToolbar:r('.piano-toolbar'),part:r('.part-bar'),ruler:r('.piano-ruler'),bottom:r('.bottom-bar'),header:r('.track-row__header'),meter:r('.track-row .level-meter'),keyboardToken:getComputedStyle(document.documentElement).getPropertyValue('--keyboard-width').trim(),body:{sw:document.body.scrollWidth,cw:document.body.clientWidth,sh:document.body.scrollHeight,ch:document.body.clientHeight}};})()`);
check("菜单栏 30±2", near(sizes.menu.h, 30, 2), String(sizes.menu.h));
check("主工具栏 56±2", near(sizes.main.h, 56, 2), String(sizes.main.h));
check("卷帘工具栏 44±2", near(sizes.pianoToolbar.h, 44, 2), String(sizes.pianoToolbar.h));
check("部件条 20±2", near(sizes.part.h, 20, 2), String(sizes.part.h));
check("标尺 24±2", near(sizes.ruler.h, 24, 2), String(sizes.ruler.h));
check("底栏 44±2", near(sizes.bottom.h, 44, 2), String(sizes.bottom.h));
check("轨道头列 347±3", near(sizes.header.w, 347, 3), String(sizes.header.w));
check("电平表带 12±2", near(sizes.meter.w, 12, 2), String(sizes.meter.w));
check("键盘宽度 token 78±2", near(Number.parseFloat(sizes.keyboardToken), 78, 2), sizes.keyboardToken);
check("1440 无水平溢出", sizes.body.sw === sizes.body.cw, `${sizes.body.sw}/${sizes.body.cw}`);

const computed = await evaluate(`(()=>{const c=s=>{const e=document.querySelector(s);return e?getComputedStyle(e):null};const row=c('.track-row--selected'),num=c('.track-row--selected .track-number'),before=row?getComputedStyle(document.querySelector('.track-row--selected .track-number'),'::before'):null;return {rowBg:row?.backgroundColor,outline:row?.outlineColor,numBg:num?.backgroundColor,blue:before?.backgroundColor,emsr:c('.emsr')?.backgroundColor,emsrColor:c('.emsr')?.color,fill:c('.mix-slider__fill')?.backgroundColor,handle:c('.mix-slider__handle')?.backgroundColor,valueBg:c('.track-mix__value')?.backgroundColor,valueColor:c('.track-mix__value')?.color,panSlot:c('.mix-slider--pan .mix-slider__slot')?.backgroundColor,mainBg:c('.main-toolbar')?.backgroundColor,tb:c('.tb-button')?.backgroundColor};})()`);
check("选中轨底 #565A5C", colorNear(computed.rowBg, "rgb(86,90,92)"), computed.rowBg);
check("选中轨描边 #D0D0D0", colorNear(computed.outline, "rgb(208,208,208)"), computed.outline);
check("序号块底 #3C3C3C", colorNear(computed.numBg, "rgb(60,60,60)"), computed.numBg);
check("序号蓝条 #0097F6", colorNear(computed.blue, "rgb(0,151,246)"), computed.blue);
check("M/S 按钮面 #4E4E4E", colorNear(computed.emsr, "rgb(78,78,78)"), computed.emsr);
check("M/S 字母黑", colorNear(computed.emsrColor, "rgb(0,0,0)"), computed.emsrColor);
check("音量填充 #356C84", colorNear(computed.fill, "rgb(53,108,132)"), computed.fill);
check("滑杆把手 #5FD0FF", colorNear(computed.handle, "rgb(95,208,255)"), computed.handle);
check("值框底 #000000", colorNear(computed.valueBg, "rgb(0,0,0)"), computed.valueBg);
check("值框文字 #29ABE2", colorNear(computed.valueColor, "rgb(41,171,226)", 8), computed.valueColor);
check("声像槽 #1E1E1E", colorNear(computed.panSlot, "rgb(30,30,30)"), computed.panSlot);
check("主工具栏底 #4F4F4F", colorNear(computed.mainBg, "rgb(79,79,79)"), computed.mainBg);

await evaluate(`(()=>{const {useProjectStore,useUiStore}=window.__PITCHLENS_DEV__;useProjectStore.setState({project:{title:'自检',ppq:480,tempoMap:[{tick:0,bpm:120}],timeSignature:{numerator:4,denominator:4},tracks:[{id:'m',name:'M',color:'var(--track-blue)',kind:'midi',notes:[{id:'n',midi:60,startTick:0,durationTick:480,velocity:100}],gain:1,pan:0,mute:false,solo:false}]}});useProjectStore.temporal.getState().clear();useUiStore.setState({selectedTrackId:'m',selectedNoteIds:[],viewport:{scrollX:0,scrollY:1240,rowHeight:20,pixelsPerTick:0.175},activeTool:'select',playheadTick:0,isPlaying:false});return true;})()`);
await wait(350);
const canvasPixels = await evaluate(`(()=>{const c=document.querySelector('.piano-roll-canvas'),ctx=c.getContext('2d'),dpr=c.width/c.getBoundingClientRect().width;const p=(x,y)=>[...ctx.getImageData(Math.round(x*dpr),Math.round(y*dpr),1,1).data];return {note:p(100,110),noteEdge:p(100,100)};})()`);
check("音符中心 #0057AB", colorNear(canvasPixels.note.join(","), "rgb(0,87,171)"), canvasPixels.note.join(","));
check("音符顶边 #008FEC", colorNear(canvasPixels.noteEdge.join(","), "rgb(0,143,236)"), canvasPixels.noteEdge.join(","));

// 钢琴键盘 / 网格：按骑缝式几何取值（h=20, scrollY=1240）。
const kb = await evaluate(`(()=>{
  const {useUiStore}=window.__PITCHLENS_DEV__;
  const vp=useUiStore.getState().viewport;const h=vp.rowHeight,scrollY=vp.scrollY;
  const c=document.querySelector('.piano-roll-canvas'),rect=c.getBoundingClientRect(),dpr=c.width/rect.width,ctx=c.getContext('2d');
  const W=12*h/7;const pitchTop=p=>(127-p)*h-scrollY;const anchor=cP=>pitchTop(cP)+h;
  const px=(x,y)=>[...ctx.getImageData(Math.round(x*dpr),Math.round(y*dpr),1,1).data].slice(0,3);
  const cssH=rect.height;
  // x=12 列扫描黑键（避开左侧 5px 边框渐变）
  const col=ctx.getImageData(Math.round(12*dpr),0,1,c.height).data;const runs=[];let s=-1;
  for(let y=0;y<c.height;y++){const r=col[y*4],g=col[y*4+1],b=col[y*4+2];const isB=r<30&&g<30&&b<30;if(isB&&s<0)s=y;if(!isB&&s>=0){runs.push({top:s/dpr,height:(y-s)/dpr,center:(s+(y-s)/2)/dpr});s=-1;}}
  if(s>=0)runs.push({top:s/dpr,height:(c.height-s)/dpr,center:(s+(c.height-s)/2)/dpr});
  const a4=anchor(60);
  const seamAt=(k)=>{const y=a4-k*W;const yc=Math.round(y);let found=false;for(let dy=-2;dy<=2;dy++){const q=px(60,yc+dy);if(Math.abs(q[0]-178)<16&&Math.abs(q[1]-178)<16&&Math.abs(q[2]-178)<16){found=true;break;}}return {y:yc,found,left:px(20,yc)};};
  const map={1:0.875,3:2.125,6:3.875,8:5.0,10:6.125};
  const expected=[];
  for(let oct=0;oct<=120;oct+=12){const a=anchor(oct);for(const pc in map){const ctr=a-map[pc]*W;if(ctr>-5&&ctr<cssH+5)expected.push({pc:+pc,oct,center:ctr});}}
  // 黑键右缘宽度（y=a4-0.875W 处）
  const yBW=Math.round((a4-0.875*W)*dpr);const row=ctx.getImageData(0,yBW,Math.round(78*dpr),1).data;let last=0;for(let x=0;x<row.length/4;x++){if(row[x*4]<10)last=x;}
  return {h:vp.rowHeight,W,a4,dpr,cssH,runs,expected,
    whiteSurface:px(66,a4-0.5*W),blackKeyPx:px(20,a4-0.875*W),
    blackWidth:(last+1)/dpr,
    gridWhite:px(500,pitchTop(60)+h/2),gridBlack:px(500,pitchTop(61)+h/2),
    seam0:seamAt(0),seam1:seamAt(1),seam3:seamAt(3)};
})()`);
check("白键表面 #FEFEFE", colorNear(kb.whiteSurface.join(","), "rgb(254,254,254)", 1), kb.whiteSurface.join(","));
check("黑键 #000000", colorNear(kb.blackKeyPx.join(","), "rgb(0,0,0)", 1), kb.blackKeyPx.join(","));
check("网格白键行 #1B1D20", colorNear(kb.gridWhite.join(","), "rgb(27,29,32)", 1), kb.gridWhite.join(","));
check("网格黑键行 #020203", colorNear(kb.gridBlack.join(","), "rgb(2,2,3)", 1), kb.gridBlack.join(","));
check("缝节距 W=12h/7", near(kb.W, 12 * kb.h / 7, 0.01), String(kb.W));
check("B|C 全宽缝(锚点)", kb.seam0.found && colorNear(kb.seam0.left.join(","), "rgb(178,178,178)", 16), JSON.stringify(kb.seam0));
check("E|F 全宽缝", kb.seam3.found && colorNear(kb.seam3.left.join(","), "rgb(178,178,178)", 16), JSON.stringify(kb.seam3));
check("C|D 缝被黑键遮左段", kb.seam1.found && colorNear(kb.seam1.left.join(","), "rgb(0,0,0)", 1), JSON.stringify(kb.seam1));
check("黑键贴左约半列宽", near(kb.blackWidth, 78 * 0.49, 2), String(kb.blackWidth));
const visRuns = kb.runs.filter((r) => r.top >= 2 && r.top + r.height <= kb.cssH - 2);
const visExpected = kb.expected.filter((e) => e.center >= 10 && e.center <= kb.cssH - 10);
const avgBlackHeight = visRuns.length ? visRuns.reduce((a, b) => a + b.height, 0) / visRuns.length : 0;
check("黑键高 0.5W(±2.5)", near(avgBlackHeight, 0.5 * kb.W, 2.5), avgBlackHeight.toFixed(2));
// 黑键中心全部落在骑缝公式位置（3:1 / 1:3 / 3:1 / 1:1 / 1:3）
const centerMatched = visExpected.every((e) => visRuns.some((r) => Math.abs(r.center - e.center) <= 2));
const runMatched = visRuns.every((r) => visExpected.some((e) => Math.abs(r.center - e.center) <= 2));
check("黑键中心符合骑缝公式", visRuns.length > 0 && centerMatched && runMatched, JSON.stringify({ runs: visRuns.map((r) => +r.center.toFixed(1)), expected: visExpected.map((e) => +e.center.toFixed(1)) }));

// 悬停黑键整行高亮（白键→浅灰、黑键→深灰）
const canvasRect = await evaluate(`(()=>{const r=document.querySelector('.piano-roll-canvas').getBoundingClientRect();return {left:r.left,top:r.top};})()`);
await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: canvasRect.left + 300, y: canvasRect.top + 90 });
await wait(160);
const hoverPixels = await evaluate(`(()=>{const c=document.querySelector('.piano-roll-canvas'),ctx=c.getContext('2d'),dpr=c.width/c.getBoundingClientRect().width;const p=(x,y)=>[...ctx.getImageData(Math.round(x*dpr),Math.round(y*dpr),1,1).data].slice(0,3);return {black:p(20,90),whiteRight:p(60,90)};})()`);
check("悬停黑键-黑键变深灰 ~#777", near(hoverPixels.black[0], 119, 8), hoverPixels.black.join(","));
check("悬停黑键-右侧白区变浅灰 ~#EA", near(hoverPixels.whiteRight[0], 234, 8), hoverPixels.whiteRight.join(","));
await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: canvasRect.left + 300, y: canvasRect.top - 6 });
await wait(120);

// 走带菜单：循环播放/节拍器启用时在末尾显示对钩。
const transportRows = await evaluate(`(async () => {const { useUiStore } = window.__PITCHLENS_DEV__;const prev = { loop: useUiStore.getState().loopEnabled, metro: useUiStore.getState().metronomeEnabled };useUiStore.setState({ loopEnabled: true, metronomeEnabled: false });await new Promise((r) => setTimeout(r, 120));const btn = [...document.querySelectorAll('.menubar-item')].find((e) => e.textContent.trim() === '走带');btn.click();await new Promise((r) => setTimeout(r, 180));const rows = [...document.querySelectorAll('.menubar-dropdown__item')].map((e) => ({ text: e.textContent.replace(/\\s+/g, ''), checked: !!e.querySelector('.menubar-dropdown__check') }));btn.click();await new Promise((r) => setTimeout(r, 80));useUiStore.setState({ loopEnabled: prev.loop, metronomeEnabled: prev.metro });return rows;})()`);
const loopRow = transportRows.find((r) => r.text.startsWith("循环播放"));
const metroRow = transportRows.find((r) => r.text.startsWith("节拍器"));
check("走带-循环播放启用显示对钩", loopRow?.checked === true, JSON.stringify(loopRow));
check("走带-节拍器未启用不显示对钩", metroRow?.checked === false, JSON.stringify(metroRow));

await evaluate(`(()=>{const {useProjectStore,useUiStore,useMeterStore}=window.__PITCHLENS_DEV__;const audio={hash:'self',name:'self.wav',format:'wav',sampleRate:44100,channels:2,frames:88200,durationSeconds:2,peaks:[]};useProjectStore.setState({project:{title:'自检',ppq:480,tempoMap:[{tick:0,bpm:120}],timeSignature:{numerator:4,denominator:4},tracks:[{id:'a',name:'A',color:'var(--track-blue)',kind:'audio',notes:[],audio,offsetTick:0,gain:1,pan:0,mute:false,solo:false}]}});useProjectStore.temporal.getState().clear();useUiStore.setState({selectedTrackId:'a',selectedNoteIds:[]});useMeterStore.setState({manual:true,tracks:{a:{left:-60,right:-60}},master:{left:-60,right:-60}});return true;})()`);
await wait(200);
const meterTest = async (levels) => {
  await evaluate(`(()=>{const {useMeterStore}=window.__PITCHLENS_DEV__;useMeterStore.setState({tracks:{a:{left:${levels},right:${levels}}},master:{left:${levels},right:${levels}}});return true;})()`);
  await wait(80);
  return evaluate(`(()=>{const c=document.querySelectorAll('.level-meter')[1],ctx=c.getContext('2d'),d=c.width/c.getBoundingClientRect().width;const data=ctx.getImageData(0,0,c.width,c.height).data;const colors={slot:0,green:0,yellow:0,red:0,other:0};for(let i=0;i<data.length;i+=4){const r=data[i],g=data[i+1],b=data[i+2];if(r===24&&g===27&&b===29)colors.slot++;else if(r===102&&g===184&&b===138)colors.green++;else if(r===217&&g===223&&b===117)colors.yellow++;else if(r===181&&g===25&&b===38)colors.red++;else colors.other++;}return colors;})()`);
};
const meter20 = await meterTest(-20);
const meter6 = await meterTest(-6);
const meter0 = await meterTest(0);
const meterMute = await meterTest(-60);
check("-20dB 点亮绿段", meter20.green > 0 && meter20.yellow === 0, JSON.stringify(meter20));
check("-6dB 点亮黄段", meter6.yellow > 0, JSON.stringify(meter6));
check("0dB 点亮红段", meter0.red > 0, JSON.stringify(meter0));
check("Mute 整表槽色", meterMute.other === 0 && meterMute.green === 0 && meterMute.yellow === 0 && meterMute.red === 0, JSON.stringify(meterMute));

// 设置：删去音频分区，关于分区仅含规定内容，GitHub 可跳转。
const settingsInfo = await evaluate(`(async()=>{const {useUiStore}=window.__PITCHLENS_DEV__;useUiStore.setState({settingsOpen:true});await new Promise(r=>setTimeout(r,180));const secs=[...document.querySelectorAll('.settings-section h3')].map(h=>h.textContent);const a=document.querySelector('.settings-about__link');const about=document.querySelector('.settings-about');const r={sections:secs,href:a?.getAttribute('href'),target:a?.getAttribute('target'),aboutText:about?.textContent.replace(/\\s+/g,'')};useUiStore.setState({settingsOpen:false});return r;})()`);
check("设置分区 走带/频谱/关于 且无音频", settingsInfo.sections.join(",") === "走带,频谱,关于", JSON.stringify(settingsInfo.sections));
check("GitHub 链接可跳转", settingsInfo.href === "https://github.com/CMR0649/plens" && settingsInfo.target === "_blank", settingsInfo.href);
check("关于含版本与许可证", /PitchLens/.test(settingsInfo.aboutText) && /v0\.1\.0/.test(settingsInfo.aboutText) && /GNU通用公共许可证/.test(settingsInfo.aboutText), settingsInfo.aboutText);

// 轨道属性为右键菜单样式弹窗，含删除音轨；删除后移除轨道并转移选择。
const delInfo = await evaluate(`(async()=>{const {useProjectStore,useUiStore}=window.__PITCHLENS_DEV__;useProjectStore.setState({project:{title:'t',ppq:480,tempoMap:[{tick:0,bpm:120}],timeSignature:{numerator:4,denominator:4},tracks:[{id:'a',name:'A',color:'var(--track-blue)',kind:'midi',notes:[],gain:1,pan:0,mute:false,solo:false},{id:'b',name:'B',color:'var(--track-blue)',kind:'midi',notes:[],gain:1,pan:0,mute:false,solo:false}]}});useUiStore.setState({selectedTrackId:'a',inspectorOpen:true});await new Promise(r=>setTimeout(r,220));const box=document.querySelector('.track-info-menu');const menuStyled=!!box&&box.classList.contains('track-context-menu');const hasDel=!!box?.querySelector('.track-info-menu__danger');box?.querySelector('.track-info-menu__danger')?.click();await new Promise(r=>setTimeout(r,150));return {menuStyled,hasDel,after:useProjectStore.getState().project.tracks.map(t=>t.id),sel:useUiStore.getState().selectedTrackId};})()`);
check("轨道属性为右键菜单样式弹窗", delInfo.menuStyled === true, String(delInfo.menuStyled));
check("删除音轨移除并转移选择", delInfo.hasDel && delInfo.after.join(",") === "b" && delInfo.sel === "b", JSON.stringify(delInfo));

const widthChecks = [];
for (const [width, height] of [[1280, 800], [2560, 1600]]) {
  await send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await reload();
  const layout = await evaluate(`(()=>{const rect=s=>{const e=document.querySelector(s);const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,b:r.bottom,r:r.right}};return {body:{sw:document.body.scrollWidth,cw:document.body.clientWidth,sh:document.body.scrollHeight,ch:document.body.clientHeight},menu:rect('.menubar'),main:rect('.main-toolbar'),workspace:rect('.app-workspace'),track:rect('.app-track-area'),piano:rect('.app-piano-area'),bottom:rect('.bottom-bar'),canvas:rect('.piano-roll-canvas'),header:rect('.track-row__header')};})()`);
  const noOverlap =
    layout.menu.b <= layout.main.y &&
    layout.main.b <= layout.workspace.y &&
    layout.workspace.b <= layout.bottom.y &&
    layout.track.b <= layout.piano.y &&
    layout.body.sw === layout.body.cw;
  check(`${width}×${height} 布局无重叠/溢出`, noOverlap, JSON.stringify(layout));
  await screenshot(`layout-${width}x${height}.png`);
  widthChecks.push({ width, height, layout });
}

// 颜色溯源：Token 文件之外不允许颜色字面量。
const colorPattern = /#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)/g;
const violations = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    const stat = statSync(path);
    if (stat.isDirectory()) {
      walk(path);
    } else if (/\.(css|ts|tsx)$/.test(name) && !path.endsWith("theme/tokens.css")) {
      const text = readFileSync(path, "utf8");
      for (const match of text.matchAll(colorPattern)) {
        violations.push(`${relative(ROOT, path)}: ${match[0]}`);
      }
    }
  }
};
walk(join(ROOT, "src"));
check("颜色全部来自 Token", violations.length === 0, violations.slice(0, 12).join(" | "));

const luminance = (hex) => {
  const v = hex.replace("#", "");
  const values = [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) / 255);
  const linear = values.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
};
const contrast = (a, b) => {
  const l1 = luminance(a);
  const l2 = luminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
};
const contrastChecks = [
  ["主文字/工具栏", "#ffffff", "#4f4f4f"],
  ["主文字/菜单栏", "#ffffff", "#171819"],
  ["数值/黑底", "#29abe2", "#000000"],
  ["次级文字/轨道头", "#c8c8c8", "#2a2c2d"],
];
for (const [name, fg, bg] of contrastChecks) {
  const ratio = contrast(fg, bg);
  check(`对比度 ${name}`, ratio >= 4.5, ratio.toFixed(2));
}

const passed = results.filter((result) => result.ok).length;
console.log(`PitchLens UI 自检：${passed}/${results.length} 通过`);
for (const result of results) {
  console.log(`${result.ok ? "通过" : "失败"}  ${result.name}${result.detail ? `  (${result.detail})` : ""}`);
}
console.log(`截图目录：${OUT}`);
ws.close();
if (passed !== results.length) process.exitCode = 1;
