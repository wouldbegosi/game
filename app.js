/* 내일은 사무관 — 게임 엔진
 * 대본·그림·숫자 설정은 모두 content/ 와 assets/ 폴더의 파일에서 읽어 옵니다.
 * 이 파일은 고치지 않아도 됩니다.
 */
(() => {
  "use strict";

  const STORE_KEY = "naeil-samugwan-save-v1";
  const APP_ID = "naeil-samugwan";
  const $app = document.getElementById("app");
  const $modal = document.getElementById("modal");
  const $bg = document.getElementById("bg");
  const $restore = document.getElementById("restoreInput");

  const DEFAULTS = {
    게임제목: "내일은 사무관", 제목윗줄: "내일은", 제목아랫줄: "사무관", 부제: "- 헌법 영역 -", 선배이름: "선배 사무관",
    시작평판: "100", 오답감점: "1", 통과기준평판: "80", 피드백표시초: "1.2",
    실패시오답노트초기화: "아니오", 질문안내문: "", 버튼O: "O", 버튼X: "X",
    사진흑백처리: "아니오", 조문출제순서: "순서대로", 빈칸너비: "자동",
    조문_확인버튼: "정답 확인하기", 조문_다음버튼: "다음 문제 주세요!", 조문_재도전버튼: "네….",
    배경이미지: "", 엠블럼: "emblem.png",
    선배_기본: "senior.jpg", 선배_정답: "senior_smile.jpg", 선배_오답: "senior_stern.jpg",
    기출_메뉴사진: "senior.jpg",
    조문_메뉴사진: "senior.jpg", 조문_문제사진: "senior.jpg", 조문_정답사진: "senior_smile.jpg", 조문_오답사진: "senior_stern.jpg",
    아이콘_평판: "icon_rep.svg", 아이콘_진행: "icon_progress.svg", 아이콘_정답: "icon_correct.svg",
    아이콘_오답: "icon_wrong.svg", 아이콘_스테이지: "icon_stage.svg"
  };
  const SITUATIONS = ["스테이지시작", "정답", "오답", "스테이지통과", "수습실패", "정식임명", "조문안내", "조문정답", "조문오답", "조문완료"];
  const FALLBACK = {
    정답: "맞았어.", 오답: "틀렸어.", 스테이지시작: "시작하지.", 스테이지통과: "통과일세.", 수습실패: "수습을 처음부터 다시 하게.",
    정식임명: "축하하네, 정식 사무관일세.", 조문안내: "{선배이름}님이 조문 암기를 도와주신다고 한다.\n어떤 부분을 공부할까?",
    조문정답: "정답이야!\n공부 열심히 했는데?", 조문오답: "에구, 틀렸어.\n다시 풀어보겠니?", 조문완료: "{묶음} 조문을 끝까지 다 풀었구나. 수고했어!"
  };

  const C = { set: { ...DEFAULTS }, stages: [], q: {}, lines: [], arts: [], groups: [] };
  const problems = [];
  let fatal = false;
  let S = null;
  let storageOK = true;
  let lastLine = "";
  let busy = false;
  let CBASE = "content/";  // 대본 폴더 (폴더 없이 올렸으면 "")
  let ABASE = "assets/";   // 그림 폴더 (폴더 없이 올렸으면 "")

  /* ---------- 저장 ---------- */
  function freshArt() { return { pos: {}, order: {}, wrong: {}, done: {} }; }
  function freshSave() {
    return { v: 2, stageIdx: 0, cleared: [], attempt: 1, failures: [], current: null, notes: {}, ended: false, art: freshArt() };
  }
  function load() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      S = raw ? Object.assign(freshSave(), JSON.parse(raw)) : freshSave();
      S.art = Object.assign(freshArt(), S.art || {});
    } catch (e) { storageOK = false; S = freshSave(); }
  }
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(S)); storageOK = true; }
    catch (e) { storageOK = false; }
  }

  /* ---------- CSV ---------- */
  function parseCSV(text) {
    text = text.replace(/^﻿/, "");
    const rows = []; let row = []; let f = ""; let q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; }
        else f += c;
      } else if (c === '"') q = true;
      else if (c === ",") { row.push(f); f = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        row.push(f); rows.push(row); row = []; f = "";
      } else f += c;
    }
    if (f !== "" || row.length) { row.push(f); rows.push(row); }
    return rows.filter(r => r.some(v => v.trim() !== ""));
  }
  function decode(buf) {
    try { return new TextDecoder("utf-8", { fatal: true }).decode(buf); }
    catch (e) {
      try { return new TextDecoder("euc-kr").decode(buf); } catch (e2) { return new TextDecoder().decode(buf); }
    }
  }
  async function fetchCSV(name, optional) {
    let res = await fetch(CBASE + name, { cache: "no-cache" }).catch(() => null);
    if ((!res || !res.ok) && CBASE) {
      const flat = await fetch(name, { cache: "no-cache" }).catch(() => null);
      if (flat && flat.ok) { CBASE = ""; res = flat; }
    }
    if (!res) res = { ok: false };
    if (!res.ok) {
      if (optional) return { head: [], rows: [], missing: true };
      throw new Error(`${name} 파일을 찾을 수 없어요. index.html과 같은 위치나 그 옆 content 폴더 안에 ${name}이 있는지 확인해 주세요.`);
    }
    const rows = parseCSV(decode(await res.arrayBuffer()));
    if (!rows.length) return { head: [], rows: [] };
    const head = rows[0].map(h => h.trim().replace(/\s+/g, ""));
    return {
      head,
      rows: rows.slice(1).map((r, i) => {
        const o = { _line: i + 2 };
        head.forEach((h, j) => { o[h] = (r[j] || "").trim(); });
        return o;
      })
    };
  }
  function need(file, t, cols) {
    const miss = cols.filter(c => !t.head.includes(c));
    if (miss.length) { problems.push(`${file}: 첫 줄에 '${miss.join("', '")}' 열이 없어요.`); return false; }
    return true;
  }
  function normAnswer(v) {
    const s = v.replace(/\s+/g, "").toUpperCase();
    if (["O", "○", "◯", "옳음", "옳다", "맞음", "맞다", "T", "TRUE"].includes(s)) return "O";
    if (["X", "×", "✕", "✗", "틀림", "틀리다", "옳지않음", "옳지않다", "F", "FALSE"].includes(s)) return "X";
    return null;
  }

  /* 조문 한 줄을 글 조각과 빈칸으로 나눔: "[입법권]은 [국회]에 속한다." */
  function parseArticle(text) {
    const parts = [];
    const re = /\[([^\]]*)\]/g;
    let last = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > last) parts.push({ t: text.slice(last, m.index) });
      const alts = m[1].split("|").map(s => s.trim()).filter(Boolean);
      if (!alts.length) return null;
      parts.push({ b: alts });
      last = re.lastIndex;
    }
    if (last < text.length) parts.push({ t: text.slice(last) });
    if (/[\[\]]/.test(parts.filter(p => p.t).map(p => p.t).join(""))) return null;
    return parts;
  }
  // 채점용 정리: 띄어쓰기·가운뎃점·쉼표·마침표 무시, '해야'와 '하여야'처럼 줄임말은 같은 답으로 봄
  const normFill = (s) => s.normalize("NFKC").replace(/[\s·ㆍ・,.]/g, "")
    .replace(/해야/g, "하여야").replace(/돼야/g, "되어야");
  // 장 이름 비교용: "3", "03", "제3장" → "3" / "전문" → "전문"
  const chKey = (v) => { const t = String(v || "").trim().replace(/^제\s*/, "").replace(/\s*장$/, ""); return /^\d+$/.test(t) ? String(parseInt(t, 10)) : t; };

  async function loadContent() {
    let st, ss, qs, dl, ar, ag;
    try {
      st = await fetchCSV("settings.csv");
      [ss, qs, dl] = await Promise.all(["stages.csv", "questions.csv", "dialogue.csv"].map(n => fetchCSV(n)));
      [ar, ag] = await Promise.all([fetchCSV("articles.csv", true), fetchCSV("article_groups.csv", true)]);
    } catch (e) { problems.push(e.message); fatal = true; return; }

    if (need("settings.csv", st, ["항목", "값"])) {
      st.rows.forEach(r => { if (r.항목) C.set[r.항목.replace(/\s+/g, "")] = r.값; });
    }
    if (need("stages.csv", ss, ["스테이지", "제목"])) {
      const seen = new Set();
      ss.rows.forEach(r => {
        const n = parseInt(r.스테이지, 10);
        if (!n) { problems.push(`stages.csv ${r._line}번째 줄: 스테이지 번호가 숫자가 아니에요.`); return; }
        if (seen.has(n)) { problems.push(`stages.csv ${r._line}번째 줄: 스테이지 ${n}이 두 번 있어요.`); return; }
        seen.add(n);
        C.stages.push({ no: n, title: r.제목 || `스테이지 ${n}`, place: r.장소 || "" });
      });
      C.stages.sort((a, b) => a.no - b.no);
    }
    if (need("questions.csv", qs, ["스테이지", "번호", "지문", "정답"])) {
      const known = new Set(C.stages.map(s => s.no));
      const ids = new Set();
      qs.rows.forEach(r => {
        const where = `questions.csv ${r._line}번째 줄`;
        const n = parseInt(r.스테이지, 10);
        const a = normAnswer(r.정답 || "");
        if (!n) return problems.push(`${where}: 스테이지 번호가 비었거나 숫자가 아니에요.`);
        if (!known.has(n)) return problems.push(`${where}: 스테이지 ${n}이 stages.csv에 없어요.`);
        if (!r.번호) return problems.push(`${where}: 번호가 비었어요.`);
        if (!r.지문) return problems.push(`${where}: 지문이 비었어요.`);
        if (!a) return problems.push(`${where}: 정답 '${r.정답}'을 O/X로 읽을 수 없어요.`);
        const id = n + "-" + r.번호;
        if (ids.has(id)) return problems.push(`${where}: 스테이지 ${n}의 번호 ${r.번호}가 중복이에요.`);
        ids.add(id);
        (C.q[n] = C.q[n] || []).push({ id: r.번호, text: r.지문, ans: a, src: r.출처 || "" });
      });
    }
    C.stages.forEach(s => { if (!C.q[s.no] || !C.q[s.no].length) problems.push(`스테이지 ${s.no}에 문항이 하나도 없어요.`); });
    C.stages = C.stages.filter(s => C.q[s.no] && C.q[s.no].length);

    if (need("dialogue.csv", dl, ["상황", "대사"])) {
      dl.rows.forEach(r => {
        if (!SITUATIONS.includes(r.상황)) { problems.push(`dialogue.csv ${r._line}번째 줄: 상황 '${r.상황}'은 쓸 수 없어요. (${SITUATIONS.join(", ")})`); return; }
        if (!r.대사) return;
        C.lines.push({ sit: r.상황, stage: parseInt(r.스테이지, 10) || 0, face: r.표정 || "", text: r.대사 });
      });
    }

    // 조문 빈칸
    if (!ar.missing && need("articles.csv", ar, ["장", "조", "조문"])) {
      const ids = new Set();
      ar.rows.forEach(r => {
        const where = `articles.csv ${r._line}번째 줄`;
        const ch = chKey(r.장);
        if (!ch) return problems.push(`${where}: 장이 비었어요.`);
        if (!r.조) return problems.push(`${where}: 조 번호가 비었어요.`);
        const parts = parseArticle(r.조문 || "");
        if (!parts) return problems.push(`${where}: 빈칸 [ ] 괄호가 짝이 안 맞거나 비어 있어요.`);
        if (!parts.some(p => p.b)) return problems.push(`${where}: 빈칸 [ ]이 하나도 없어요.`);
        const id = r.조 + (r.항 ? "-" + r.항 : "");
        if (ids.has(id)) return problems.push(`${where}: ${id}가 두 번 있어요.`);
        ids.add(id);
        C.arts.push({ id, ch, jo: r.조, hang: r.항 || "", title: r.제목 || "", parts });
      });
    }
    if (!ag.missing && need("article_groups.csv", ag, ["버튼", "장"])) {
      ag.rows.forEach(r => {
        const chs = (r.장 || "").split(/[,]+/).map(chKey).filter(Boolean);
        if (!r.버튼 || !chs.length) return problems.push(`article_groups.csv ${r._line}번째 줄: 버튼 이름이나 장 번호가 비었어요.`);
        const items = C.arts.filter(a => chs.includes(a.ch));
        if (!items.length) return problems.push(`article_groups.csv ${r._line}번째 줄: 해당 장의 조문이 articles.csv에 없어요.`);
        C.groups.push({ key: chs.join(","), label: r.버튼, items });
      });
    }
    if (!C.stages.length && !C.groups.length) { problems.push("플레이할 수 있는 내용이 없어요."); fatal = true; }
  }

  /* ---------- 도우미 ---------- */
  const num = (k) => { const v = parseFloat(C.set[k]); return isNaN(v) ? parseFloat(DEFAULTS[k]) : v; };
  const yes = (k) => /^(예|네|y|yes|true|o)$/i.test((C.set[k] || "").trim());
  const asset = (k) => ABASE + encodeURI(C.set[k] || DEFAULTS[k] || "");
  const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])).replace(/\n/g, "<br>");
  const stageAt = (i) => C.stages[Math.min(i, C.stages.length - 1)];
  function vars(extra) { return Object.assign({ 선배이름: C.set.선배이름, 통과기준: num("통과기준평판"), 시작평판: num("시작평판") }, extra || {}); }
  function fill(text, v) { return text.replace(/\{([^}]+)\}/g, (m, k) => (v[k] !== undefined ? v[k] : m)); }
  function stageVars(stage, extra) {
    return vars(Object.assign({ 스테이지: stage.no, 스테이지제목: stage.title, 장소: stage.place, 문항수: C.q[stage.no].length }, extra || {}));
  }
  function line(sit, stageNo, v) {
    const all = C.lines.filter(l => l.sit === sit);
    const own = all.filter(l => l.stage === stageNo);
    let pool = own.length ? own : all.filter(l => !l.stage);
    if (pool.length > 1) pool = pool.filter(l => l.text !== lastLine);
    const pick = pool.length ? pool[Math.floor(Math.random() * pool.length)] : { text: FALLBACK[sit] || "", face: "" };
    lastLine = pick.text;
    return { text: fill(pick.text.replace(/\\n/g, "\n"), v), face: pick.face ? ABASE + encodeURI(pick.face) : "" };
  }
  function shuffle(a) {
    a = a.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  const isStandalone = () => window.navigator.standalone === true || (window.matchMedia && matchMedia("(display-mode: standalone)").matches);
  const today = () => { const d = new Date(); return `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}`; };
  const artLabel = (a) => a.title || (/^\d+$/.test(a.jo) ? `제${a.jo}조${a.hang ? ` 제${a.hang}항` : ""}` : `${a.jo}${a.hang ? ` (${a.hang})` : ""}`);

  const photo = (src, id) => `<div class="photo"${id ? ` id="${id}"` : ""}><img${id ? ` id="${id}Img"` : ""} src="${src}" alt=""></div>`;
  const back = (actName, right) => `<div class="topbar"><button class="link-btn" data-act="${actName}">‹ 뒤로</button>${right || ""}</div>`;

  function show(html, opts) {
    opts = opts || {};
    $app.innerHTML = `<div class="screen${yes("사진흑백처리") ? " mono" : ""}">${html}</div>`;
    const sc = $app.querySelector(".screen");
    if (opts.animate !== false) sc.classList.add("enter");
    $app.scrollTop = 0;
    $app.querySelectorAll("[data-act]").forEach(el => el.addEventListener("click", ev => { ev.stopPropagation(); act(el.dataset.act, el.dataset); }));
    return sc;
  }
  function modal(title, body, buttons) {
    $modal.innerHTML = `<div class="sheet"><h2>${esc(title)}</h2><div class="text">${body}</div>
      <div class="menu">${buttons.map((b, i) => `<button class="btn-menu" data-i="${i}">${esc(b.label)}</button>`).join("")}</div></div>`;
    $modal.classList.remove("hidden");
    $modal.querySelectorAll("button[data-i]").forEach(el => el.addEventListener("click", () => {
      const b = buttons[+el.dataset.i]; closeModal(); if (b.run) b.run();
    }));
  }
  function closeModal() { $modal.classList.add("hidden"); $modal.innerHTML = ""; }

  function statsHTML(cur, stage) {
    const total = cur ? cur.order.length : C.q[stage.no].length;
    const rep = cur ? cur.rep : num("시작평판");
    const danger = rep < num("통과기준평판");
    const shown = cur ? Math.min(cur.idx + 1, total) : 0;
    const icon = (k) => `<img src="${asset(k)}" alt="">`;
    return `<div class="stats">
      <div class="stat${danger ? " danger" : ""}" aria-label="평판">${icon("아이콘_평판")}<span id="sRep">${rep}</span></div>
      <div class="stat" aria-label="진행">${icon("아이콘_진행")}<span id="sProg">${shown}/${total}</span></div>
      <div class="stat" aria-label="정답">${icon("아이콘_정답")}<span id="sOk">${cur ? cur.correct : 0}</span></div>
      <div class="stat" aria-label="오답">${icon("아이콘_오답")}<span id="sNg">${cur ? cur.wrong : 0}</span></div>
      <div class="stat" aria-label="스테이지">${icon("아이콘_스테이지")}<span>${C.stages.indexOf(stage) + 1}/${C.stages.length}</span></div>
    </div>`;
  }

  /* ---------- 메인 화면 ---------- */
  function renderTitle() {
    show(`
      <div class="hero">
        <p class="word">${esc(C.set.제목윗줄)}</p>
        ${C.set.엠블럼 ? `<img class="emblem" src="${asset("엠블럼")}" alt="">` : ""}
        <p class="word">${esc(C.set.제목아랫줄)}</p>
        ${C.set.부제 ? `<div class="area">${esc(C.set.부제)}</div>` : ""}
      </div>
      ${!storageOK ? `<div class="notice">이 화면에서는 기록이 저장되지 않아요. 홈 화면에 설치한 앱으로 플레이해 주세요.</div>` : ""}
      ${problems.length ? `<div class="notice">대본 점검에서 ${problems.length}건을 찾았어요. 해당 줄은 빼고 실행돼요. <u data-act="problems">자세히 보기</u></div>` : ""}
      <div class="menu">
        ${C.stages.length ? `<button class="btn-menu" data-act="oxHub">기출 선지 O/X</button>` : ""}
        ${C.groups.length ? `<button class="btn-menu" data-act="artHub">조문 빈칸 채우기</button>` : ""}
        <button class="btn-menu" data-act="notes">오답노트</button>
        <button class="btn-menu" data-act="data">데이터 관리</button>
      </div>
      ${!isStandalone() ? `<button class="foot-link" data-act="install">휴대폰에 설치하는 방법</button>` : ""}`);
  }

  /* ---------- 기출 선지 O/X ---------- */
  function renderOxHub() {
    const stage = stageAt(S.stageIdx);
    const status = S.ended ? "정식 사무관 임명 완료" : `수습 ${S.attempt}회차 · ${stage.title} (${S.stageIdx + 1}/${C.stages.length})`;
    const primary = S.ended ? `<button class="btn-menu" data-act="newRun">새 수습 시작</button>` :
      (S.current ? `<button class="btn-menu" data-act="resume">이어서 하기</button>` :
        `<button class="btn-menu" data-act="intro">${S.stageIdx === 0 && !S.cleared.length ? "수습 시작" : "다음 업무 시작"}</button>`);
    show(`${back("title")}
      <h1 class="heading">- 기출 선지 O/X -</h1>
      ${photo(asset("기출_메뉴사진"))}
      <div class="narration">${esc(status)}\n스테이지마다 평판 ${num("시작평판")}에서 시작해 ${num("통과기준평판")} 이상이면 통과예요.</div>
      <div class="menu">${primary}</div>`);
  }
  function renderIntro() {
    const stage = stageAt(S.stageIdx);
    const l = line("스테이지시작", stage.no, stageVars(stage));
    show(`${back("oxHub")}
      <div class="sub-title">${esc(stage.title)}${stage.place ? ` · ${esc(stage.place)}` : ""}</div>
      ${photo(l.face || asset("선배_기본"))}
      <div class="bubble">${esc(l.text)}
        <div class="small" style="margin-top:10px">문항 ${C.q[stage.no].length}개 · 평판 ${num("시작평판")}에서 시작 · ${num("통과기준평판")} 이상이면 통과</div></div>
      <button class="btn-act" data-act="start">업무 시작</button>`);
  }
  function startStage() {
    const stage = stageAt(S.stageIdx);
    S.current = { stage: stage.no, order: shuffle(C.q[stage.no].map(q => q.id)), idx: 0, rep: num("시작평판"), correct: 0, wrong: 0, answers: {} };
    save();
    renderQuestion();
  }
  function curQuestion() {
    const cur = S.current;
    const list = C.q[cur.stage] || [];
    while (cur.idx < cur.order.length && !list.find(q => q.id === cur.order[cur.idx])) cur.idx++;
    return list.find(q => q.id === cur.order[cur.idx]);
  }
  function renderQuestion(animate) {
    const cur = S.current;
    const stage = C.stages.find(s => s.no === cur.stage);
    if (!stage) { S.current = null; save(); return renderTitle(); }
    const q = curQuestion();
    if (!q) return finishStage();
    busy = false;
    show(`<div class="topbar"><span class="sub-title" style="text-align:left">${esc(stage.title)}${stage.place ? ` · ${esc(stage.place)}` : ""}</span><button class="link-btn" data-act="pause" aria-label="메뉴">≡</button></div>
      ${photo(asset("선배_기본"), "face")}
      <div class="bubble" id="qbox"><div class="small">문항 ${cur.idx + 1} / ${cur.order.length}</div>
        <div style="margin-top:6px">${esc(q.text)}</div>
        ${C.set.질문안내문 ? `<div class="small" style="margin-top:10px">${esc(C.set.질문안내문)}</div>` : ""}</div>
      ${statsHTML(cur, stage)}
      <div class="choices">
        <button class="btn-act" data-act="answer" data-v="O">${esc(C.set.버튼O)}</button>
        <button class="btn-act" data-act="answer" data-v="X">${esc(C.set.버튼X)}</button>
      </div>`, { animate });
  }
  function answer(v) {
    if (busy) return;
    busy = true;
    const cur = S.current;
    const q = curQuestion();
    if (!q) return finishStage();
    const ok = v === q.ans;
    cur.answers[q.id] = v;
    const stage = C.stages.find(s => s.no === cur.stage);
    if (ok) cur.correct++;
    else {
      cur.wrong++;
      cur.rep = Math.max(0, cur.rep - num("오답감점"));
      const book = (S.notes[cur.stage] = S.notes[cur.stage] || {});
      const n = book[q.id] || { n: 0 };
      book[q.id] = { n: n.n + 1, last: v, at: today(), text: q.text, ans: q.ans, src: q.src };
    }
    cur.idx++;
    save();

    const l = line(ok ? "정답" : "오답", cur.stage, stageVars(stage, { 평판: cur.rep, 정답수: cur.correct, 오답수: cur.wrong }));
    document.getElementById("faceImg").src = l.face || asset(ok ? "선배_정답" : "선배_오답");
    document.querySelectorAll(".choices .btn-act").forEach(b => { b.disabled = true; });
    document.getElementById("qbox").innerHTML = `<span class="mark ${ok ? "good" : "bad"}">${ok ? "○" : "✕"}</span>${esc(l.text)}`;
    if (!ok) document.getElementById("face").insertAdjacentHTML("beforeend", `<div class="delta">-${num("오답감점")}</div>`);
    document.getElementById("sRep").textContent = cur.rep;
    document.getElementById("sOk").textContent = cur.correct;
    document.getElementById("sNg").textContent = cur.wrong;
    if (cur.rep < num("통과기준평판")) document.getElementById("sRep").parentElement.classList.add("danger");

    const sc = $app.querySelector(".screen");
    let done = false;
    const next = () => {
      if (done) return; done = true;
      sc.removeEventListener("click", next);
      sc.classList.remove("enter"); sc.classList.add("leave");
      setTimeout(() => (cur.idx >= cur.order.length ? finishStage() : renderQuestion(true)), 170);
    };
    const secs = num("피드백표시초");
    if (secs > 0) setTimeout(next, secs * 1000);
    else sc.insertAdjacentHTML("beforeend", `<div class="tap-hint">화면을 눌러 다음으로</div>`);
    setTimeout(() => sc.addEventListener("click", next), 250);
  }

  let lastResult = null;
  function finishStage() {
    const cur = S.current;
    const stage = C.stages.find(s => s.no === cur.stage) || stageAt(S.stageIdx);
    const pass = cur.rep >= num("통과기준평판");
    const total = cur.order.length;
    lastResult = { stage, rep: cur.rep, correct: cur.correct, wrong: cur.wrong, total, pass };
    S.current = null;
    if (pass) {
      S.cleared.push({ stage: stage.no, title: stage.title, rep: cur.rep, correct: cur.correct, total, at: today() });
      if (S.stageIdx >= C.stages.length - 1) S.ended = true;
      else S.stageIdx++;
    } else {
      S.failures.push({ attempt: S.attempt, stage: stage.no, title: stage.title, rep: cur.rep, at: today() });
      S.stageIdx = 0; S.cleared = []; S.attempt++;
      if (yes("실패시오답노트초기화")) S.notes = {};
    }
    save();
    renderResult();
  }
  function renderResult() {
    const r = lastResult;
    if (!r) return renderTitle();
    const v = stageVars(r.stage, { 평판: r.rep, 정답수: r.correct, 오답수: r.wrong });
    const l = line(r.pass ? "스테이지통과" : "수습실패", r.stage.no, v);
    const rate = Math.round((r.correct / Math.max(1, r.total)) * 100);
    let btn;
    if (!r.pass) btn = `<button class="btn-act" data-act="title">메인 화면으로</button>`;
    else if (S.ended) btn = `<button class="btn-act" data-act="ending">계속</button>`;
    else btn = `<button class="btn-act" data-act="title">메인 화면으로</button><button class="btn-act" data-act="intro">다음 업무</button>`;
    show(`<div class="sub-title">${esc(r.stage.title)} · ${r.pass ? "평가 통과" : "수습 실패"}</div>
      ${photo(l.face || asset(r.pass ? "선배_정답" : "선배_오답"))}
      <div class="bubble">${esc(l.text)}
        <table class="result-table">
          <tr><td>최종 평판</td><td style="color:var(${r.pass ? "--good" : "--bad"})">${r.rep} / ${num("시작평판")}</td></tr>
          <tr><td>맞힌 문항</td><td>${r.correct} / ${r.total} (${rate}%)</td></tr>
          <tr><td>틀린 문항</td><td>${r.wrong}개</td></tr>
        </table>
        ${r.pass ? "" : `<div class="small" style="margin-top:10px">진행 기록이 처음으로 돌아갔어요. ${S.attempt}회차 수습을 시작합니다.${yes("실패시오답노트초기화") ? "" : " 오답노트는 남아 있어요."}</div>`}
      </div>
      <div class="row">${btn}</div>`);
  }
  function renderEnding() {
    const l = line("정식임명", 0, vars({ 평판: S.cleared.length ? S.cleared[S.cleared.length - 1].rep : "" }));
    show(`<h1 class="heading">- 정식 사무관 임명 -</h1>
      ${photo(l.face || asset("선배_정답"))}
      <div class="bubble">${esc(l.text)}
        <table class="result-table">${S.cleared.map(c => `<tr><td>${esc(c.title)}</td><td>평판 ${c.rep} · ${c.correct}/${c.total}</td></tr>`).join("")}</table></div>
      <button class="btn-act" data-act="title">메인 화면으로</button>`);
  }

  /* ---------- 조문 빈칸 채우기 ---------- */
  // art: { gi, mode: "seq"(장 처음부터) | "jo"(조문별), jo, list, idx, item, values, wrong:Set, tried, revealed }
  let art = null;
  function groupOrder(g) {
    if (/무작위/.test(C.set.조문출제순서 || "")) {
      const saved = S.art.order[g.key];
      const ids = g.items.map(a => a.id);
      if (!saved || saved.length !== ids.length || saved.some(id => !ids.includes(id))) {
        S.art.order[g.key] = shuffle(ids); save();
      }
      return S.art.order[g.key].map(id => g.items.find(a => a.id === id));
    }
    return g.items;
  }
  // 묶음 안의 조문 목록 (항을 하나로 묶음, 대본 순서대로)
  function joList(g) {
    const out = [];
    g.items.forEach(a => { if (!out.includes(a.jo)) out.push(a.jo); });
    return out;
  }
  const joLabel = (jo) => (/^\d+$/.test(jo) ? `제${jo}조` : jo);
  const joKey = (g, jo) => g.key + "|" + jo;
  const topbar = (act, data, right) => `<div class="topbar"><button class="link-btn" data-act="${act}"${data || ""}>‹ 뒤로</button>${right || ""}</div>`;

  function renderArtHub() {
    const l = line("조문안내", 0, vars());
    show(`${back("title")}
      <h1 class="heading">- 조문 빈칸 채우기 -</h1>
      ${photo(l.face || asset("조문_메뉴사진"))}
      <div class="narration">${esc(l.text)}</div>
      <div class="menu">${C.groups.map((g, i) => {
        const pos = Math.min(S.art.pos[g.key] || 0, g.items.length);
        return `<button class="btn-menu" data-act="artMode" data-g="${i}">${esc(g.label)}${pos ? `<small>${pos} / ${g.items.length}</small>` : ""}</button>`;
      }).join("")}</div>`);
  }
  // 장을 고른 뒤: 처음부터 풀기 / 조문 골라 풀기
  function renderArtMode(gi) {
    const g = C.groups[gi];
    const pos = Math.min(S.art.pos[g.key] || 0, g.items.length);
    const jos = joList(g);
    const seqLabel = pos >= g.items.length ? "처음부터 다시 풀기" : (pos ? "이어서 풀기" : "처음부터 풀기");
    show(`${back("artHub")}
      <h1 class="heading">- ${esc(g.label)} -</h1>
      ${photo(asset("조문_메뉴사진"))}
      <div class="narration">어떻게 공부할까?</div>
      <div class="menu">
        <button class="btn-menu" data-act="${pos >= g.items.length ? "artRestart" : "artGroup"}" data-g="${gi}">${seqLabel}<small>${pos} / ${g.items.length}문제</small></button>
        <button class="btn-menu" data-act="artPick" data-g="${gi}">조문 골라 풀기<small>조문 ${jos.length}개</small></button>
      </div>`);
  }
  // 조문 목록
  function renderArtPick(gi) {
    const g = C.groups[gi];
    const jos = joList(g);
    const cells = jos.map(jo => {
      const rows = g.items.filter(a => a.jo === jo);
      const wrong = rows.filter(a => S.art.wrong[a.id]).length;
      const done = S.art.done[joKey(g, jo)];
      const sub = [done ? "✓" : "", wrong ? `오답 ${wrong}` : "", rows.length > 1 ? `${rows.length}${/^\d+$/.test(jo) ? "항" : "문제"}` : ""].filter(Boolean).join(" · ");
      return `<button class="btn-menu" style="width:100%;min-height:52px;padding:6px 4px" data-act="artJo" data-g="${gi}" data-j="${esc(jo)}">${esc(joLabel(jo))}${sub ? `<small>${sub}</small>` : ""}</button>`;
    }).join("");
    show(`${topbar("artMode", ` data-g="${gi}"`)}
      <h1 class="heading">- ${esc(g.label)} -</h1>
      <div class="sub-title">풀어 볼 조문을 고르세요. ✓는 끝까지 푼 조문이에요.</div>
      <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;width:100%">${cells}</div>`);
  }
  function newArt(base, item) {
    art = Object.assign(base, { item, values: [], wrong: new Set(), tried: false, revealed: false });
  }
  function openGroup(gi) {
    const g = C.groups[gi];
    const pos = S.art.pos[g.key] || 0;
    if (pos >= g.items.length) return renderArtDone(gi);
    newArt({ gi, mode: "seq" }, groupOrder(g)[pos]);
    renderArtQuestion();
  }
  function openJo(gi, jo) {
    const g = C.groups[gi];
    const list = g.items.filter(a => a.jo === jo);
    if (!list.length) return renderArtPick(gi);
    newArt({ gi, mode: "jo", jo, list, idx: 0 }, list[0]);
    renderArtQuestion();
  }
  function artBlanks(item) { return item.parts.filter(p => p.b); }
  function renderArtQuestion() {
    const g = C.groups[art.gi];
    const item = art.item;
    let bi = -1;
    const body = item.parts.map(p => {
      if (p.t) return esc(p.t);
      bi++;
      const longest = Math.max(...p.b.map(s => s.length));
      const w = /고정/.test(C.set.빈칸너비 || "") ? 7 : Math.min(Math.max(longest, 2) * 1.05 + 1.2, 18);
      const val = art.revealed ? p.b[0] : (art.values[bi] || "");
      const cls = art.revealed ? " revealed" : (art.wrong.has(bi) ? " wrong" : "");
      return `<input class="blank${cls}" data-i="${bi}" style="width:${w}em" value="${esc(val)}" ${art.revealed ? "readonly" : ""}
        autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="${bi === artBlanks(item).length - 1 ? "done" : "next"}" aria-label="빈칸 ${bi + 1}">`;
    }).join("");
    const bar = art.mode === "jo"
      ? topbar("artPick", ` data-g="${art.gi}"`, `<span class="sub-title">${esc(joLabel(art.jo))} · ${art.idx + 1} / ${art.list.length}</span>`)
      : topbar("artMode", ` data-g="${art.gi}"`, `<span class="sub-title">${esc(g.label)} · ${(S.art.pos[g.key] || 0) + 1} / ${g.items.length}</span>`);
    const sc = show(`${bar}
      ${photo(asset("조문_문제사진"))}
      <div class="bubble"><div class="art-head">${esc(artLabel(item))} :</div><div class="art-text">${body}</div></div>
      ${art.revealed ? `<button class="btn-act" data-act="artNext">${esc(C.set.조문_다음버튼)}</button>`
        : `<button class="btn-act" data-act="artCheck">${esc(C.set.조문_확인버튼)}</button>
           ${art.tried ? `<button class="reveal-link" data-act="artReveal">모르겠어요, 정답 볼게요</button>` : ""}`}`);
    const inputs = [...sc.querySelectorAll("input.blank")];
    inputs.forEach((inp, i) => {
      inp.addEventListener("input", () => { art.values[i] = inp.value; inp.classList.remove("wrong"); });
      inp.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.isComposing) {
          e.preventDefault();
          if (i < inputs.length - 1) inputs[i + 1].focus(); else { inp.blur(); artCheck(); }
        }
      });
    });
  }
  function artCheck() {
    const item = art.item;
    const blanks = artBlanks(item);
    $app.querySelectorAll("input.blank").forEach((inp, i) => { art.values[i] = inp.value; });
    art.wrong = new Set();
    blanks.forEach((b, i) => {
      const v = normFill(art.values[i] || "");
      if (!v || !b.b.some(a => normFill(a) === v)) art.wrong.add(i);
    });
    if (!art.wrong.size) {
      const l = line("조문정답", 0, vars());
      return show(`${photo(l.face || asset("조문_정답사진"))}
        <div class="bubble">${esc(l.text)}</div>
        <button class="btn-act" data-act="artNext">${esc(C.set.조문_다음버튼)}</button>`);
    }
    recordArtWrong(item);
    art.tried = true;
    const l = line("조문오답", 0, vars());
    show(`${photo(l.face || asset("조문_오답사진"))}
      <div class="bubble">${esc(l.text)}</div>
      <button class="btn-act" data-act="artRetry">${esc(C.set.조문_재도전버튼)}</button>`);
  }
  function recordArtWrong(item) {
    const w = S.art.wrong[item.id] || { n: 0 };
    S.art.wrong[item.id] = { n: w.n + 1, at: today() };
    save();
  }
  function artNext() {
    if (art.mode === "jo") {
      const next = art.idx + 1;
      if (next < art.list.length) { newArt({ gi: art.gi, mode: "jo", jo: art.jo, list: art.list, idx: next }, art.list[next]); return renderArtQuestion(); }
      S.art.done[joKey(C.groups[art.gi], art.jo)] = today(); save();
      return renderJoDone(art.gi, art.jo);
    }
    const g = C.groups[art.gi];
    S.art.pos[g.key] = (S.art.pos[g.key] || 0) + 1;
    save();
    openGroup(art.gi);
  }
  function renderJoDone(gi, jo) {
    const g = C.groups[gi];
    const jos = joList(g);
    const nextJo = jos[jos.indexOf(jo) + 1];
    const l = line("조문완료", 0, vars({ 묶음: joLabel(jo) }));
    show(`${topbar("artPick", ` data-g="${gi}"`)}
      ${photo(l.face || asset("조문_정답사진"))}
      <div class="bubble">${esc(l.text)}</div>
      <div class="row">
        <button class="btn-act" data-act="artJo" data-g="${gi}" data-j="${esc(jo)}">다시 풀기</button>
        ${nextJo ? `<button class="btn-act" data-act="artJo" data-g="${gi}" data-j="${esc(nextJo)}">다음 조문 (${esc(joLabel(nextJo))})</button>` : ""}
        <button class="btn-act" data-act="artPick" data-g="${gi}">조문 목록으로</button>
      </div>`);
  }
  function renderArtDone(gi) {
    const g = C.groups[gi];
    const l = line("조문완료", 0, vars({ 묶음: g.label }));
    show(`${topbar("artMode", ` data-g="${gi}"`)}
      ${photo(l.face || asset("조문_정답사진"))}
      <div class="bubble">${esc(l.text)}</div>
      <div class="row"><button class="btn-act" data-act="artRestart" data-g="${gi}">처음부터 다시</button><button class="btn-act" data-act="artHub">목록으로</button></div>`);
  }

  /* ---------- 오답노트 ---------- */
  function renderNotes() {
    const stageRows = C.stages.map(s => {
      const n = Object.keys(S.notes[s.no] || {}).length;
      return `<button class="btn-menu" data-act="noteStage" data-s="${s.no}" ${n ? "" : "disabled"}>${esc(s.title)}<small>${n ? `오답 ${n}개` : "오답 없음"}</small></button>`;
    }).join("");
    const groupRows = C.groups.map((g, i) => {
      const n = g.items.filter(a => S.art.wrong[a.id]).length;
      return `<button class="btn-menu" data-act="noteArt" data-g="${i}" ${n ? "" : "disabled"}>${esc(g.label)}<small>${n ? `틀린 조문 ${n}개` : "틀린 조문 없음"}</small></button>`;
    }).join("");
    show(`${back("title")}
      <h1 class="heading">- 오답노트 -</h1>
      ${C.stages.length ? `<div class="section-label">기출 선지 O/X</div><div class="menu">${stageRows}</div>` : ""}
      ${C.groups.length ? `<div class="section-label">조문 빈칸 채우기</div><div class="menu">${groupRows}</div>` : ""}`);
  }
  function renderNoteStage(no, sort) {
    sort = sort || "count";
    const s = C.stages.find(x => x.no === no) || { no, title: `스테이지 ${no}` };
    const book = S.notes[no] || {};
    const items = Object.entries(book).map(([id, n]) => {
      const q = (C.q[no] || []).find(x => x.id === id);
      return { id, n, text: q ? q.text : n.text, ans: q ? q.ans : n.ans, src: q ? q.src : n.src, gone: !q };
    });
    const byId = (a, b) => a.id.localeCompare(b.id, "ko", { numeric: true });
    items.sort(sort === "count" ? (a, b) => b.n.n - a.n.n || byId(a, b) : byId);
    show(`${back("notes")}
      <h1 class="heading">- ${esc(s.title)} -</h1>
      <div class="sub-title">오답 ${items.length}개 · ${sort === "count" ? "많이 틀린 순" : "번호순"}</div>
      <div class="list">${items.map(it => `<div class="note-item">
          <div class="note-meta">${esc(it.id)}번${it.gone ? " · 대본에서 삭제된 문항" : ""}</div>
          ${esc(it.text)}
          <div class="note-meta"><span class="tag good">정답 ${it.ans}</span><span class="tag bad">내 답 ${esc(it.n.last)}</span>
            틀린 횟수 ${it.n.n} · 마지막 ${esc(it.n.at)}${it.src ? ` · ${esc(it.src)}` : ""}</div></div>`).join("") || "오답이 없어요."}</div>
      <div class="row">
        <button class="btn-act" data-act="noteSort" data-s="${no}" data-sort="${sort === "count" ? "id" : "count"}">${sort === "count" ? "번호순 보기" : "많이 틀린 순"}</button>
        <button class="btn-act" data-act="noteClear" data-s="${no}">비우기</button>
      </div>`);
  }
  function renderNoteArt(gi) {
    const g = C.groups[gi];
    const items = g.items.filter(a => S.art.wrong[a.id]).sort((a, b) => S.art.wrong[b.id].n - S.art.wrong[a.id].n);
    const full = (a) => a.parts.map(p => (p.t ? esc(p.t) : `<span class="ans">${esc(p.b[0])}</span>`)).join("");
    show(`${back("notes")}
      <h1 class="heading">- ${esc(g.label)} -</h1>
      <div class="sub-title">틀린 조문 ${items.length}개 · 많이 틀린 순 · 밑줄이 빈칸 정답</div>
      <div class="list">${items.map(a => `<div class="note-item">
          <div class="note-meta">${esc(artLabel(a))} · 틀린 횟수 ${S.art.wrong[a.id].n} · 마지막 ${esc(S.art.wrong[a.id].at)}</div>
          ${full(a)}</div>`).join("") || "틀린 조문이 없어요."}</div>
      <button class="btn-act" data-act="noteArtClear" data-g="${gi}">비우기</button>`);
  }

  /* ---------- 데이터 관리 ---------- */
  function renderData() {
    show(`${back("title")}
      <h1 class="heading">- 데이터 관리 -</h1>
      <div class="narration" style="text-align:left">진행 상황과 오답노트는 이 휴대폰 안에만 저장돼요. 아이폰은 오래 쓰지 않은 앱의 저장공간을 정리할 수 있으니 가끔 백업 파일을 만들어 '파일' 앱에 보관해 두세요.</div>
      <div class="menu">
        <button class="btn-menu" data-act="backup">백업 파일 만들기</button>
        <button class="btn-menu" data-act="restore">백업 파일로 복원</button>
        <button class="btn-menu" data-act="resetArt">조문 빈칸 진도 초기화</button>
        <button class="btn-menu" data-act="wipe">모든 기록 지우기</button>
      </div>`);
  }
  async function backup() {
    const d = new Date();
    const name = `내일은사무관-기록-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}.json`;
    const blob = new Blob([JSON.stringify({ app: APP_ID, exportedAt: d.toISOString(), save: S }, null, 1)], { type: "application/json" });
    try {
      const file = new File([blob], name, { type: "application/json" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name }); return; }
    } catch (e) { if (e && e.name === "AbortError") return; }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  $restore.addEventListener("change", async () => {
    const f = $restore.files[0]; $restore.value = "";
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (data.app !== APP_ID || !data.save) throw new Error();
      modal("복원할까요?", `<p>${esc((data.exportedAt || "").slice(0, 10))}에 만든 백업으로 지금 기록을 바꿔요. 지금 기록은 사라져요.</p>`,
        [{ label: "복원하기", run: () => { S = Object.assign(freshSave(), data.save); S.art = Object.assign(freshArt(), S.art || {}); save(); renderTitle(); } }, { label: "취소" }]);
    } catch (e) { modal("복원할 수 없어요", "<p>이 게임의 백업 파일이 아니거나 파일이 손상됐어요.</p>", [{ label: "확인" }]); }
  });

  /* ---------- 동작 연결 ---------- */
  function act(a, d) {
    switch (a) {
      case "title": return renderTitle();
      case "oxHub": return renderOxHub();
      case "intro": return renderIntro();
      case "start": return startStage();
      case "resume": return renderQuestion();
      case "answer": return answer(d.v);
      case "ending": return renderEnding();
      case "artHub": return renderArtHub();
      case "artMode": return renderArtMode(+d.g);
      case "artPick": return renderArtPick(+d.g);
      case "artJo": return openJo(+d.g, d.j);
      case "artGroup": return openGroup(+d.g);
      case "artCheck": return artCheck();
      case "artRetry": return renderArtQuestion();
      case "artNext": return artNext();
      case "artReveal":
        recordArtWrong(art.item); art.revealed = true; return renderArtQuestion();
      case "artRestart": {
        const g = C.groups[+d.g]; S.art.pos[g.key] = 0; delete S.art.order[g.key]; save(); return openGroup(+d.g);
      }
      case "notes": return renderNotes();
      case "noteStage": return renderNoteStage(+d.s);
      case "noteSort": return renderNoteStage(+d.s, d.sort);
      case "noteArt": return renderNoteArt(+d.g);
      case "noteClear":
        return modal("오답을 비울까요?", "<p>이 스테이지의 오답 기록을 지워요.</p>",
          [{ label: "비우기", run: () => { delete S.notes[+d.s]; save(); renderNotes(); } }, { label: "취소" }]);
      case "noteArtClear":
        return modal("오답을 비울까요?", "<p>이 묶음의 틀린 조문 기록을 지워요.</p>",
          [{ label: "비우기", run: () => { C.groups[+d.g].items.forEach(x => delete S.art.wrong[x.id]); save(); renderNotes(); } }, { label: "취소" }]);
      case "data": return renderData();
      case "backup": return backup();
      case "restore": return $restore.click();
      case "resetArt":
        return modal("조문 진도를 초기화할까요?", "<p>모든 묶음이 첫 조문부터 다시 시작돼요. 틀린 조문 기록은 남아요.</p>",
          [{ label: "초기화", run: () => { S.art.pos = {}; S.art.order = {}; S.art.done = {}; save(); renderData(); } }, { label: "취소" }]);
      case "wipe":
        return modal("모든 기록을 지울까요?", "<p>진행 상황, 수습 회차, 오답노트, 조문 진도가 모두 사라지고 되돌릴 수 없어요.</p>",
          [{ label: "모두 지우기", run: () => { S = freshSave(); save(); renderTitle(); } }, { label: "취소" }]);
      case "pause":
        return modal("잠시 멈춤", "<p>진행 상황은 저장돼 있어요. 메인 화면으로 나가도 이어서 할 수 있어요.</p>",
          [{ label: "계속하기" }, { label: "메인 화면으로", run: renderTitle }]);
      case "newRun":
        return modal("새 수습을 시작할까요?", "<p>스테이지 진행이 처음으로 돌아가요. 오답노트는 남아요.</p>",
          [{ label: "시작하기", run: () => { const keep = { notes: S.notes, art: S.art, attempt: S.attempt + 1 }; S = Object.assign(freshSave(), keep); save(); renderOxHub(); } }, { label: "취소" }]);
      case "install":
        return modal("휴대폰에 설치하는 방법",
          `<p><b>아이폰 (Safari)</b></p><ol><li>Safari로 이 게임 주소를 열어요.</li><li>아래쪽의 공유 버튼(네모에서 화살표가 나온 모양)을 눌러요.</li><li>'홈 화면에 추가'를 누르고 '추가'를 눌러요.</li></ol>
           <p>홈 화면 아이콘으로 한 번 실행해 두면 그다음부터는 인터넷 없이도 플레이할 수 있어요.</p>`, [{ label: "확인" }]);
      case "problems":
        return modal("대본 점검 결과", `<p>아래 줄은 읽지 못해서 빼고 실행했어요. 파일을 고친 뒤 다시 올리면 반영돼요.</p><ul class="err-list">${problems.map(p => `<li>${esc(p)}</li>`).join("")}</ul>`, [{ label: "확인" }]);
    }
  }

  /* ---------- 시작 ---------- */
  async function boot() {
    load();
    await loadContent();
    const probe = encodeURI(C.set.선배_기본 || DEFAULTS.선배_기본);
    const inFolder = await fetch("assets/" + probe, { cache: "no-cache" }).then(r => r.ok).catch(() => false);
    if (!inFolder) {
      const flat = await fetch(probe, { cache: "no-cache" }).then(r => r.ok).catch(() => false);
      if (flat) ABASE = "";
    }
    if (C.set.배경이미지) $bg.style.backgroundImage = `url("${asset("배경이미지")}")`;
    if (fatal) {
      show(`<h1 class="heading">게임을 시작할 수 없어요</h1><ul class="err-list" style="text-align:left">${problems.map(p => `<li>${esc(p)}</li>`).join("")}</ul>`);
      return;
    }
    if (S.stageIdx >= C.stages.length) S.stageIdx = Math.max(0, C.stages.length - 1);
    if (S.current && !C.stages.find(s => s.no === S.current.stage)) S.current = null;
    renderTitle();
    const files = new Set(Object.keys(DEFAULTS).filter(k => /이미지|엠블럼|사진$|선배_|아이콘_/.test(k) && C.set[k]).map(asset));
    C.lines.forEach(l => { if (l.face) files.add(ABASE + encodeURI(l.face)); });
    files.forEach(src => { const i = new Image(); i.src = src; });
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
    if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    }
  }
  window.addEventListener("pagehide", save);
  boot();
})();
