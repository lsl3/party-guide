(function () {
  "use strict";

  const D = window.PMG;
  const app = document.getElementById("app");
  if (!D || !app) return;

  const STORAGE_KEY = "pmg_prep_v1";
  const CHECK_STORAGE_KEY = "pmg_checks_v1";
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const materialsById = new Map(D.materials.map(m => [m.id, m]));
  const workspacesById = new Map(D.workspaces.map(w => [w.id, w]));
  const groupsById = new Map(D.groups.map(g => [g.id, g]));
  const ALLOWED_EVIDENCE_SOURCES = new Set(["S1", "S2", "S8", "S9"]);
  const evidenceById = new Map(D.evidence.filter(e => ALLOWED_EVIDENCE_SOURCES.has(e.sourceId)).map(e => [e.id, e]));
  const sourcesById = new Map(D.sources.map(s => [s.id, s]));
  const GROUP_ACCENTS = {g1:"#8d4b59", g2:"#9d6b2f", g3:"#9e5631", g4:"#34637d", g5:"#7a2431"};
  const journeyStages = D.journey || [];
  const journeyStageById = new Map(journeyStages.map(s => [s.id, s]));
  const journeySubById = new Map();
  const journeyActionByKey = new Map();
  const materialRoute = new Map();
  const materialRoutes = new Map();
  const pitfallStage = new Map();
  const checkKey = (subId, idx) => subId + ":" + idx;
  const validCheckIds = new Set();
  journeyStages.forEach(st => st.subStages.forEach(sub => {
    journeySubById.set(sub.id, sub);
    sub.actions.forEach(act => {
      journeyActionByKey.set(st.id + "|" + sub.id + "|" + act.id, act);
      if (act.type === "materials") act.materialIds.forEach(id => {
        const route = {stageId:st.id, subId:sub.id, actionId:act.id};
        if (!materialRoute.has(id)) materialRoute.set(id, route);
        if (!materialRoutes.has(id)) materialRoutes.set(id, []);
        const placements = materialRoutes.get(id);
        if (!placements.some(r => r.subId === sub.id)) placements.push(route);
      });
      if (act.type === "notes") (act.pitfallIds || []).forEach(id => { if (!pitfallStage.has(id)) pitfallStage.set(id, st.id); });
      if (act.type === "check") (act.items || []).forEach((_, idx) => validCheckIds.add(checkKey(sub.id, idx)));
    });
  }));
  const legacyWorkspaceDefault = {
    w1:{stageId:"s1",subId:"s1-1",actionId:"qual"}, w2:{stageId:"s2",subId:"s2-1",actionId:"qual"},
    w3:{stageId:"s3",subId:"s3-1",actionId:"qual"}, w4:{stageId:"s4",subId:"s4-1",actionId:"qual"},
    w5:{stageId:"s5",subId:"s5-1",actionId:"qual"}, w6:{stageId:"s6",subId:"s6-1",actionId:"qual"},
    w7:{stageId:"s7",subId:"s7-1",actionId:"qual"}, w8:{stageId:"s8",subId:"s8-1",actionId:"qual"}
  };
  const timelineStageByLabel = {
    "收到申请书后谈话":"s1", "确定为入党积极分子":"s2", "入党积极分子思想汇报":"s3",
    "党支部考察入党积极分子":"s3", "入党积极分子培养教育和考察":"s3", "入党积极分子党课培训":"s3",
    "发展对象公示":"s4", "发展对象集中培训":"s5", "政审结果有效期":"s5", "党委预审完成":"s6",
    "预审合格后提交支部党员大会":"s6", "党委审批接收预备党员":"s6", "入党宣誓":"s7", "预备期":"s7",
    "预备期书面汇报与支部考察":"s7", "预备党员集中培训":"s7", "提出转正申请":"s8", "转正支部党员大会":"s8",
    "党委审批预备党员转正":"s8", "党龄":"s8"
  };
  const timelineStageId = x => timelineStageByLabel[x.label] || null;

  function loadPrep() {
    try {
      const arr = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      if (!Array.isArray(arr)) return new Set();
      return new Set(arr.filter(id => materialsById.has(id)));
    } catch (_) { return new Set(); }
  }

  function loadChecks() {
    try {
      const arr = JSON.parse(localStorage.getItem(CHECK_STORAGE_KEY) || "[]");
      if (!Array.isArray(arr)) return new Set();
      return new Set(arr.filter(id => validCheckIds.has(id)));
    } catch (_) { return new Set(); }
  }

  const state = {
    prep: loadPrep(),
    checks: loadChecks(),
    openStages: new Set(),
    openSubs: new Set(),
    openGroups: new Set(D.groups.map(g => g.id)),
    openMaterials: new Set(),
    openPitfalls: new Set(),
    materialFilter: "all",
    pitfallFilter: "all",
    timelineFilter: "all",
    lastCiteTrigger: null,
    toastTimer: null
  };

  function savePrep() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(state.prep).sort()));
    } catch (_) { /* 文件协议或隐私模式下不可写时，仍可无保存使用 */ }
  }

  function saveChecks() {
    try {
      localStorage.setItem(CHECK_STORAGE_KEY, JSON.stringify(Array.from(state.checks).sort()));
    } catch (_) { /* 文件协议或隐私模式下不可写时，仍可无保存使用 */ }
  }

  function publicText(value) { return String(value == null ? "" : value); }

  function esc(value) {
    return publicText(value).replace(/[&<>"']/g, c => (
      {"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"}[c]
    ));
  }

  function icon(name, extra) {
    return '<svg class="icon' + (extra ? " " + extra : "") + '" aria-hidden="true"><use href="#i-' + name + '"></use></svg>';
  }

  function pad2(n) { return String(n).padStart(2, "0"); }

  function shortCite(ev) {
    if (!ev) return "";
    if (ev.sourceId === "S1") return "《细则》" + ev.locator.split("，")[0].split("／")[0];
    if (ev.sourceId === "S2") return "答记者问";
    if (ev.sourceId === "S8") return "《党章》第六条";
    if (ev.sourceId === "S9") return "《党徽党旗条例》";
    return ev.id;
  }
  function renderCites(refs) {
    const unique = Array.from(new Set(refs || [])).filter(id => evidenceById.has(id));
    if (!unique.length) return "";
    return '<div class="cites"><span class="cites-label">依据</span>' + unique.map(id => {
      const ev = evidenceById.get(id);
      return '<button type="button" class="cite" data-cite="' + esc(id) + '" title="查看依据摘录" aria-label="查看依据：' + esc(ev.locator) + '">' + esc(shortCite(ev)) + '</button>';
    }).join("") + '</div>';
  }

  function toast(message) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = message;
    el.classList.add("show");
    window.clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(() => el.classList.remove("show"), 2400);
  }

  function getRoute() {
    let raw = (location.hash || "#/overview").replace(/^#\/?/, "");
    let parts;
    try { parts = raw.split("/").filter(Boolean).map(decodeURIComponent); }
    catch (_) { parts = raw.split("/").filter(Boolean); }
    if (!parts.length || parts[0] === "overview") return {name:"overview"};
    if (parts[0] === "w") {
      if (parts[2] && materialRoute.has(parts[2])) return {name:"material", materialId:parts[2]};
      const target = legacyWorkspaceDefault[parts[1]];
      return target ? Object.assign({name:"journey"}, target) : {name:"notfound"};
    }
    if (parts[0] === "j") {
      const st = journeyStageById.get(parts[1]);
      if (!st) return {name:"notfound"};
      const sub = st.subStages.find(x => x.id === parts[2]) || st.subStages[0];
      const act = sub.actions.find(x => x.id === parts[3]) || sub.actions[0];
      return {name:"journey", stageId:st.id, subId:sub.id, actionId:act.id};
    }
    if (parts[0] === "material") {
      if (!materialsById.has(parts[1])) return {name:"notfound"};
      const from = (materialRoutes.get(parts[1]) || []).find(r => r.stageId === parts[2] && r.subId === parts[3]) || null;
      return {name:"material", materialId:parts[1], from};
    }
    if (parts[0] === "materials") return {name:"materials"};
    if (parts[0] === "timeline") return {name:"timeline"};
    if (parts[0] === "pitfalls") return {name:"pitfalls"};
    return {name:"notfound"};
  }

  function prepareRoute(route) {
    if (route.name === "journey") {
      state.openStages = new Set([route.stageId]);
      state.openSubs = new Set([route.subId]);
    }
    if (route.name === "material") {
      const target = route.from || materialRoute.get(route.materialId);
      if (target) { state.openStages = new Set([target.stageId]); state.openSubs = new Set([target.subId]); }
    }
    if (route.name === "workspace") {
      const ws = workspacesById.get(route.wsId);
      if (ws) {
        state.openGroups.add(ws.groupId);
        if (route.materialId && ws.materials.includes(route.materialId)) state.openMaterials.add(route.materialId);
      }
    }
  }

  function activeGroupFor(route) {
    if (route.name === "workspace") {
      const ws = workspacesById.get(route.wsId);
      return ws ? ws.groupId : null;
    }
    if (route.name === "materials" && state.materialFilter !== "all") return state.materialFilter;
    if (route.name === "timeline" && state.timelineFilter !== "all") return state.timelineFilter;
    if (route.name === "pitfalls" && state.pitfallFilter !== "all") return state.pitfallFilter;
    return null;
  }

  function renderNav(route) {
    const activeGroup = activeGroupFor(route);
    const activeWs = route.name === "workspace" ? route.wsId : "";
    const groups = D.groups.map(g => {
      const children = D.workspaces.filter(w => w.groupId === g.id).map(w => {
        const active = activeWs === w.id;
        return '<a class="nav-child' + (active ? " active" : "") + '" href="#/w/' + w.id + '"' + (active ? ' aria-current="page"' : "") + '>' + esc(w.nav) + '</a>';
      }).join("");
      return '<details class="nav-group" data-group="' + g.id + '"' + (state.openGroups.has(g.id) ? " open" : "") + '>' +
        '<summary style="--accent:' + GROUP_ACCENTS[g.id] + '"><span class="nav-num">' + g.num + '</span><span class="nav-group-label">' + esc(g.navTitle) + '</span><span class="nav-chev">' + icon("chevron-down") + '</span></summary>' +
        '<div class="nav-children">' + children + '</div>' +
      '</details>';
    }).join("");

    const toolActive = name => route.name === name ? " active" : "";
    const tree = '<div class="nav-shell">' +
      '<div class="nav-topline"><span>办理目录</span><button type="button" class="nav-close" id="navClose" aria-label="关闭办理导航">' + icon("close") + '</button></div>' +
      '<a class="nav-overview' + (route.name === "overview" ? " active" : "") + '" href="#/overview"><span>' + icon("map") + '</span><span>全过程总览</span></a>' +
      '<div class="nav-section-title">五个阶段 · 点开转段</div>' + groups +
      '<div class="nav-section-title">速查工具</div>' +
      '<div class="nav-tools">' +
        '<a class="nav-tool' + toolActive("materials") + '" href="#/materials">' + icon("file-text") + '<span>材料速查</span><span class="nav-tool-meta">' + D.materials.length + ' 项</span></a>' +
        '<a class="nav-tool' + toolActive("timeline") + '" href="#/timeline">' + icon("clock") + '<span>时间节点</span><span class="nav-tool-meta">' + D.timeline.length + ' 个</span></a>' +
        '<a class="nav-tool' + toolActive("pitfalls") + '" href="#/pitfalls">' + icon("alert") + '<span>易错与退回</span><span class="nav-tool-meta">' + D.pitfalls.length + ' 条</span></a>' +
      '</div>' +
      '<div class="sidebar-foot">' +
        '<strong>本机材料准备勾选</strong>' +
        '只在本机浏览器记住“已备”的材料编号，不保存姓名、身份证号、联系方式等个人信息。不会上传。' +
        '<br><button type="button" class="sidebar-reset" data-reset-prep' + (state.prep.size ? "" : " disabled") + '>' + icon("reset") + ' 清空本机勾选</button>' +
      '</div>' +
    '</div>';
    document.getElementById("navTree").innerHTML = tree;
  }

  function prepStatus(ids) {
    const total = ids.length;
    const ready = ids.filter(id => state.prep.has(id)).length;
    const cls = ready === 0 ? "none" : (ready === total ? "all" : "some");
    const mark = ready === 0 ? "*" : (ready === total ? "✓" : "-");
    return {total, ready, cls, mark};
  }

  function activeJourneyPath(route) {
    if (route.name === "journey") return {stageId:route.stageId, subId:route.subId, actionId:route.actionId};
    if (route.name === "material") return route.from || materialRoute.get(route.materialId) || null;
    return null;
  }

  function renderJourneyNav(route) {
    const active = activeJourneyPath(route);
    const stageHtml = journeyStages.map(st => {
      if (st.id === "s9") {
        const isActive = !!(active && active.stageId === st.id);
        return '<a class="nav-stage-link kind-' + st.kind + (isActive ? " active" : "") + '" href="' + stageDefaultHref(st) + '"' + (isActive ? ' aria-current="page"' : '') + '><span class="nav-num">' + st.num + '</span><span class="nav-stage-name">' + esc(st.name) + '</span><span class="nav-go">' + icon("arrow-right") + '</span></a>';
      }
      const subs = st.subStages.map(sub => {
        const links = sub.actions.map(act => {
          const isActive = !!(active && active.stageId === st.id && active.subId === sub.id && active.actionId === act.id);
          let tail = "";
          if (act.type === "materials") {
            const ps = prepStatus(act.materialIds);
            const word = ps.cls === "all" ? "全部已备" : (ps.cls === "some" ? "部分已备" : "尚未标记已备");
            tail = '<span class="nav-prep nav-' + ps.cls + '" title="' + word + '（' + ps.ready + '/' + ps.total + '）" aria-label="' + word + '，' + ps.ready + '／' + ps.total + '"><span class="nav-prep-mark" aria-hidden="true">' + ps.mark + '</span><span class="nav-prep-count">' + ps.ready + '/' + ps.total + '</span></span>';
          }
          return '<a class="nav-action type-' + act.type + (isActive ? " active" : "") + '" href="#/j/' + st.id + '/' + sub.id + '/' + act.id + '"' + (isActive ? ' aria-current="page"' : '') + '><span>' + esc(act.label) + '</span>' + tail + '</a>';
        }).join("");
        return '<details class="nav-sub" data-stage="' + st.id + '" data-sub="' + sub.id + '"' + (state.openSubs.has(sub.id) ? " open" : "") + '>' +
          '<summary><span class="nav-sub-name">' + esc(sub.name) + '</span><span class="nav-chev">' + icon("chevron-down") + '</span></summary>' +
          '<div class="nav-actions">' + links + '</div>' +
        '</details>';
      }).join("");
      return '<details class="nav-stage kind-' + st.kind + '" data-stage="' + st.id + '"' + (state.openStages.has(st.id) ? " open" : "") + '>' +
        '<summary><span class="nav-num">' + st.num + '</span><span class="nav-stage-name">' + esc(st.name) + '</span><span class="nav-chev">' + icon("chevron-down") + '</span></summary>' +
        '<div class="nav-sub-wrap">' + subs + '</div>' +
      '</details>';
    }).join("");

    const tree = '<div class="nav-shell">' +
      '<div class="nav-topline"><button type="button" class="nav-close" id="navClose" aria-label="关闭办理导航">' + icon("close") + '</button></div>' +
      '<a class="nav-overview' + (route.name === "overview" ? " active" : "") + '" href="#/overview"><span>' + icon("map") + '</span><span>全过程总览</span></a>' +
      '<div class="nav-stages">' + stageHtml + '</div>' +
      '<div class="sidebar-foot">' +
        '<strong>本机准备与核对勾选</strong>' +
        '只在本机浏览器记住“已备”的材料编号和核查要点的核对标记，不保存姓名、身份证号、联系方式等个人信息，不会上传。' +
        '<div class="prep-legend"><span><b>*</b> 未备</span><span><b>-</b> 部分已备</span><span><b>✓</b> 全部已备</span></div>' +
        '<button type="button" class="sidebar-reset" data-reset-prep' + ((state.prep.size || state.checks.size) ? "" : " disabled") + '>' + icon("reset") + ' 清空本机勾选</button>' +
      '</div>' +
    '</div>';
    document.getElementById("navTree").innerHTML = tree;
  }

  function updateChrome(route) {
    $$("[data-last-updated]").forEach(el => { el.textContent = D.meta.lastUpdated || D.meta.verifiedAt; });
    const count = document.getElementById("prepCount");
    if (count) count.textContent = String(state.prep.size);
    $$("[data-top-tool]").forEach(el => {
      const isActive = el.getAttribute("data-top-tool") === route.name;
      el.classList.toggle("active", isActive);
      if (isActive) el.setAttribute("aria-current", "page");
      else el.removeAttribute("aria-current");
    });
    let title = "党员发展全过程指引";
    if (route.name === "journey") {
      const st = journeyStageById.get(route.stageId);
      const sub = journeySubById.get(route.subId);
      if (st && sub) title = sub.name + " · " + st.name + " · 党员发展全过程指引";
    } else if (route.name === "material") {
      const m = materialsById.get(route.materialId);
      if (m) title = m.name + " · 材料说明 · 党员发展全过程指引";
    } else if (route.name === "materials") title = "材料速查 · 党员发展全过程指引";
    else if (route.name === "timeline") title = "时间节点 · 党员发展全过程指引";
    else if (route.name === "pitfalls") title = "易错与退回 · 党员发展全过程指引";
    else if (route.name === "notfound") title = "未找到页面 · 党员发展全过程指引";
    else title = "全过程总览 · 党员发展全过程指引";
    document.title = title;
  }

  function actorClass(actor) {
    const a = actor || "";
    if (/党校|分党校/.test(a)) return "training";
    if (/本人|申请人|积极分子|发展对象|预备党员/.test(a) && !/书记|委员|支部|党委|小组|培养联系人|介绍人|辅导员|班主任|导师/.test(a)) return "self";
    if (/学部党委|基层党委|学校党委|党委（|上级党委|党委委员|组织员/.test(a) && !/党支部书记|支部委员会|支部党员/.test(a)) return "committee";
    if (/党支部|党支部书记|副书记|组织委员|支部委员会|支委会|党小组|支部书记|支部大会/.test(a)) return "branch";
    return "other";
  }

  function actorTag(actor) {
    return '<span class="actor-tag actor-' + actorClass(actor) + '">' + esc(actor) + '</span>';
  }

  function renderSteps(steps, withCites) {
    return '<ol class="process-list">' + steps.map((s, i) =>
      '<li class="process-step"><span class="step-num">' + (i + 1) + '</span><div class="step-content">' +
        '<div class="step-meta">' + actorTag(s.actor) + '</div>' +
        '<h5>' + esc(s.title) + '</h5><p>' + esc(s.detail) + '</p>' +
        (withCites ? renderCites(s.refs) : "") +
      '</div></li>'
    ).join("") + '</ol>';
  }

  function alertLabel(kind) {
    return ({local:"额外说明", conflict:"修订差异", pending:"待党委确认"})[kind] || "提示";
  }

  function renderAlert(a, withMore) {
    return '<aside class="callout ' + esc(a.kind || "local") + '">' +
      '<div class="callout-head"><span class="callout-tag">' + alertLabel(a.kind) + '</span><h3>' + esc(a.title) + '</h3></div>' +
      '<p>' + esc(a.text) + '</p>' +
      '<div class="callout-foot">' + renderCites(a.refs) + '</div>' +
    '</aside>';
  }

  /* ------------------------------ 总览 ------------------------------ */

  /* ------------------------------ v0.2 总览 ------------------------------ */

  function stageDefaultHref(st) {
    const sub = st.subStages[0];
    const act = sub.actions[0];
    return '#/j/' + st.id + '/' + sub.id + '/' + act.id;
  }

  function stageKindLabel(kind) {
    return kind === "period" ? "培养考察期间" : (kind === "ongoing" ? "持续向前" : "关键节点");
  }

  function renderJourneyTimeline() {
    const nodes = journeyStages.map((st, i) => {
      const sub = st.subStages[0];
      const href = stageDefaultHref(st);
      let nm = esc(st.name);
      if (st.name.includes("（")) nm = esc(st.name.slice(0, st.name.indexOf("（"))) + '<span class="journey-name-sub">' + esc(st.name.slice(st.name.indexOf("（"))) + '</span>';
      return '<a class="journey-node kind-' + st.kind + '" href="' + href + '" title="' + esc(st.summary) + '" aria-label="' + esc(st.name + "：" + st.summary) + '">' +
        '<span class="journey-dot"><span>' + st.num + '</span></span>' +
        '<span class="journey-copy"><span class="journey-kind">' + stageKindLabel(st.kind) + '</span><span class="journey-name">' + nm + '</span></span>' +
        '<span class="journey-go" aria-hidden="true">' + icon("arrow-right") + '</span>' +
      '</a>';
    }).join("");
    return '<section class="journey-overview" aria-labelledby="journey-title">' +
      '<div class="journey-head"><div><div class="eyebrow">入党全过程 · 九个脚步</div><h1 id="journey-title">从申请入党，到成为正式党员</h1></div><div class="journey-head-side"><span class="updated-pill">最近更新 ' + esc(D.meta.lastUpdated || D.meta.verifiedAt) + '</span></div></div>' +
      '<div class="journey-track" role="list" aria-label="入党全过程九个阶段">' + nodes + '</div>' +
      '<div class="journey-legend"><span><i class="lg-dot milestone"></i>关键节点</span><span><i class="lg-dot period"></i>培养考察期间</span><span><i class="lg-dot ongoing"></i>正式党员期间</span><span class="journey-tip">' + icon("info") + ' 从左到右看全程；手机上可左右滑动，点击任一节点进入</span></div>' +
    '</section>';
  }

  function renderKeyDates() {
    const dates = [
      {label:"提交入党申请书时间", text:"申请书的落款日期；实际收到日期以党支部登记为准，后续材料要保持一致。"},
      {label:"成为入党积极分子时间", text:"支委会研究决定的时间（不设支委会的支部，由支部党员大会研究决定）。"},
      {label:"确定为发展对象时间", text:"公示期结束、不影响发展对象考核结果后确定。不是公示开始之日。"},
      {label:"成为预备党员时间", text:"即“入党时间”：党支部党员大会确定接收为预备党员之日，预备期从这一天算起。"},
      {label:"转正时间", text:"预备期满即为“转正之日”，一般为成为预备党员的下一年同月同日（即使支部大会决议和上级党委审批在该日之后）。"},
      {label:"党龄从哪天算", text:"从成为正式党员之日算起，转正后开始计算党龄。"}
    ];
    const otherInfo = [
      "所在党支部全称（如有变动，记清每个阶段所在支部）",
      "2名培养联系人、2名入党介绍人的姓名",
      "《积极分子考察写实表》编号（一人一表一编号）",
      "《入党志愿书》编号（一人一书一编号）",
    ];
    return '<section class="keydates-card" aria-labelledby="keydates-title">' +
      '<div class="keydates-main"><div class="eyebrow">建议留档 · 随手记</div><h2 id="keydates-title">这几个日子，请记牢</h2><p class="keydates-sub">以后填表、谈话、核档案都会用到。记清“哪一天发生、从什么时候算起”。</p><ol class="date-list">' +
      dates.map((d, i) => '<li class="date-item"><span class="date-no">' + pad2(i + 1) + '</span><div class="date-body"><div class="date-title">' + esc(d.label) + '</div><p>' + esc(d.text) + '</p></div></li>').join("") +
      '</ol></div>' +
      '<aside class="keyinfo-side"><div class="keyinfo-head">' + icon("card") + '<span>还要记住这些信息</span></div><ul class="keyinfo-list">' + otherInfo.map(x => '<li>' + esc(x) + '</li>').join("") + '</ul></aside>' +
    '</section>';
  }

  function renderRevisionChanges() {
    const cards = D.conflicts.map(c => {
      const hasCentralCitation = (c.refs || []).some(id => evidenceById.has(id));
      const isLocal = c.scope === "local";
      const scopeLabel = isLocal ? "额外说明" : "修订差异";
      return '<article class="conflict-card scope-' + (isLocal ? "local" : "central") + '"><div class="conflict-head"><span class="conflict-id">' + c.id + '</span><h3>' + esc(c.title) + '</h3><span class="conflict-scope scope-' + (isLocal ? "local" : "central") + '">' + scopeLabel + '</span></div>' +
        '<div class="compare-grid"><div class="compare-cell compare-old"><strong>' + esc(c.oldLabel || "此前做法") + '</strong>' + esc(c.old) + '</div><div class="compare-cell compare-new"><strong>' + esc(c.newLabel || "2026年《细则》") + '</strong>' + esc(c.new) + '</div></div>' +
        '<div class="conflict-resolution"><strong>怎么看</strong>' + esc(c.resolution) + (c.resolutionTail ? '<strong class="resolution-extra">' + esc(c.resolutionTail) + '</strong>。' : '') + '</div>' +
        (hasCentralCitation ? renderCites(c.refs) : '') +
        (isLocal ? '<div class="conflict-local-note">本条是执行中的额外说明，不是两版《细则》之间的修订；正式要求以上级党委最新文件或答复为准。</div>' : (hasCentralCitation ? '' : '<div class="conflict-no-central">具体以最新正式文件或上级党委答复为准。</div>')) +
      '</article>';
    }).join("");
    return '<section class="page-section revision-changes" aria-labelledby="revision-title">' +
      '<div class="section-head"><div><h2 id="revision-title">细则修订后的主要变化</h2><p>2026年修订《细则》相比上一版的变更，以及需要另外说明的执行补充</p></div></div>' +
      '<p class="revision-legend"><span class="conflict-scope scope-central">修订差异</span> 两版《细则》之间的规则变化，可直接对照2026年修订《细则》和中央组织部答记者问；<span class="conflict-scope scope-local">额外说明</span> 是实际执行中的补充或不同做法，不是《细则》修订条文，正式要求以上级党委最新文件或答复为准。</p>' +
      '<div class="conflict-list">' + cards + '</div>' +
    '</section>';
  }

  function viewOverview() {
    return renderJourneyTimeline() + renderKeyDates() + renderRevisionChanges();
  }

  /* ------------------------------ 工作区 ------------------------------ */

  /* ------------------------------ v0.2 九阶段 · 具体动作 ------------------------------ */

  function journeyHref(stageId, subId, actionId) {
    return '#/j/' + stageId + '/' + subId + '/' + actionId;
  }

  function actionTabs(st, sub, activeId) {
    return '<nav class="action-tabs" aria-label="本小阶段的具体动作">' + sub.actions.map(act =>
      '<a class="action-tab type-' + act.type + (act.id === activeId ? " active" : "") + '" href="' + journeyHref(st.id, sub.id, act.id) + '"' + (act.id === activeId ? ' aria-current="page"' : '') + '>' + esc(act.label) + '</a>'
    ).join("") + '</nav>';
  }

  function substageTabs(st, currentSub, currentAct) {
    if (st.subStages.length < 2) return "";
    return '<section class="substage-picker" aria-labelledby="substage-picker-title">' +
      '<div class="substage-picker-head"><h2 class="substage-picker-title" id="substage-picker-title">本阶段办理步骤</h2><span class="substage-picker-note">' + st.subStages.length + ' 个小阶段，点击切换</span></div>' +
      '<nav class="substage-tabs" aria-label="' + esc(st.name) + '的小阶段">' +
      st.subStages.map((sub, i) => {
        const target = sub.actions.find(a => a.type === currentAct.type) || sub.actions[0];
        const active = sub.id === currentSub.id;
        return '<a class="substage-tab' + (active ? " active" : "") + '" href="' + journeyHref(st.id, sub.id, target.id) + '"' + (active ? ' aria-current="page"' : '') + '>' +
          '<span class="substage-tab-num" aria-hidden="true">' + pad2(i + 1) + '</span><span class="substage-tab-name">' + esc(sub.name) + '</span></a>';
      }).join("") +
      '</nav></section>';
  }

  function splitOutcome(text) {
    return String(text || "").split(/[；。]/).map(x => x.trim()).filter(Boolean);
  }

  function stageHero(st) {
    const ws = st.legacyWorkspaceId ? workspacesById.get(st.legacyWorkspaceId) : null;
    if (!ws) return '<header class="action-head"><div class="eyebrow">大阶段 · ' + st.num + '</div><h1>' + esc(st.name) + '</h1></header>';
    const roles = (ws.actors || []).map(a => '<li><strong>' + esc(a.role) + '：</strong><span>' + esc(a.task) + '</span></li>').join("");
    const outcomes = splitOutcome(ws.outcome).map(x => '<li>' + esc(x) + '</li>').join("");
    const cites = renderCites(ws.refs);
    return '<header class="action-head stage-head">' +
      '<div class="eyebrow">大阶段 · ' + st.num + '</div>' +
      '<h1>' + esc(st.name) + '</h1>' +
      '<p class="stage-intro">' + esc(ws.intro) + '</p>' +
      '<div class="stage-overview">' +
        '<section class="stage-panel roles-panel" aria-labelledby="stage-roles-title">' +
          '<div class="stage-panel-head"><span class="stage-panel-icon" aria-hidden="true">' + icon("users") + '</span><h2 id="stage-roles-title">参与角色</h2></div>' +
          (roles ? '<ul class="stage-role-list">' + roles + '</ul>' : '') +
        '</section>' +
        '<section class="stage-panel outcome-panel" aria-labelledby="stage-outcome-title">' +
          '<div class="stage-panel-head"><span class="stage-panel-icon" aria-hidden="true">' + icon("check") + '</span><h2 id="stage-outcome-title">办结标志</h2></div>' +
          (outcomes ? '<ul class="stage-outcome-list">' + outcomes + '</ul>' : '') +
          (cites ? '<div class="stage-refs">' + cites + '</div>' : '') +
        '</section>' +
      '</div>' +
    '</header>';
  }

  function renderPitfallItem(p) {
    return '<details class="pitfall-item" id="pf-' + p.id + '" data-pitfall="' + p.id + '"' + (state.openPitfalls.has(p.id) ? " open" : "") + '>' +
      '<summary><span class="pf-no">' + p.id + '</span><span class="pf-summary"><span class="pf-title">' + esc(p.title) + '</span><span class="pf-owner">责任主体：' + esc(p.owner) + '</span></span>' + icon("chevron-down", "pf-chev") + '</summary>' +
      '<div class="pf-body"><p class="pf-symptom"><strong>常见表现</strong>' + esc(p.symptom) + '</p><p class="pf-fix"><strong>怎么防 / 怎么补</strong>' + esc(p.fix) + '</p>' + renderCites(p.refs) + '</div>' +
    '</details>';
  }

  function prepCheckbox(id, big) {
    const ready = state.prep.has(id);
    const m = materialsById.get(id);
    return '<label class="prep-check' + (ready ? " is-ready" : "") + (big ? " big" : "") + '"><input type="checkbox" data-prep-check="' + esc(id) + '"' + (ready ? " checked" : "") + ' aria-label="将《' + esc(m ? m.name : id) + '》标为已备"><span class="check-ui" aria-hidden="true">' + icon("check") + '</span><span class="check-text">' + (ready ? "已备" : "标为已备") + '</span></label>';
  }

  function renderPrepList(ids, st, sub) {
    return '<div class="prep-list">' + ids.map(id => {
      const m = materialsById.get(id);
      const ready = state.prep.has(id);
      return '<article class="prep-row' + (ready ? " is-ready" : "") + '" data-prep-row="' + id + '">' +
        prepCheckbox(id, false) +
        '<a class="prep-open" href="#/material/' + id + '/' + st.id + '/' + sub.id + '" aria-label="查看材料说明：' + esc(m.name) + '"><div class="prep-main"><div class="prep-title-line"><span class="prep-order">' + pad2(m.order) + '</span><span class="prep-name">' + esc(m.name) + '</span></div>' +
          '<p class="prep-summary">' + esc(m.summary) + '</p>' +
          '<div class="prep-meta"><span>' + esc(m.kind) + '</span><span>交给：' + esc(m.to) + '</span><span>' + esc(m.timing) + '</span>' + (m.flag === "conditional" ? '<span class="kind-badge">含待确认提示</span>' : '') + '</div>' +
        '</div>' +
        '<span class="prep-link">材料说明 ' + icon("arrow-right") + '</span></a>' +
      '</article>';
    }).join("") + '</div><p class="prep-footnote">' + icon("info") + ' 勾选“已备”只会把材料编号保存在本机浏览器，不上传、不保存姓名等个人信息；左侧“准备材料”标记同步变化。</p>';
  }

  function renderActionContent(st, sub, act) {
    if (act.type === "qual") {
      return (act.intro ? '<p class="action-lead">' + esc(act.intro) + '</p>' : '') +
        '<div class="qual-grid">' + act.items.map((it, i) => '<article class="qual-card"><div class="qual-head"><span class="qual-no">' + pad2(i + 1) + '</span><h3>' + esc(it.label) + '</h3></div><p>' + esc(it.text) + '</p>' + renderCites(it.refs) + '</article>').join("") + '</div>';
    }
    if (act.type === "flow") {
      const parts = act.steps.map((s, i) =>
        '<article class="flow-card"><div class="flow-card-top"><span class="flow-no">' + pad2(i + 1) + '</span>' + actorTag(s.actor) + '</div><h3>' + esc(s.title) + '</h3>' +
          '<details class="flow-detail"><summary><span>说明</span>' + icon("chevron-down") + '</summary><div class="flow-detail-body"><p>' + esc(s.detail) + '</p>' + renderCites(s.refs) + '</div></details>' +
        '</article>'
      ).join('<span class="flow-connector" aria-hidden="true">' + icon("arrow-right") + '</span>');
      return '<div class="flow-head"><span>从左到右，按顺序办</span><span class="flow-hint">点卡片下方“说明”展开细节</span></div><div class="flow-map">' + parts + '</div>' +
        (act.finish ? '<div class="finish-banner"><span class="finish-mark">' + icon("check") + '</span><div><strong>办结标志</strong><p>' + esc(act.finish) + '</p></div></div>' : '');
    }
    if (act.type === "materials") {
      return (act.intro ? '<p class="action-lead">' + esc(act.intro) + '</p>' : '') + renderPrepList(act.materialIds, st, sub);
    }
    if (act.type === "notes") {
      const alerts = (act.alerts || []).map(a => renderAlert(a, false)).join("");
      const list = (act.pitfallIds || []).map(id => D.pitfalls.find(p => p.id === id)).filter(Boolean);
      let out = act.intro ? '<p class="action-lead">' + esc(act.intro) + '</p>' : "";
      if (alerts) out += '<div class="notes-alerts">' + alerts + '</div>';
      if (list.length) out += '<div class="note-group-head"><h2>易错与退回</h2><span>点标题展开：常见表现 / 怎么防、怎么补</span></div><div class="pitfall-list">' + list.map(renderPitfallItem).join("") + '</div>';
      if (!out) out = '<div class="empty-state small"><p>这一项暂无单列的注意事项，请结合“具体流程”和“准备材料”查看。</p></div>';
      return out;
    }
    if (act.type === "check") {
      const items = act.items || [];
      const done = items.filter((_, i) => state.checks.has(checkKey(sub.id, i))).length;
      const rows = items.map((s, i) => {
        const key = checkKey(sub.id, i);
        const checked = state.checks.has(key);
        const inputId = "chk-" + sub.id + "-" + i;
        return '<li class="check-item' + (checked ? " is-checked" : "") + '">' +
          '<input class="check-input" type="checkbox" id="' + inputId + '" data-check-item="' + esc(key) + '"' + (checked ? " checked" : "") + '>' +
          '<label class="check-label" for="' + inputId + '"><span class="check-box" aria-hidden="true">' + icon("check") + '</span><span class="check-no">' + pad2(i + 1) + '</span><span class="check-text">' + esc(s.text) + '</span></label>' +
          (s.refs && s.refs.length ? '<div class="check-cites">' + renderCites(s.refs) + '</div>' : '') +
        '</li>';
      }).join("");
      return '<div class="staff-check-panel" aria-label="党委核查要点"><div class="staff-check-head">' + icon("shield") +
        '<p class="check-intro">' + esc(act.intro) + '</p><span class="check-progress" aria-live="polite">已核对 <b>' + done + '</b> / ' + items.length + '</span></div>' +
        '<ol class="check-list">' + rows + '</ol></div>';
    }
    if (act.type === "encourage") {
      return '<article class="encourage-card formal-member-card"><p class="formal-intro">' + esc(act.intro) + '</p>' +
        '<section class="oath-panel" aria-label="入党誓词"><div class="oath-head"><span class="oath-line" aria-hidden="true"></span><span>' + esc(act.oathLabel) + '</span><span class="oath-line" aria-hidden="true"></span></div>' +
          '<p class="oath-text">' + esc(act.oath) + '</p>' + renderCites(act.refs) + '</section>' +
        '<div class="encourage-grid">' + act.items.map((it, i) => '<div class="encourage-item"><span class="encourage-ico">' + icon(["book-open","shield","check","users"][i % 4]) + '</span><h3>' + esc(it.label) + '</h3><p>' + esc(it.text) + '</p></div>').join("") + '</div>' +
        '<div class="encourage-footer">' + esc(act.footer) + '</div></article>';
    }
    return '';
  }

  function viewJourneyAction(route) {
    const st = journeyStageById.get(route.stageId);
    const sub = journeySubById.get(route.subId);
    const act = journeyActionByKey.get(route.stageId + "|" + route.subId + "|" + route.actionId);
    if (!st || !sub || !act) return viewNotFound();
    if (act.type === "encourage") {
      return '<header class="action-head"><div class="eyebrow">' + st.num + ' · ' + esc(st.name) + '</div><h1>' + esc(sub.name) + '</h1></header>' +
        '<div class="action-content type-encourage">' + renderActionContent(st, sub, act) + '</div>';
    }
    return stageHero(st) +
      substageTabs(st, sub, act) +
      actionTabs(st, sub, act.id) +
      '<div class="action-content type-' + act.type + '">' +
        '<div class="action-section-head"><h2>' + esc(act.title) + '</h2></div>' +
        renderActionContent(st, sub, act) +
      '</div>';
  }

  function materialDetailBody(m) {
    const parts = (m.parts || []).map(p => '<div class="parts-row"><div class="part-name">' + esc(p.name) + '</div><div class="part-meaning">' + esc(p.meaning) + '</div><div class="part-by">' + esc(p.by) + '</div></div>').join("");
    const meet = (m.meet || []).map(x => '<li class="meet-item"><span class="meet-role">' + esc(x.role) + '</span><span class="meet-where">' + esc(x.where) + '</span><span class="meet-purpose">' + esc(x.purpose) + '</span></li>').join("");
    const tips = (m.tips || []).map(t => '<li>' + esc(t) + '</li>').join("");
    const pitfalls = (m.pitfalls || []).map(t => '<li>' + esc(t) + '</li>').join("");
    const staff = m.staff && m.staff.length
      ? '<div class="staff-block"><div class="staff-block-head">' + icon("shield") + '<span>党委核查提示</span><span class="tag">提前对照</span></div><ul>' + m.staff.map(x => '<li>' + esc(x) + '</li>').join("") + '</ul></div>'
      : "";
    return '<div class="material-route-grid">' +
      '<div class="route-cell"><span>谁来写 / 出具</span><strong>' + esc(m.owner) + '</strong></div>' +
      '<div class="route-cell"><span>交给谁 / 哪里保管</span><strong>' + esc(m.to) + '</strong></div>' +
      '<div class="route-cell"><span>什么时候办</span><strong>' + esc(m.timing) + '</strong></div>' +
    '</div>' +
    '<div class="proof-block"><span class="proof-label">它代表什么</span><p>' + esc(m.summary) + '</p></div>' +
    (m.caveat ? '<div class="mat-caveat"><span class="tag">额外说明</span><span>' + esc(m.caveat) + '</span></div>' : "") +
    '<div class="mat-section"><h4>哪一部分代表什么</h4><div class="parts-table">' + parts + '</div></div>' +
    '<div class="mat-section"><h4>办理流程：按顺序找谁、做什么</h4>' + renderSteps(m.steps, false) + '</div>' +
    '<div class="mat-two-col"><div class="mat-section"><h4>找谁办</h4><ul class="meet-list">' + meet + '</ul></div><div class="mat-section"><h4>准备 / 填写要点</h4><ul class="plain-list">' + tips + '</ul></div></div>' +
    '<div class="mat-section"><h4>常见问题</h4><ul class="plain-list pitfall-list">' + pitfalls + '</ul></div>' + staff + '<div class="material-footer"><div>' + renderCites(m.refs) + '</div></div>';
  }

  function viewMaterial(route) {
    const m = materialsById.get(route.materialId);
    if (!m) return viewNotFound();
    const target = route.from || materialRoute.get(m.id);
    const st = journeyStageById.get(target.stageId);
    const sub = journeySubById.get(target.subId);
    const act = journeyActionByKey.get(target.stageId + "|" + target.subId + "|" + target.actionId);
    const ready = state.prep.has(m.id);
    return '<header class="action-head material-head"><div class="action-head-top"><div class="eyebrow">材料说明 · ' + esc(act.label) + '</div><span class="action-kind type-materials">' + esc(m.kind) + '</span></div><h1>' + esc(m.name) + '</h1></header>' +
      '<div class="material-toolbar"><a class="back-link" href="' + journeyHref(st.id, sub.id, act.id) + '">' + icon("arrow-left") + ' 返回准备材料</a><div class="material-ready-box"><span>材料准备状态</span>' + prepCheckbox(m.id, true) + '</div></div>' +
      '<section class="block material-single"><div class="material-body">' + materialDetailBody(m) + '</div></section>';
  }

  /* ------------------------------ 材料速查 ------------------------------ */

  function filterButtons(attr, current, countFn, total) {
    const all = '<button type="button" class="filter-btn' + (current === "all" ? " active" : "") + '" data-' + attr + '="all" aria-pressed="' + String(current === "all") + '">全部<span class="cnt">' + total + '</span></button>';
    return all + journeyStages.map(st => {
      const count = countFn(st.id);
      return '<button type="button" class="filter-btn' + (current === st.id ? " active" : "") + '" data-' + attr + '="' + st.id + '" aria-pressed="' + String(current === st.id) + '">' + st.num + ' ' + esc(st.name) + '<span class="cnt">' + count + '</span></button>';
    }).join("");
  }

  function viewMaterials() {
    const f = state.materialFilter;
    const stages = journeyStages.filter(st => f === "all" || f === st.id);
    const matsOfStage = id => D.materials.filter(m => { const r = materialRoute.get(m.id); return r && r.stageId === id; });
    const list = stages.map(st => {
      const gMats = matsOfStage(st.id).sort((a, b) => a.order - b.order);
      const rows = gMats.map(m => {
        const ready = state.prep.has(m.id);
        const target = materialRoute.get(m.id);
        const sub = journeySubById.get(target.subId);
        return '<a class="library-item" href="#/material/' + m.id + '">' +
          '<span class="lib-no">' + pad2(m.order) + '</span>' +
          '<span><span class="lib-name">' + esc(m.name) + (ready ? '<span class="ready-pill">已备</span>' : '') + '</span><span class="lib-summary">' + esc(m.summary) + '</span></span>' +
          '<span class="lib-meta"><span>' + esc(m.kind) + '</span><span>' + esc(sub.name) + '</span></span>' +
          '<span class="lib-arrow" aria-hidden="true">' + icon("arrow-right") + '</span>' +
        '</a>';
      }).join("");
      return '<section class="library-group" aria-labelledby="lib-' + st.id + '"><div class="group-heading"><span class="group-num">' + st.num + '</span><h2 id="lib-' + st.id + '">' + esc(st.name) + '</h2><span class="count-note">' + gMats.length + ' 项</span><p class="group-summary">' + esc(st.summary) + '</p></div><div class="library-list">' + rows + '</div></section>';
    }).join("");

    return '<header class="page-head"><div class="eyebrow">速查工具 · 按材料</div><h1>材料速查</h1><p class="lead">' + D.materials.length + ' 项材料按九个大阶段集中列出。点击任意一行进入材料说明：它代表什么、找谁办、怎么填。要勾选“已备”，请回到对应小阶段的“准备材料”。姓名、编号等均为空白样式或说明，不含真实个人材料。</p></header>' +
      '<div class="filter-bar" role="group" aria-label="按阶段筛选材料">' + filterButtons("mat-filter", f, sid => matsOfStage(sid).length, D.materials.length) + '</div>' +
      (list || '<div class="empty-state"><p>该筛选下暂无材料。</p></div>');
  }

  /* ------------------------------ 时间节点 ------------------------------ */

  function timeFlagClass(flag) {
    if (/待确认|差异/.test(flag)) return "warn";
    if (/^正式/.test(flag)) return "formal";
    return "train";
  }

  function viewTimeline() {
    const f = state.timelineFilter;
    const rows = D.timeline.filter(x => f === "all" || timelineStageId(x) === f);
    const html = rows.map(x => {
      const st = journeyStageById.get(timelineStageId(x));
      return '<div class="time-row" role="listitem">' +
        '<span class="time-stage" title="' + esc(st ? st.name : "") + '">阶段 ' + (st ? st.num : "—") + '</span>' +
        '<div class="time-label">' + esc(x.label) + '</div>' +
        '<div class="time-value">' + esc(x.value) + '</div>' +
        '<div class="time-note"><span class="time-flag ' + timeFlagClass(x.flag) + '">' + esc(x.flag) + '</span>' + esc(x.note) + renderCites(x.refs) + '</div>' +
      '</div>';
    }).join("");

    return '<header class="page-head"><div class="eyebrow">速查工具 · 按时间</div><h1>时间节点</h1><p class="lead">把申请、培养、公示、培训、审批、预备期和转正的关键时间点排在一起。每行标明依据来自正式文件、补充说明，还是仍需上级党委确认；数字或做法有差异时两边都登记。</p></header>' +
      '<div class="time-legend"><span class="legend-chip"><i class="legend-dot"></i>正式文件＋补充说明</span><span class="legend-chip"><i class="legend-dot train"></i>补充说明</span><span class="legend-chip"><i class="legend-dot warn"></i>待党委确认</span></div>' +
      '<div class="filter-bar" role="group" aria-label="按阶段筛选时间节点">' + filterButtons("timeline-filter", f, sid => D.timeline.filter(x => timelineStageId(x) === sid).length, D.timeline.length) + '</div>' +
      '<div class="timeline-wrap"><div class="timeline-head" aria-hidden="true"><span>环节</span><span>节点 / 要求</span><span>时间要求</span><span>说明与依据</span></div><div class="timeline-list" role="list" aria-label="时间节点清单">' + (html || '<div class="empty-state"><p>该筛选下暂无节点。</p></div>') + '</div></div>' +
      '<div class="timeline-tips">' +
        '<div class="timeline-tip"><div class="num">起算点一</div><h3>预备期从支部党员大会通过之日算起</h3><p>不是从上级党委审批之日算起。预备期为一年；延长只能一次，延长不能少于半年、最长不超过一年。</p>' + renderCites(["S1-31"]) + '</div>' +
        '<div class="timeline-tip"><div class="num">起算点二</div><h3>党龄从预备期满转为正式党员之日算起</h3><p>支部大会通过转正之日、党委审批之日都不是党龄起算日；需要区分“预备期起算”和“党龄起算”。</p>' + renderCites(["S1-33"]) + '</div>' +
        '<div class="timeline-tip"><div class="num">起算点三</div><h3>接收预备党员：预审合格后1个月内开支部大会</h3><p>党委对上报的接收预备党员决议，应在3个月内审批；特殊情况可适当延长，但不得超过6个月。</p>' + renderCites(["S1-19","S1-25"]) + '</div>' +
      '</div>';
  }

  /* ------------------------------ 易错与退回 ------------------------------ */

  function viewPitfalls() {
    const f = state.pitfallFilter;
    const stages = journeyStages.filter(st => f === "all" || f === st.id);
    const blocks = stages.map(st => {
      const items = D.pitfalls.filter(p => pitfallStage.get(p.id) === st.id);
      if (!items.length) return "";
      const rows = items.map(renderPitfallItem).join("");
      return '<section class="pitfall-group" aria-labelledby="pf-g-' + st.id + '"><div class="group-heading"><span class="group-num">' + st.num + '</span><h2 id="pf-g-' + st.id + '">' + esc(st.name) + '</h2><span class="count-note">' + items.length + ' 条</span></div><div class="pitfall-list">' + rows + '</div></section>';
    }).join("");

    return '<header class="page-head"><div class="eyebrow">速查工具 · 按问题</div><h1>易错与退回</h1><p class="lead">汇总党员发展过程中容易用错条件、记错时间或漏备材料的情形。每一条都分“常见表现”和“怎么防、怎么补”；涉及实际执行细节的，以“额外说明”标出，具体以上级党委最新文件或答复为准。这里不传真实案例，也不替代上级党委对个案的判断。</p></header>' +
      '<div class="filter-bar" role="group" aria-label="按阶段筛选易错问题">' + filterButtons("pitfall-filter", f, sid => D.pitfalls.filter(p => pitfallStage.get(p.id) === sid).length, D.pitfalls.length) + '</div>' +
      (blocks || '<div class="empty-state"><p>该筛选下暂无问题。</p></div>');
  }

  /* ------------------------------ 404 ------------------------------ */

  function viewNotFound() {
    return '<div class="empty-state"><h1>没有找到这个页面</h1><p>链接可能拼写有误，或该阶段/材料尚未收录。请从左侧目录或下方按钮重新进入。</p><a class="btn btn-primary" href="#/overview">回到全过程总览</a> <a class="btn btn-secondary" href="#/materials">打开材料速查</a></div>';
  }

  /* ------------------------------ 证据抽屉 ------------------------------ */

  function sourceMetaForDrawer(s) {
    const rows = [];
    const add = (label, value) => { if (value) rows.push('<dt>' + esc(label) + '</dt><dd>' + value + '</dd>'); };
    add("来源", esc(s.publisher || "—"));
    add("版本 / 日期", esc(sourceVersionLine(s)));
    if (s.file) add("本地文件", '<code>' + esc(s.file) + '</code>');
    if (s.url) add("链接", '<a class="drawer-link" href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' + esc(s.url) + '</a>');
    return rows.join("");
  }

  function sourceVersionLine(s) {
    return [s.version, s.date].filter(Boolean).join(" ").replace(/。\s+/g, "。 ").trim();
  }

  function openEvidence(ref, trigger) {
    const ev = evidenceById.get(ref);
    if (!ev) return;
    const s = sourcesById.get(ev.sourceId);
    const qa = s.kind === "背景参考" ? "" : "";
    const inner = '<div class="drawer-top"><div class="drawer-eyebrow">依据摘录 · ' + esc(ev.id) + '</div><button type="button" class="drawer-close" id="citeClose" aria-label="关闭依据抽屉">' + icon("close") + '</button></div>' +
      '<h2 id="citeTitle">' + esc(ev.locator) + '</h2>' +
      '<div class="drawer-source"><span class="source-kind">' + esc(s.kind) + '</span><div class="source-title">' + esc(s.title) + '</div><p>' + esc(s.badge) + (s.date ? ' · ' + esc(s.date) : '') + '</p></div>' +
      '<blockquote class="drawer-quote">' + esc(ev.quote) + '</blockquote>' +
      '<dl class="drawer-meta">' + sourceMetaForDrawer(s) + '</dl>' +
      '<div class="drawer-note">' + esc(s.note || "") + '</div>';
    const drawer = document.getElementById("citeDrawer");
    document.getElementById("citeDrawerInner").innerHTML = inner;
    document.getElementById("citeBackdrop").hidden = false;
    drawer.hidden = false;
    document.body.classList.add("drawer-open");
    state.lastCiteTrigger = trigger || document.activeElement;
    window.setTimeout(() => { const btn = document.getElementById("citeClose"); if (btn) btn.focus(); }, 20);
    qa;
  }

  function closeEvidence(restoreFocus) {
    const drawer = document.getElementById("citeDrawer");
    if (drawer.hidden) return;
    drawer.hidden = true;
    document.getElementById("citeBackdrop").hidden = true;
    document.body.classList.remove("drawer-open");
    if (restoreFocus !== false && state.lastCiteTrigger && document.contains(state.lastCiteTrigger)) {
      try { state.lastCiteTrigger.focus({preventScroll:true}); } catch (_) {}
    }
  }

  /* ------------------------------ 渲染、路由和事件 ------------------------------ */

  function render() {
    const route = getRoute();
    updateChrome(route);
    renderJourneyNav(route);
    let content = "";
    if (route.name === "overview") content = viewOverview();
    else if (route.name === "journey") content = viewJourneyAction(route);
    else if (route.name === "material") content = viewMaterial(route);
    else if (route.name === "materials") content = viewMaterials();
    else if (route.name === "timeline") content = viewTimeline();
    else if (route.name === "pitfalls") content = viewPitfalls();
    else content = viewNotFound();
    app.innerHTML = content;
    app.dataset.view = route.name;
  }

  function closeMobileNav() {
    document.body.classList.remove("nav-open");
    const mt = document.getElementById("menuToggle");
    if (mt) mt.setAttribute("aria-expanded", "false");
    const nb = document.getElementById("navBackdrop");
    if (nb) nb.hidden = true;
  }

  function openMobileNav() {
    document.body.classList.add("nav-open");
    const mt = document.getElementById("menuToggle");
    if (mt) mt.setAttribute("aria-expanded", "true");
    const nb = document.getElementById("navBackdrop");
    if (nb) nb.hidden = false;
    const closeBtn = document.getElementById("navClose");
    if (closeBtn) closeBtn.focus();
  }

  function handleHashChange() {
    const keepScroll = preserveScrollOnNextTab;
    const previousScrollY = window.scrollY;
    preserveScrollOnNextTab = false;
    closeEvidence(false);
    closeMobileNav();
    const route = getRoute();
    prepareRoute(route);
    render();
    if (keepScroll) window.scrollTo({top:previousScrollY, left:0, behavior:"instant"});
    else window.scrollTo({top:0, left:0, behavior:"instant"});
  }

  function updatePrep(id, checked) {
    if (!materialsById.has(id)) return;
    if (checked) state.prep.add(id); else state.prep.delete(id);
    const current = getRoute();
    let target = materialRoute.get(id);
    if (current.name === "material" && current.from && current.materialId === id) target = current.from;
    if (current.name === "journey") {
      const currentSub = journeySubById.get(current.subId);
      const currentAct = currentSub && currentSub.actions.find(a => a.id === current.actionId);
      if (currentAct && currentAct.type === "materials" && currentAct.materialIds.includes(id)) {
        target = {stageId:current.stageId, subId:current.subId, actionId:current.actionId};
      }
    }
    if (target) { state.openStages.add(target.stageId); state.openSubs.add(target.subId); }
    savePrep();
    render();
    const cb = document.querySelector('[data-prep-check="' + id + '"]');
    if (cb) { try { cb.focus({preventScroll:true}); } catch (_) {} }
    toast(state.prep.has(id) ? "已在本机标记“已备”；左侧“准备材料”标记已同步。" : "已取消该材料的“已备”标记；左侧标记已同步。");
  }

  function updateCheck(id, checked) {
    if (!validCheckIds.has(id)) return;
    if (checked) state.checks.add(id); else state.checks.delete(id);
    saveChecks();
    render();
    const box = Array.from(document.querySelectorAll("[data-check-item]")).find(el => el.dataset.checkItem === id);
    if (box) { try { box.focus({preventScroll:true}); } catch (_) {} }
  }

  function resetPrep() {
    if (!state.prep.size && !state.checks.size) return;
    state.prep = new Set();
    state.checks = new Set();
    savePrep();
    saveChecks();
    render();
    toast("已清空本机材料准备勾选和核查要点核对标记，其他内容未改变。");
  }

  let preserveScrollOnNextTab = false;
  document.addEventListener("click", function (e) {
    const tabLink = e.target.closest(".action-tab, .substage-tab");
    if (tabLink && e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey && tabLink.getAttribute("href") !== location.hash) {
      preserveScrollOnNextTab = true;
    } else if (e.target.closest('a[href^="#/"]')) {
      preserveScrollOnNextTab = false;
    }
    if (e.target.closest(".skip-link")) {
      e.preventDefault();
      app.focus({preventScroll:true});
      app.scrollIntoView({block:"start"});
      return;
    }
    const cite = e.target.closest("[data-cite]");
    if (cite) { e.preventDefault(); openEvidence(cite.dataset.cite, cite); return; }

    if (e.target.closest("#menuToggle")) {
      if (document.body.classList.contains("nav-open")) closeMobileNav(); else openMobileNav();
      return;
    }
    if (e.target.closest("#navClose") || e.target.closest("#navBackdrop")) { closeMobileNav(); return; }
    if (e.target.closest("#citeClose") || e.target.closest("#citeBackdrop")) { closeEvidence(true); return; }

    if (e.target.closest("[data-reset-prep]")) { resetPrep(); return; }

    const matF = e.target.closest("[data-mat-filter]");
    if (matF) {
      state.materialFilter = matF.dataset.matFilter;
      render();
      const f = document.querySelector('[data-mat-filter="' + state.materialFilter + '"]');
      if (f) f.focus({preventScroll:true});
      return;
    }
    const timeF = e.target.closest("[data-timeline-filter]");
    if (timeF) {
      state.timelineFilter = timeF.dataset.timelineFilter;
      render();
      const f = document.querySelector('[data-timeline-filter="' + state.timelineFilter + '"]');
      if (f) f.focus({preventScroll:true});
      return;
    }
    const pfF = e.target.closest("[data-pitfall-filter]");
    if (pfF) {
      state.pitfallFilter = pfF.dataset.pitfallFilter;
      render();
      const f = document.querySelector('[data-pitfall-filter="' + state.pitfallFilter + '"]');
      if (f) f.focus({preventScroll:true});
      return;
    }
    const jump = e.target.closest("[data-scroll]");
    if (jump) {
      const el = document.getElementById(jump.dataset.scroll);
      if (el) el.scrollIntoView({behavior:"smooth", block:"start"});
      return;
    }
    const a = e.target.closest("a");
    if (a && a.getAttribute("href") && a.getAttribute("href").startsWith("#/")) closeMobileNav();
  });

  document.addEventListener("change", function (e) {
    const cb = e.target.closest("[data-prep-check]");
    if (cb) updatePrep(cb.dataset.prepCheck, cb.checked);
    const chk = e.target.closest("[data-check-item]");
    if (chk) updateCheck(chk.dataset.checkItem, chk.checked);
  });

  document.addEventListener("toggle", function (e) {
    const t = e.target;
    if (!t || t.tagName !== "DETAILS") return;
    if (t.classList.contains("flow-detail")) {
      const scope = t.closest(".action-content");
      if (scope) $$(".flow-detail", scope).forEach(d => { if (d !== t && d.open !== t.open) d.open = t.open; });
      return;
    }
    if (t.classList.contains("nav-stage") && t.dataset.stage) {
      if (t.open) state.openStages.add(t.dataset.stage); else state.openStages.delete(t.dataset.stage);
    } else if (t.classList.contains("nav-sub") && t.dataset.sub) {
      if (t.open) state.openSubs.add(t.dataset.sub); else state.openSubs.delete(t.dataset.sub);
    } else if (t.dataset.pitfall) {
      if (t.open) state.openPitfalls.add(t.dataset.pitfall); else state.openPitfalls.delete(t.dataset.pitfall);
    }
  }, true);

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") {
      if (!document.getElementById("citeDrawer").hidden) { closeEvidence(true); return; }
      if (document.body.classList.contains("nav-open")) closeMobileNav();
    }
  });

  window.addEventListener("hashchange", handleHashChange);

  let closedBeforePrint = [];
  let printingNow = false;
  window.addEventListener("beforeprint", function () {
    if (printingNow) return;
    printingNow = true;
    closedBeforePrint = $$("details:not([open])");
    closedBeforePrint.forEach(d => { d.open = true; });
  });
  window.addEventListener("afterprint", function () {
    if (!printingNow) return;
    closedBeforePrint.forEach(d => { if (d.isConnected) d.open = false; });
    closedBeforePrint = [];
    printingNow = false;
  });

  // 方便自动化验收的只读调试句柄；不暴露网络能力，也不含个人信息。
  window.PMG_APP = {state, render, getRoute, openEvidence, closeEvidence};

  // 初次进入
  const initialRoute = getRoute();
  prepareRoute(initialRoute);
  render();
})();
