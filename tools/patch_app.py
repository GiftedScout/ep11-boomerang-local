"""Apply the local-edition patches to the mirrored web client.

The original files are kept in vendor/orig; this script is idempotent because it
always reads from vendor/orig and overwrites the files under app/.
Run: python tools/patch_app.py
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ORIG = ROOT / "vendor" / "orig"
APP = ROOT / "app"


def sub(text: str, old: str, new: str, label: str, count: int = 1) -> str:
    n = text.count(old)
    if n != count:
        raise SystemExit(f"[patch:{label}] expected {count} occurrence(s), found {n}\n---\n{old[:220]}")
    return text.replace(old, new)


# ----------------------------------------------------------------------------
# arena-page bundle
# ----------------------------------------------------------------------------
s = (ORIG / "arena-page-C2GLZUtq.js").read_text(encoding="utf-8")

# N1: numeric engine delay, default 4 (callers pass explicit numeric value)
s = sub(s,
        "delay:i.delay??4,names:i.seats.map",
        "delay:typeof i.delay==\"number\"?i.delay:4,names:i.seats.map",
        "ns-delay")

# N2: allow every human seat to be sampled by the input hub
s = sub(s,
        "if(c===this.humanSeat){h.push(t.human?t.human.sampleAction(g,c):\"0 0 0 0 0 0\");continue}",
        "if(t.seats[c]?.human){h.push(t.human?t.human.sampleAction(g,c):\"0 0 0 0 0 0\");continue}",
        "ns-multi-human")

# N3: HUD labels: use the seat name for humans (P1 / P2 / P3 / P4)
s = sub(s,
        "const A=s.map(F=>F.human?\"你\":mt(F)),S={};",
        "const A=s.map(F=>F.human?F.name||\"你\":mt(F)),S={};",
        "hud-human-labels")

# N3b: load all bot workers concurrently instead of sequential groups of 4
s = sub(s,
        "for(let p=0;p<k.length&&!this.stopped;p+=4){const h=k.slice(p,p+4);await Promise.all(",
        "for(let p=0;p<k.length&&!this.stopped;p+=k.length){const h=k.slice(p,p+k.length);await Promise.all(",
        "bot-load-all")

# N4: stopLive clears duo camera and notifies hub
s = sub(s,
        "bt=()=>{at++,y.match&&(y.match.stop(),y.match=void 0),C.setEnabled(!1),c?.setLive(null),u(!1),k.hidden=!0,e.classList.remove(\"aiming\")},",
        "bt=()=>{at++,y.match&&(y.match.stop(),y.match=void 0),y.input?.onStop?.(),y.input?.destroy?.(),C.setEnabled(!1),c?.setLive(null),c?.setDuo?.(null),u(!1),k.hidden=!0,e.classList.remove(\"aiming\")},",
        "stop-live")

# N4b: legacy mouse aim line / reticle only when the keyboard-mouse player is
# actually aiming; pad-only or pad-active players use the DOM aim markers.
s = sub(s,
        "y.kind===\"live\"&&y.humanIdx>=0&&C.hasMouse()?(C.refreshAim(),c.setAim(C.getAimWorld())):c.setAim(null)",
        "y.kind===\"live\"&&y.humanIdx>=0&&C.hasMouse()&&!(y.input&&y.input.suppressLegacyAim&&y.input.suppressLegacyAim())?(C.refreshAim(),c.setAim(C.getAimWorld())):c.setAim(null)",
        "pad-aim-suppress")

# N5: expose helpers from the viewer wrapper
s = sub(s,
        "return{view:c,human:C,getSession:()=>y,",
        "return{view:c,human:C,qs,Ls,humanSeat:st,getSession:()=>y,",
        "viewer-return")

# N6: live session: multi-human input hub + explicit engine delay
s = sub(s,
        "const F=Me(t,s.roundPlan,s.map),O=s.seats.findIndex(W=>W.human),H=O>=0;C.setEnabled(H),H&&($&&C.syncPointer($.x,$.y),I());const _=new Ns(D,{mode:s.mode,mapId:s.map,mapText:R,seed:s.seed,seats:s.seats,spawns:F.spawns,kings:F.kings,plans:F.plans,budgetScale:2,speed:H?1:s.speed??xt,intro:jt,human:H?C:void 0,assist:s.assist,aid:s.aid,playSpeed:H?s.playSpeed:void 0,onStatus:U,",
        "const F=Me(t,s.roundPlan,s.map),O=s.seats.findIndex(W=>W.human),H=O>=0,HS=s.seats.map((W,X)=>W.human?X:-1).filter(W=>W>=0),In=H&&window.__EP11Local?.createInput?window.__EP11Local.createInput(C,s):void 0,engDelay=typeof s.engineDelay==\"number\"?s.engineDelay:(H?(s.delay?4:window.__EP11Local?.delaySteps??0):4);C.setEnabled(H),H&&($&&C.syncPointer($.x,$.y),I());const _=new Ns(D,{mode:s.mode,mapId:s.map,mapText:R,seed:s.seed,seats:s.seats,spawns:F.spawns,kings:F.kings,plans:F.plans,budgetScale:2,speed:H?1:s.speed??xt,intro:jt,human:H?(In||C):void 0,delay:engDelay,assist:s.assist,aid:s.aid,playSpeed:H?s.playSpeed:void 0,onStatus:U,",
        "ie-ns-options")

s = sub(s,
        "C.teamOf=K=>W.players[K]?.team??K,C.terrain=Ls(W),await _t(W,s.seats,O,-jt),",
        "C.teamOf=K=>W.players[K]?.team??K,C.terrain=Ls(W),In&&(In.teamOf=C.teamOf,In.terrain=C.terrain,In.onMatchStart?.(W)),HS.length>1&&c?.setDuo?.(HS),await _t(W,s.seats,O,-jt),",
        "ie-before-start")

s = sub(s,
        "s.onEnd?.(W,_),(!c||P)&&le()",
        "In?.onMatchEnd?.(W),s.onEnd?.(W,_),(!c||P)&&le()",
        "ie-on-end")

s = sub(s,
        "y={kind:\"live\",P:_.replay,seats:s.seats,match:_,humanIdx:O,mode:s.mode,map:s.map,seed:s.seed,onEnd:s.onEnd,restart:s.restart,title:s.title},window.__ep11Match=_,Tt(),_.run()",
        "y={kind:\"live\",P:_.replay,seats:s.seats,match:_,humanIdx:O,humanSeats:HS,input:In,mode:s.mode,map:s.map,seed:s.seed,onEnd:s.onEnd,restart:s.restart,title:s.title},window.__ep11Match=_,Tt(),_.run()",
        "ie-session")

# N8: expose page API for the local extension
s = sub(s,
        "v=Us(M);v.human.edgeGuard=e.guard!==!1;const k=Xs(M,v),f=Js(M,v),u=Zs(M,v),p=zs(M,v);",
        "v=Us(M);v.human.edgeGuard=e.guard!==!1;const k=Xs(M,v),f=Js(M,v),u=Zs(M,v),p=zs(M,v);window.__EP11_PAGE__=v,window.__EP11_LIB__={qs,Ls,$e,be,tt,it,humanSeat:v.humanSeat};",
        "expose-page-api")

(APP / "assets" / "arena-page-C2GLZUtq.js").write_text(s, encoding="utf-8")

# ----------------------------------------------------------------------------
# view bundle (shared camera for 2..4 humans, HUD human colours)
# ----------------------------------------------------------------------------
v = (ORIG / "view-Cr3pDVxl.js").read_text(encoding="utf-8")

v = sub(v,
        "delayView=!1;follow=!1;interactive=!0;aim=null;",
        "delayView=!1;follow=!1;duo=null;duoCam={tgt:new N,dist:20,ready:!1};fpsCap=0;gfxScale=1;gfxAuto=!0;lastDraw=0;poses=null;interactive=!0;aim=null;",
        "view-fields")

# V1: optional frame-rate cap (0 = follow display) wrapped around the RAF tick
v = sub(v,
        "_tick=t=>{if(this.rafId=0,this.destroyed||document.hidden){this.lastTs=null;return}this.frame(t),this.wantsLoop()?this.rafId=requestAnimationFrame(this._tick):this.lastTs=null}",
        "_tick=t=>{if(this.rafId=0,this.destroyed||document.hidden){this.lastTs=null;return}if(this.fpsCap>0&&this.lastDraw&&t-this.lastDraw<1e3/this.fpsCap-.8){this.rafId=requestAnimationFrame(this._tick);return}this.lastDraw=t,this.frame(t),this.wantsLoop()?this.rafId=requestAnimationFrame(this._tick):this.lastTs=null}",
        "view-fps-cap")

# V2: the slow-frame auto DPR drop only runs on the High preset
v = sub(v,
        "s.fps<40&&this.dpr>1?++s.slow",
        "s.fps<40&&this.dpr>1&&this.gfxAuto?++s.slow",
        "view-auto-dpr")

# V3: expose the smoothed render poses so aim markers can follow rendered players
v = sub(v,
        "const{poses:l,movers:h}=this.stage.apply(e,this.terrain.pieceList,a);this.terrain.update(e,h);",
        "const{poses:l,movers:h}=this.stage.apply(e,this.terrain.pieceList,a);this.poses=l;this.terrain.update(e,h);",
        "view-poses")

duo_methods = (
    "setDuo(t){this.duo=t&&t.length>1?t.slice():null;this.duoCam.ready=!1,this.requestRender()}"
    "setGraphics(o={}){"
    "if(o.resScale!==void 0)this.gfxScale=Math.max(.3,Math.min(1,+o.resScale||1));"
    "if(o.fpsCap!==void 0)this.fpsCap=Math.max(0,+o.fpsCap||0);"
    "this.gfxAuto=!1;"
    "const want=Math.max(.3,(window.devicePixelRatio||1)*(this.gfxScale??1));"
    "if(Math.abs(want-this.dpr)>.001){this.dpr=want;this.renderer.setPixelRatio(this.dpr);this.resize()}"
    "const sh=o.shadow!==void 0?!!o.shadow:this.renderer.shadowMap.enabled;"
    "if(this.renderer.shadowMap.enabled!==sh){this.renderer.shadowMap.enabled=sh;"
    "if(this.scene)this.scene.traverse(n=>{if(n.material){const ms=Array.isArray(n.material)?n.material:[n.material];for(const m of ms)m.needsUpdate=!0}});"
    "if(sh)this.renderer.shadowMap.needsUpdate=!0}"
    "this.lastDraw=0,this.requestRender()}"
    "duoCamUpdate(t,l,s){"
    "const n=this.viewW||640,o=this.viewH||360,HS=this.duo,xs=[],ys=[];"
    "for(const pass of[1,0]){"
    "for(const i of HS){const p=l?.[i]||s.players[i];if(!p||!isFinite(p.x)||!isFinite(p.y))continue;"
    "if(pass&&(p.visible===!1||p.slice))continue;xs.push(p.x),ys.push(p.y)}"
    "if(xs.length)break;}"
    "if(!xs.length)return;"
    "const pad=3.2,W=s.Wm,H=s.Hm;let x0=Math.min(...xs)-pad,x1=Math.max(...xs)+pad,y0=Math.min(...ys)-pad,y1=Math.max(...ys)+pad;"
    "if(x1-x0>W)x0=0,x1=W;else{x0=Math.max(0,x0),x1=Math.min(W,x1)}"
    "if(y1-y0>H)y0=0,y1=H;else{y0=Math.max(0,y0),y1=Math.min(H,y1)}"
    "const cx=(x0+x1)/2,cy=(y0+y1)/2,top=(this.hud?this.hud.barBottom():0)+10,bot=o-10,left=12,right=n-12,"
    "corners=[];for(const X of[x0,x1])for(const Y of[y0,y1])for(const Z of[0,1.5])corners.push(new N(X,Z,Y));"
    "const cam=this.camera,tmp=new N,pitch=58*Math.PI/180,dc=this.duoCam,"
    "fits=d=>{cam.position.set(cx,Math.sin(pitch)*d,cy+Math.cos(pitch)*d),cam.lookAt(cx,0,cy),cam.updateMatrixWorld();"
    "for(const c of corners){tmp.copy(c).project(cam);const px=(tmp.x*.5+.5)*n,py=(-tmp.y*.5+.5)*o;if(tmp.z>1||px<left||px>right||py<top||py>bot)return!1}return!0};"
    "let lo=6,hi=Math.max(20,this.home.dist),best=hi;"
    "if(fits(lo))best=lo;else{for(let i=0;i<11;i++){const mid=(lo+hi)/2;if(fits(mid))best=mid,hi=mid;else lo=mid}best=Math.min(best,this.home.dist)}"
    "if(!dc.ready)dc.tgt.set(cx,0,cy),dc.dist=best,dc.ready=!0;"
    "const kt=1-Math.exp(-Math.max(t,0)/.22),kd=1-Math.exp(-Math.max(t,0)/.3);"
    "dc.tgt.x+=(cx-dc.tgt.x)*kt,dc.tgt.z+=(cy-dc.tgt.z)*kt,dc.dist+=(best-dc.dist)*kd;"
    "cam.position.set(dc.tgt.x,Math.sin(pitch)*dc.dist,dc.tgt.z+Math.cos(pitch)*dc.dist),cam.lookAt(dc.tgt),cam.updateMatrixWorld()}"
    "humanState(){"
)
v = sub(v,
        "setFollow(t){this.follow=t,t?this.requestRender():this.resetCamera()}humanState(){",
        "setFollow(t){this.follow=t,t?this.requestRender():this.resetCamera()}" + duo_methods,
        "view-duo-methods")

old_block = ("if(r&&f&&e>-12){const c=this.project(r.x,r.y,(r.z||0)+2.05);c?(this.youEl.style.display=\"block\","
             "this.youEl.style.transform=`translate(${c[0].toFixed(1)}px,${c[1].toFixed(1)}px) translate(-50%,-100%)`):"
             "this.youEl.style.display=\"none\"}else this.youEl.style.display=\"none\";"
             "if(this.follow&&r&&this.liveClock!==void 0){Ge.set(Kt(r.x,0,s.Wm),0,Kt(r.y,0,s.Hm));"
             "const c=1-Math.exp(-t/.25);this.camTgt.lerp(Ge,t>0?c:1);const m=58*Math.PI/180,"
             "u=Math.min(this.home.dist,Math.max(13,this.home.dist*.6));"
             "this.camera.position.set(this.camTgt.x,Math.sin(m)*u,this.camTgt.z+Math.cos(m)*u),this.camera.lookAt(this.camTgt)}"
             "else this.interactive&&this.controls.update();")
new_block = ("if(r&&f&&e>-12&&!this.duo){const c=this.project(r.x,r.y,(r.z||0)+2.05);c?(this.youEl.style.display=\"block\","
             "this.youEl.style.transform=`translate(${c[0].toFixed(1)}px,${c[1].toFixed(1)}px) translate(-50%,-100%)`):"
             "this.youEl.style.display=\"none\"}else this.youEl.style.display=\"none\";"
             "if(this.duo&&this.duo.length>1){this.liveClock!==void 0&&e>=-12&&this.duoCamUpdate(t,l,s)}"
             "else if(this.follow&&r&&this.liveClock!==void 0){Ge.set(Kt(r.x,0,s.Wm),0,Kt(r.y,0,s.Hm));"
             "const c=1-Math.exp(-t/.25);this.camTgt.lerp(Ge,t>0?c:1);const m=58*Math.PI/180,"
             "u=Math.min(this.home.dist,Math.max(13,this.home.dist*.6));"
             "this.camera.position.set(this.camTgt.x,Math.sin(m)*u,this.camTgt.z+Math.cos(m)*u),this.camera.lookAt(this.camTgt)}"
             "else if(!this.duo)this.interactive&&this.controls.update();")
v = sub(v, old_block, new_block, "view-duo-render")

# HUD: labels are seat names (P1..P4), never append "（你）"
v = sub(v,
        "label(t){const s=this.info.labels[t];return s+(t===this.info.you&&s!==\"你\"?\"（你）\":\"\")}",
        "label(t){return this.info.labels[t]}",
        "view-hud-label")
# HUD: every human seat gets a colour ring (multi-human matches)
v = sub(v,
        "M===this.info.you&&(a.strokeStyle=\"#F5A524\"",
        "(Array.isArray(this.info.you)?this.info.you.includes(M):M===this.info.you)&&(a.strokeStyle=window.__EP11Local?.colorOfSeat?.(M)||\"#F5A524\"",
        "view-hud-ring")
v = sub(v,
        "teamNames:e.teamNames,you:this.human,onReady:()=>this.requestRender()",
        "teamNames:e.teamNames,you:this.duo?this.duo.slice():this.human,onReady:()=>this.requestRender()",
        "view-hud-you")

(APP / "assets" / "view-Cr3pDVxl.js").write_text(v, encoding="utf-8")

# ----------------------------------------------------------------------------
# kit bundle: no external fetch
# ----------------------------------------------------------------------------
k = (ORIG / "kit-BrcRK33o.js").read_text(encoding="utf-8")
k = sub(k, "https://benchmark.meowllm.top/api/summary", "/api/bench-summary", "kit-bench-url")
(APP / "assets" / "kit-BrcRK33o.js").write_text(k, encoding="utf-8")

# ----------------------------------------------------------------------------
# HTML shell (index only; the replay page is intentionally not shipped)
# ----------------------------------------------------------------------------
HEAD = """<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title}</title>
<meta name="description" content="{desc}">
<meta name="author" content="GiftedScout (desktop port); original game: meow-ai-arena contributors">
<meta name="theme-color" content="#faf8f3">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/mw/meow.7238586d.css">
<script src="/mw/meow-shell.eaca2531.js"></script>
<script type="module" crossorigin src="/assets/ep11_play-BdGasiQO.js"></script>
<link rel="modulepreload" crossorigin href="/assets/kit-BrcRK33o.js">
<link rel="modulepreload" crossorigin href="/assets/arena-Zk4GajrK.js">
<link rel="modulepreload" crossorigin href="/assets/data-oOJDoELH.js">
<link rel="modulepreload" crossorigin href="/assets/chars-p1Mh8tZ6.js">
<link rel="modulepreload" crossorigin href="/assets/engine-DYftCeyV.js">
<link rel="modulepreload" crossorigin href="/assets/three.module-DczfG5Yq.js">
<link rel="modulepreload" crossorigin href="/assets/view-Cr3pDVxl.js">
<link rel="modulepreload" crossorigin href="/assets/arena-page-C2GLZUtq.js">
<link rel="stylesheet" crossorigin href="/assets/arena-page-CD7GCwiV.css">
<link rel="stylesheet" href="/local/local.css">
<script type="module" crossorigin src="/local/local-ext.js"></script>
</head>
<body class="mw-page">
</body>
</html>
"""
(APP / "index.html").write_text(HEAD.format(
    title="回旋镖大作战",
    desc="回旋镖大作战：26 位 AI 对手、13 张地图、6 种赛制，支持最多 4 名玩家同屏对战与手柄操作。"), encoding="utf-8")

# drop the retired curated-replay entry from app/assets if present
for stale in (APP / "replay.html", APP / "assets" / "ep11_replay-R7XSK_MK.js"):
    if stale.exists():
        stale.unlink()

print("patched arena-page, view, kit -> app/assets")
print("wrote app/index.html")
