/* 나스닥 2배 투자 대시보드 - 화면 */
(function () {
  "use strict";

  // ---------------------------------------------------------------- 유틸
  const $ = (id) => document.getElementById(id);
  const WD = ["일", "월", "화", "수", "목", "금", "토"];
  const NB = "\u00a0";
  const nf0 = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 0 });
  const nf1 = new Intl.NumberFormat("ko-KR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const won = (x) => nf0.format(Math.round(x)) + "원";
  const pct = (x, k = 1) => { const s = Math.abs(x).toFixed(k); return (+s === 0 ? "" : x > 0 ? "+" : "−") + s + "%"; };
  const abs1 = (x) => Math.abs(x).toFixed(1);
  const md = (s) => { if (!s) return "-"; const p = s.split("-"); return +p[1] + "/" + +p[2]; };
  const mdw = (s) => { if (!s) return "-"; const d = new Date(s + "T00:00:00"); return md(s) + "(" + WD[d.getDay()] + ")"; };
  const cashOf = (f) => (f >= 1 ? "대기 현금 전부" : "대기 현금의 " + Math.round(f * 100) + "%");
  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v == null) continue;
      if (k === "class") e.className = v; else if (k === "style") e.style.cssText = v; else e.setAttribute(k, v);
    }
    for (const k of kids) if (k != null) e.append(k.nodeType ? k : document.createTextNode(String(k)));
    return e;
  }
  const clear = (n) => { while (n.firstChild) n.removeChild(n.firstChild); return n; };
  const NS = "http://www.w3.org/2000/svg";
  const sv = (tag, at) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); return e; };
  const icon = (name) => { const s = sv("svg", { class: "ico", "aria-hidden": "true" }); s.append(sv("use", { href: "#i-" + name })); return s; };

  // ---------------------------------------------------------------- 줄바꿈
  // 줄글은 문장마다 새 줄로 시작하고, 한 줄에 다 안 들어가면 쉼표 자리에서 먼저 나눈다('|'는 나눌 자리를 직접 정한 것).
  // 그래도 길면 낱말 단위로만 끊는다. 한 글자 낱말(새·안·더, 수·것·때)과 짧은 꼬리는 옆 낱말에 붙여 홀로 남지 않게 한다.
  const TAIL = /^(수|것|건|게|때|곳|일|뒤|전|중|몫|번|날|안|밖|위|쪽|편|채)(은|는|이|가|을|를|도|만|에|의|로|엔|면|예요|이에요|로는|에는|에서)?[.,!?]?$/;
  const HEAD = /^(새|그|이|한|두|안|못|더|덜|잘|꼭|다|또|약|연)$/;
  const PAIR = /(대기|월|분할|기본|자연|한국|미국|공식|TIGER|RSI|KODEX\(H\)) (?=현금|적립금|적립일|매수|비율|헤지|장|종가|구간|기준|\d)/g;
  const WJ = "\u2060";     // 보이지 않는 이음표: "98%까지", "KODEX(H)를", "9월~11월"이 가운데서 끊기지 않게
  function glue(t) {
    const w = String(t).replace(PAIR, "$1" + NB).replace(/(\d{4}년) (?=\d{1,2}월)/g, "$1" + NB).split(" ");
    let out = w[0], unit = w[0].length;           // unit: 지금까지 이어 붙인 덩어리의 길이 (너무 길면 좁은 화면에서 낱말이 쪼개진다)
    for (let i = 1; i < w.length; i++) {
      const mark = w[i] === "·" || w[i] === ":" || w[i - 1] === ":";
      const soft = HEAD.test(w[i - 1]) || TAIL.test(w[i]) || (i === w.length - 1 && w[i].length <= 3 && w[i - 1].length <= 6);
      const tie = mark || (soft && unit + w[i].length < 10);
      out += (tie ? NB : " ") + w[i];
      unit = tie ? unit + 1 + w[i].length : w[i].length;
    }
    return out.replace(/([%)"'])(?=[가-힣])/g, "$1" + WJ).replace(/~/g, WJ + "~").replace(/월\u2060~(?=\d{4}년)/g, "월" + WJ + "~\u200b").replace(/([가-힣])(?=\()/g, "$1" + WJ);
  }
  const sentences = (t) => String(t).trim().replace(/\s+/g, " ").replace(/([.!?]) /g, "$1\n").split("\n");
  function clauses(t) {
    if (t.includes("|")) return t.split("|");
    const out = [];
    for (const c of t.replace(/, /g, ",\n").split("\n")) {       // 아주 짧은 토막은 앞 토막에 붙인다
      if (out.length && (c.length < 7 || out[out.length - 1].length < 7)) out[out.length - 1] += " " + c; else out.push(c);
    }
    return out;
  }
  function phrase(node, t) {
    const cs = clauses(t);
    if (cs.length === 1) node.append(glue(t)); else cs.forEach((c, i) => node.append(i ? " " : "", el("span", { class: "cl" }, glue(c))));
    return node;
  }
  function prose(node, text) {
    clear(node);
    for (const s of (Array.isArray(text) ? text : [text]).filter(Boolean).flatMap(sentences)) node.append(phrase(el("span", { class: "ln" }), s), " ");
    return node;
  }

  // ---------------------------------------------------------------- 저장소 (미리보기처럼 막힌 환경에서도 동작)
  const mem = {};
  let canSave = true;
  try { localStorage.setItem("nd2x.t", "1"); localStorage.removeItem("nd2x.t"); } catch (e) { canSave = false; }
  const store = {
    get(k, d) { try { const v = canSave ? localStorage.getItem(k) : mem[k]; return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { const s = JSON.stringify(v); try { if (canSave) localStorage.setItem(k, s); else mem[k] = s; } catch (e) { mem[k] = s; } },
  };

  // ---------------------------------------------------------------- 한국 시각과 이 화면이 안내하는 장
  const kst = (t) => new Date((t === undefined ? Date.now() : t) + 9 * 3600000);   // UTC 함수로 읽으면 한국 시각
  function session(d) {
    const k = kst(), now = k.toISOString().slice(0, 10), min = k.getUTCHours() * 60 + k.getUTCMinutes(), t = d.trade_date_kr;
    const today = t === now;
    return { today, name: today ? "오늘" : mdw(t), over: t < now || (today && min >= 15 * 60 + 30) };   // 한국 장 마감 15:30
  }

  // ---------------------------------------------------------------- 공식 7구간: 0 초고위험 … 6 초저평가 (빨강 3단계 · 회색 · 파랑 3단계)
  const zoneColor = (i) => `var(--z${i + 1})`;
  function zonePos(v, z) {          // 7칸을 같은 너비로 그리고, 칸 안에서는 비례
    const b = [0, ...z, 100], k = b.length - 1;
    let i = 0;
    while (i < k - 1 && v >= b[i + 1]) i++;
    return ((i + Math.max(0, Math.min(1, (v - b[i]) / (b[i + 1] - b[i])))) / k) * 100;
  }
  // 신호가 없는 날의 문구
  const ZONE_COPY = [
    { pill: "매수 중단", tone: "stop", head: "지금은 새로 사지 마세요",
      sub: "초고위험 구간이에요. 웅덩이 신호가 와도 사지 않고, 월 적립금은 현금으로 모아요. 2배 ETF 비중이 정한 수준보다 커졌다면|일부를 현금으로 돌릴지 점검해 보세요(선택)." },
    { pill: "매수 쉬기", tone: "stop", head: "지금은 새로 사지 마세요",
      sub: "지나친 고평가 구간이에요. 갖고 있는 건 그대로 두고, 월 적립금은 현금으로 모아요. 웅덩이 신호가 오면 평소보다 적게 사요." },
    { pill: "매수 대기", head: "오늘은 새로 살 신호가 없어요",
      sub: "약간의 고평가 구간이에요. 갖고 있는 건 그대로 두세요. 월 적립금은 절반만 사고, 절반은 대기 현금으로 모아요." },
    { pill: "적립 매수", tone: "act", head: "월 적립금은 하던 대로 사세요",
      sub: "적정 구간이에요. 급락이 와도 이 구간 안이면 하던 대로 사고 보유해요. 대기 현금은 웅덩이 신호에 써요." },
    { pill: "적립 매수", tone: "act", head: "월 적립금을 바로 사세요",
      sub: "저평가 구간이에요. 웅덩이 3·4차 신호가 오면 남은 대기 현금을 모두 써요." },
    { pill: "적극 매수", tone: "act", head: "대기 현금도 나눠 넣으세요",
      sub: "지나친 저평가 구간이에요. 월 적립일마다 대기 현금의 일부를 같이 넣어요. 웅덩이 2차부터는 남은 현금을 모두 써요." },
    { pill: "전액 투입", tone: "act", head: "대기 현금을 모두 넣으세요",
      sub: "초저평가 구간이에요. 2008~09년처럼 드문 자리라|신호를 기다리지 않아요." },
  ];

  // ---------------------------------------------------------------- 내 계좌 계산
  function account() {
    const a = store.get("nd2x.acct", {});
    return { cash: +a.cash || 0, tiger: +a.tiger || 0, kodex: +a.kodex || 0 };
  }
  function tigerWeight(d, a) {
    const pt = d.etf.tiger.price, pk = d.etf.kodex.price;
    if (!pt || !pk || (a.tiger <= 0 && a.kodex <= 0)) return null;
    const vt = a.tiger * pt, vk = a.kodex * pk;
    return { w: (vt / (vt + vk)) * 100, vt, vk };
  }
  function effectiveSplit(d, a) {
    const base = d.decision.split, [lo, hi] = d.fx.band, tw = tigerWeight(d, a);
    if (tw && tw.w > hi) return { tiger: 0, kodex: 100, band: true, why: `갖고 있는 TIGER 비중이 ${tw.w.toFixed(0)}%라 기준(${hi}%)보다 많아요. 팔지 말고, 새로 살 때 KODEX(H)만 사서 맞춰요.` };
    if (tw && tw.w < lo) return { tiger: 100, kodex: 0, band: true, why: `갖고 있는 TIGER 비중이 ${tw.w.toFixed(0)}%라 기준(${lo}%)보다 적어요. 새로 살 때 TIGER만 사서 맞춰요.` };
    const f = d.fx, why = f.tilt === "high" ? "환율이 3년 중 가장 높은 편이에요. 환헤지형인 KODEX(H)를 더 사요."
      : f.tilt === "low" ? "환율이 3년 중 가장 낮은 편이에요. 환율에 노출되는 TIGER를 더 사요."
      : /헤지가 깨져/.test(f.split_reason) ? "환율은 낮지만 자연 헤지가 깨져 있어서 기본 비율로 사요."
      : "환율이 극단에 있지 않아서 기본 비율로 사요.";
    return { tiger: base.tiger, kodex: base.kodex, band: false, why };
  }
  const splitText = (sp) => sp.tiger === 0 ? "KODEX(H)만 사기" : sp.kodex === 0 ? "TIGER만 사기" : [`TIGER ${sp.tiger}%`, `KODEX(H) ${sp.kodex}%`];

  const keyOf = (l) => l.stage + "@" + l.fired;
  const doneMap = () => store.get("nd2x.done", {});
  function spentList(d) {      // 이미 나왔고 아직 다시 켜지지 않은 신호
    const done = doneMap();
    return d.decision.spent.map((s) => ({ ...s, key: keyOf(s), done: !!done[keyOf(s)], inZone: d.pond.stages[s.stage - 1].cond_now }));
  }
  // 대기 현금 칸은 '지금 남은 현금'이다. 앞선 날에 산 만큼 줄어 있으므로 처음 금액으로 되돌린 뒤 하루 몫을 구한다 → 날마다 같은 금액이 나온다.
  // 비율은 신호가 온 차례대로, 앞 신호 몫을 뺀 나머지에 곱한다. over = 다 산 신호(먼저 끝난 나중 신호, 샀다고 표시한 신호)
  function allocate(legs, cash) {
    let free = 1, daily = 0, used = 0, rest = 0, days = 0;
    for (const l of legs) {
      const a = free * l.fraction;
      free -= a;
      if (l.over) { used += a; continue; }
      const n = l.days - l.day + 1;           // 오늘을 포함해 남은 날
      daily += a / l.days; used += (a * (l.day - 1)) / l.days; rest += (a * n) / l.days; days = Math.max(days, n);
    }
    const start = cash / (1 - used);
    return { today: Math.min(cash, start * daily), rest: start * rest, days, left: start * free };
  }
  function withOver(d) {
    const done = doneMap(), D0 = d.decision;
    return [...D0.legs.map((l) => ({ ...l, over: !!done[keyOf(l)] })), ...(D0.ended || []).map((l) => ({ ...l, over: true }))]
      .sort((p, q) => (p.fired === q.fired ? p.stage - q.stage : p.fired < q.fired ? -1 : 1));
  }
  function moneyPlan(d) {
    const dec = d.decision, ses = session(d), legs = withOver(d);
    if (dec.deploy >= 1) return { title: "지금 넣을 금액", legs: [{ stage: 1, fraction: 1, days: 1, day: 1 }] };
    if (legs.some((l) => !l.over)) return { title: ses.today ? "오늘 살 금액" : ses.name + "에 살 금액", legs, split: true };
    if (dec.legs.length) return { title: "살 금액", done: true };
    const miss = spentList(d).filter((s) => !s.done && s.inZone && s.fraction > 0).sort((a, b) => (a.fired === b.fired ? a.stage - b.stage : a.fired < b.fired ? -1 : 1));
    const late = miss.length ? { title: `아직 안 산 ${miss.map((s) => s.stage).join("·")}차를 지금 산다면`, legs: miss.map((s) => ({ ...s, days: 1, day: 1 })), late: true } : null;
    if (dec.deploy > 0) return { title: "다음 적립일에 같이 넣을 대기 현금", legs: [{ stage: 1, fraction: dec.deploy, days: 1, day: 1 }], alt: late };
    if (late) return late;
    return { title: "살 금액" };
  }

  // ---------------------------------------------------------------- 상단
  function renderStamp(d) {
    const s = clear($("stamp")), nx = nextRun(d);
    // GitHub 예약 실행은 정한 시각보다 30분~1시간 반 늦게 시작하므로 '이후'로 적는다
    s.append(el("span", null, el("b", null, `한국${NB}${mdw(d.trade_date_kr)}${NB}장`), `${NB}· 미국${NB}${mdw(d.us_date)}${NB}종가${NB}기준`),
      el("span", null, `${when(d)}${NB}계산` + (nx ? `${NB}· 다음${NB}계산${NB}${kstLabel(nx).replace(" ", NB)}${NB}이후` : "")));
    const w = [...(d.warnings || [])];
    const age = (Date.now() - new Date(d.us_date + "T21:00:00Z").getTime()) / 86400000;
    if (age > 4.5) w.unshift(`${Math.floor(age)}일 전 값이에요. 자동 계산이 멈췄는지 확인해 주세요.`);
    prose($("warnbar"), w).classList.toggle("on", w.length > 0);
  }

  // ---------------------------------------------------------------- 오늘 할 일
  function renderHero(d) {
    const dec = d.decision, a = account(), sp = effectiveSplit(d, a), ses = session(d), P = d.criteria.plan[dec.zone], zc = ZONE_COPY[dec.zone];
    const legs = dec.legs, fresh = legs.filter((l) => l.day === 1), going = legs.filter((l) => l.day > 1);
    let { pill, tone, head, sub } = zc;
    const more = dec.zone === 1 ? " 지나친 고평가 구간이라 평소보다 적게 사요." : "";
    if (dec.state === "NEW") {
      pill = "새 매수 신호"; tone = "act";
      const l = fresh[0], tot = 1 - fresh.reduce((p, q) => p * (1 - q.fraction), 1), day = ses.today ? "오늘" : ses.name + "에";
      head = [`웅덩이 ${fresh.map((q) => q.stage).join("·")}차 신호가 왔어요`,
        fresh.length === 1 ? `${cashOf(l.fraction)}를 ${l.days > 1 ? l.days + "일에 나눠" : day} 넣으세요` : `대기 현금의 ${Math.round(tot * 100)}%를 나눠 넣으세요`];
      const lines = fresh.filter((q) => q.stage < 4).map((q) => d.pond.stages[q.stage - 1].line);
      sub = [lines.length ? `나스닥100이 ${lines.join("·")}까지 내려왔어요.` : "", fresh.some((q) => q.stage === 4) ? `RSI가 ${d.criteria.pond.rsi_buy} 아래로 내려왔어요.` : "",
        going.length ? `나눠 사던 ${going.map((q) => q.stage).join("·")}차도 오늘 몫을 이어서 사요.` : ""].join(" ") + more;
    } else if (dec.state === "SPLIT") {
      pill = "나눠 사는 중"; tone = "act";
      head = (ses.today ? "오늘" : ses.name) + " 몫을 사세요";
      sub = (legs.length === 1 ? `${md(legs[0].fired)}에 나온 ${legs[0].stage}차 신호를 나눠 사고 있어요. ${legs[0].days}일 중 ${legs[0].day}일차예요.`
        : `신호 ${legs.length}개를 나눠 사고 있어요. ` + legs.map((l) => `${l.stage}차는 ${l.days}일 중 ${l.day}일차`).join(", ") + "예요.") + more;
    } else if (dec.zone === 2 && !ses.today) head = "지금은 새로 살 신호가 없어요";
    $("hero-title").textContent = ses.name + NB + "할" + NB + "일";
    $("pill").className = "pill" + (tone ? " " + tone : "");
    $("pill").textContent = pill;
    prose($("headline"), head);
    prose($("sub"), sub);

    const todo = clear($("todo"));
    const row = (ic, k, v, n) => todo.append(el("li", null, el("span", { class: "ic" }, icon(ic)),
      el("span", { class: "tx" }, el("span", { class: "k" }, k),
        Array.isArray(v) ? el("span", { class: "v two" }, ...v.map((x) => el("span", null, x.replace(" ", NB)))) : phrase(el("span", { class: "v" }), v), n ? phrase(el("span", { class: "n" }), n) : null)));
    if (legs.length) row("clock", "언제", `한국 ${mdw(d.trade_date_kr)} 장`, "지정가로 주문하세요");
    if (dec.deploy >= 1) row("account", "대기 현금", "전부 넣기", "신호를 기다리지 않아요");
    row("won", "월 적립금", { hold: "대기 현금으로 모으기", half: "절반 사고, 절반은 모으기", buy: "받는 대로 바로 사기" }[dec.dca.mode],
      dec.deploy > 0 && dec.deploy < 1 ? `대기 현금의 ${Math.round(dec.deploy * 100)}%도 같이 넣어요` : null);
    row("split", "살 때 비율", splitText(sp), sp.band ? "갖고 있는 비중을 맞추려고요" : null);
    const nx = dec.next;
    if (dec.deploy < 1) {
      const pc = d.criteria.pond;
      if (nx && nx.stage) {
        const s = d.pond.stages[nx.stage - 1], f = P.stages[String(nx.stage)], buy = f > 0 ? `${cashOf(f)}를 넣어요` : "이 구간에서는 사지 않아요";
        if (nx.stage < 4) row("bell", "다음 신호", `${nx.stage}차 · ${s.line} ${nf0.format(s.line_value)}`, `지금보다 ${abs1(s.to_line_pct)}% 내려오면|${buy}`);
        else row("bell", "다음 신호", `4차 · RSI ${pc.rsi_buy} 미만`, s.below_ma ? `지금 ${nf1.format(s.rsi)}이에요.|신호가 오면 ${buy}` : `${pc.ma[2]}일선 아래에서만 켜져요`);
      } else if (nx) row("bell", "다음 신호", "기다리지 않기", "이 구간에서는|신호가 와도 사지 않아요");
      else row("bell", "다음 신호", "켜진 신호 없음", `선보다 ${pc.rearm_pct}% 위로 회복하면 다시 켜져요`);
    }
    todo.dataset.n = todo.children.length;
    const cl = $("closed");
    cl.hidden = !ses.over;
    if (ses.over) prose(cl, `${ses.today ? "오늘" : mdw(d.trade_date_kr)} 한국 장은 끝났어요. 다음 할 일은 미국 장이 마감된 뒤 아침에 바뀌어요.`);
    renderMoney(d, sp, a);
    renderSpent(d);
  }

  // ---------------------------------------------------------------- 살 금액
  function renderMoney(d, sp, a) {
    const plan = moneyPlan(d), ses = session(d), box = clear($("money"));
    $("money-title").textContent = glue(plan.title);
    const ask = (label) => { const b = el("button", { type: "button", class: "btn" }, label); b.addEventListener("click", () => { location.hash = "#account"; openAccount(); }); return b; };
    if (!plan.legs) {
      prose(box.appendChild(el("p", { class: "lead" })), plan.done ? "이번 신호는 다 샀다고 표시했어요." : ["지금은 살 금액이 없어요.", a.cash > 0 ? `대기 현금 ${won(a.cash)}은 그대로 두세요.` : ""]);
      if (!plan.done && !a.cash) box.append(ask("내 계좌 입력하기"));
      return;
    }
    if (!a.cash) {
      prose(box.appendChild(el("p", { class: "lead" })), "대기 현금을 입력하면 살 금액과 주식 수를 계산해 드려요.");
      box.append(ask("대기 현금 입력하기"));
      return;
    }
    const m = allocate(plan.legs, a.cash);
    box.append(el("p", { class: "big" }, won(m.today)));
    const ul = el("ul", { class: "buys" });
    for (const [k, c] of [["tiger", "var(--s1)"], ["kodex", "var(--s2)"]]) {
      if (!(sp[k] > 0)) continue;
      const v = (m.today * sp[k]) / 100, px = d.etf[k].price, n = px ? Math.floor(v / px) : null;
      ul.append(el("li", null, el("i", { style: "background:" + c }), el("span", { class: "nm" }, d.etf[k].short),
        el("span", { class: "vl" }, el("b", null, won(v)), n == null ? null : el("small", null, n >= 1 ? `약${NB}${nf0.format(n)}주` : `1주(${won(px)})보다 적어요`))));
    }
    box.append(ul);
    const t = [];
    if (plan.split) t.push(m.days > 1 ? `${ses.today ? "오늘을" : "이날을"} 포함해 ${m.days}일 동안 모두 ${won(m.rest)}을 사요.` : (plan.legs.some((l) => l.days > 1 && !l.over) ? "이번이 마지막 몫이에요." : ""), m.left < 1 ? "다 사고 나면 대기 현금을 모두 쓴 거예요." : `다 사고 나면 ${won(m.left)}이 남아요.`);
    if (plan.late) t.push("아직 신호 안에 있어서, 지금 이만큼 사도 규칙에 맞아요.");
    if (plan.alt) t.push(`${plan.alt.title} ${won(allocate(plan.alt.legs, a.cash).today)}이에요.`, "아직 신호 안에 있어서, 그렇게 사도 규칙에 맞아요.");
    if (t.length) prose(box.appendChild(el("p", { class: "note" })), t);
  }

  // ---------------------------------------------------------------- 이미 나온 신호
  function renderSpent(d) {
    const list = spentList(d);
    $("spent").hidden = !list.length || d.decision.deploy >= 1;
    if (!list.length) return;
    const ul = clear($("spent-list"));
    for (const s of list) {
      const st = d.pond.stages[s.stage - 1];
      const cb = el("input", { type: "checkbox", "data-key": s.key });
      cb.checked = s.done;
      cb.addEventListener("change", () => {
        const done = doneMap();
        if (cb.checked) done[s.key] = true; else delete done[s.key];
        store.set("nd2x.done", done);
        renderHero(d);  // 목록을 다시 그리므로 키보드 포커스를 같은 칸으로 돌려준다
        const again = $("spent-list").querySelector(`input[data-key="${s.key}"]`);
        if (again) again.focus();
      });
      const leg = d.decision.legs.find((l) => keyOf(l) === s.key), where = leg ? `나눠 사는 중 · ${leg.day}/${leg.days}일차`
        : s.stage < 4 ? (s.inZone ? "아직 선 아래" : "선 위로 회복") : (s.inZone ? `아직 RSI ${d.criteria.pond.rsi_buy} 아래` : "RSI 회복");
      ul.append(el("li", null, el("label", null,
        el("span", { class: "tx" }, el("b", null, `${s.stage}차 · ${s.stage < 4 ? st.trigger : `RSI ${d.criteria.pond.rsi_buy} 미만`}`),
          el("span", { class: "n" }, glue(`${md(s.fired)}에 신호 · ${leg ? cashOf(leg.fraction) : s.fraction > 0 ? cashOf(s.fraction) : "지금 구간에서는 안 사요"}`)),
          leg || s.fraction > 0 ? el("span", { class: "chip" + (leg || s.inZone ? " on" : "") }, where) : null), cb)));
    }
    const active = d.decision.legs.map(keyOf), left = list.filter((s) => !s.done && !active.includes(s.key));
    prose($("spent-note"), list.every((s) => s.done) ? "모두 샀다고 표시했어요. 다음 신호를 기다리면 돼요."
      : !left.length ? ""
      : left.every((s) => s.fraction <= 0) ? "지금 구간에서는 안 산 신호도 따라 사지 않아요."
      : left.some((s) => s.inZone) ? "안 산 신호가 아직 선 아래에 있으면, 지금 그 비율만큼 사도 규칙에 맞아요."
      : "선 위로 회복한 신호는 따라 사지 말고,|다음 신호를 기다려요.");
  }

  // ---------------------------------------------------------------- 지표 한눈에
  function renderGlance(d) {
    const ul = clear($("glance-list")), c = d.pond.chart.close, chg = (c[c.length - 1] / c[c.length - 2] - 1) * 100;
    const row = (to, ic, k, n, v, v2) => ul.append(el("li", null, el("a", { href: to }, el("span", { class: "ic" }, icon(ic)),
      el("span", { class: "tx" }, el("b", null, k), el("span", { class: "n" }, n)), el("span", { class: "vl" }, el("b", null, v), v2 || null), icon("next"))));
    row("#ci", "gauge", "준수지수", d.ci.zone_label, ciText(d));
    row("#pond", "wave", "웅덩이", "고점 대비 " + pct(d.pond.from_high_pct), d.pond.depth ? d.pond.depth + "차 구간" : "신호 없음");
    row("#trend", "signals", "나스닥100", "미국 " + md(d.us_date) + " 종가", nf0.format(d.pond.close), delta(chg));
    row("#fx", "fx", "환율", posText(d.fx.pct_1y, "1년"), nf0.format(d.fx.usdkrw) + "원", delta(d.fx.chg_1d_pct));
  }
  const delta = (x, k = 2) => el("span", { class: "chg " + (x > 0 ? "up" : x < 0 ? "down" : "") }, pct(x, k));
  const posText = (p, y) => p <= 0 ? y + " 중 최저" : p >= 100 ? y + " 중 최고" : p <= 50 ? `${y} 중 하위 ${p}%` : `${y} 중 상위 ${100 - p}%`;

  // 값 목록: 이름 | 값 (+ 값 아래 작은 설명)
  const kvAdder = (kv) => (k, v, note) => kv.append(el("div", null, el("dt", null, glue(k)), el("dd", null, v, note ? el("small", null, note) : null)));

  // ---------------------------------------------------------------- 준수지수
  // 반올림하면 경계를 넘어 보이는 값은 소수 둘째 자리까지 보여 준다 (37.46% → '37.5%'인데 25~37.5 구간이라 헷갈리지 않게)
  function ciText(d) {
    const c = d.ci, z = d.criteria.ci_zones, zi = z.filter((b) => c.value >= b).length;
    return (zi === c.zone ? nf1.format(c.value) : c.value_raw.toFixed(2)) + "%";
  }
  function renderCI(d) {
    const c = d.ci, z = d.criteria.ci_zones, names = d.criteria.ci_zone_names;
    $("ci-date").textContent = "미국 " + md(c.date) + " 종가";
    $("ci-val").textContent = ciText(d);
    clear($("ci-zone")).append(el("i", { class: "sw", style: "background:" + zoneColor(c.zone) }), c.zone_label);
    const bar = clear($("zbar")), at = zonePos(c.value_raw, z);
    bar.append(el("div", { class: "track" }, ...names.map((_, i) => el("span", { class: i === c.zone ? "on" : null, style: "background:" + zoneColor(i) }))),
      el("div", { class: "mk", style: "left:" + at + "%" }),
      el("div", { class: "ticks", "aria-hidden": "true" }, ...z.map((b, i) => el("span", { style: "left:" + ((i + 1) / names.length) * 100 + "%" }, String(b)))),
      el("div", { class: "ends", "aria-hidden": "true" }, el("span", null, "← 비싸요"), el("span", null, "50%가 적정"), el("span", null, "싸요 →")));
    bar.setAttribute("aria-label", `준수지수 ${ciText(d)}, ${c.zone_label} 구간. 7구간 중 ${c.zone + 1}번째이고 낮을수록 비싸요`);
    // 근사값 오차(최대 0.14%p)를 생각하면 경계 바로 옆에서는 공식 구간이 다를 수 있다
    const near = z.map((b, i) => ({ b, i, gap: Math.abs(c.value_raw - b) })).sort((p, q) => p.gap - q.gap)[0], edge = $("ci-edge");
    edge.hidden = near.gap > 0.3;
    if (!edge.hidden) prose(edge, `구간 경계(${near.b}%)와 ${near.gap.toFixed(2)}%p 차이예요. 근사값이라 공식 구간은 '${names[near.i === c.zone ? c.zone + 1 : c.zone - 1]}'일 수도 있어요.`);
    const add = kvAdder(clear($("ci-kv"))), nv = c.nav || {};
    add("나스닥 종합", nf0.format(c.index_close));
    add("적정가", nf0.format(c.fair), "지금 " + pct(c.premium_pct));
    if (nv.hotter) add(`${nv.hotter.name}까지`, nf0.format(nv.hotter.level), pct(nv.hotter.dist_pct));
    if (nv.cooler) add(`${nv.cooler.name}까지`, nf0.format(nv.cooler.level), pct(nv.cooler.dist_pct));
    // 2배 ETF는 지수 변화의 제곱보다 더 빠진다(변동성 손실·비용). 그래서 '넘게'로 표시
    if (nv.to_fair && nv.to_fair.index_pct < 0) add("적정가로 내려오면", `2배 ETF 약 ${Math.abs(nv.to_fair.lev2_pct)}% 넘게 손실`, "환율 영향 제외");
    const tr = clear($("ci-trend")), ag = Object.entries(c.ago || {}).reverse();
    if (ag.length) {
      const first = ag[0][1], dlt = c.value - first;
      tr.append(el("div", { class: "tr" }, ...ag.map(([k, v]) => el("span", null, k, el("b", null, nf1.format(v)))), el("span", { class: "now" }, "지금", el("b", null, ciText(d).slice(0, -1)))));
      prose(tr.appendChild(el("p", { class: "note" })), Math.abs(dlt) < 1 ? `${ag[0][0]}과 큰 차이가 없어요.` : `${ag[0][0]}보다 ${abs1(dlt)}%p ${dlt > 0 ? "올라서 싸지는" : "내려서 비싸지는"} 쪽으로 움직였어요.`);
    }
  }

  // ---------------------------------------------------------------- 웅덩이
  function renderPond(d) {
    const p = d.pond, pc = d.criteria.pond, ul = clear($("stages"));
    $("pond-date").textContent = "미국 " + md(p.date) + " 종가";
    $("pond-val").textContent = p.depth ? p.depth + "차 구간" : "신호 없음";
    $("pond-tag").textContent = "1년 고점 대비 " + pct(p.from_high_pct);
    for (const s of p.stages) {
      const leg = d.decision.legs.find((l) => l.stage === s.id), spent = !s.armed && s.last_fire, t = [];
      let title;
      if (s.id < 4) {
        title = s.trigger;
        if (spent) t.push(`${s.line} ${nf0.format(s.line_value)}, ${s.cond_now ? `지금 ${abs1(s.dist_pct)}% 아래` : "지금은 선 위"}`, `${nf0.format(s.rearm_value)} 위로 회복하면 다시 켜져요`);
        else t.push(`${s.line} ${nf0.format(s.line_value)}`, `${abs1(s.to_line_pct)}% 내려오면 신호가 와요`);
      } else {
        title = `RSI ${pc.rsi_buy} 미만`;
        t.push(`지금 RSI ${nf1.format(s.rsi)}`);
        t.push(spent ? `${pc.rsi_rearm} 위로 회복하면 다시 켜져요` : s.below_ma ? `${abs1(s.rsi - pc.rsi_buy)} 더 내려오면 신호가 와요` : `${pc.ma[2]}일선 아래에서만 켜져요`);
      }
      const state = leg ? ["buy", `${leg.day}/${leg.days}일차`] : spent ? ["used", md(s.last_fire) + " 신호"] : ["wait", "대기"];
      ul.append(el("li", { class: state[0] }, el("span", { class: "no" }, s.id + "차"), el("b", null, title),
        el("span", { class: "st" }, state[1]), el("span", { class: "n" }, ...t.map((x) => el("span", null, glue(x))))));
    }
  }

  // ---------------------------------------------------------------- 환율, 살 때 비율
  function renderFX(d) {
    const f = d.fx;
    $("fx-date").textContent = md(f.date);
    $("fx-val").textContent = nf0.format(f.usdkrw) + "원";
    clear($("fx-chg")).append("전일 대비 ", delta(f.chg_1d_pct));
    const span = f.max_1y - f.min_1y || 1, at = Math.max(0, Math.min(100, ((f.usdkrw - f.min_1y) / span) * 100)), av = ((f.mean_1y - f.min_1y) / span) * 100;
    const m = clear($("fx-meter"));
    m.append(el("div", { class: "fill", style: "width:" + at + "%" }), el("div", { class: "avg", style: "left:" + av + "%" }), el("div", { class: "pin", style: "left:" + at + "%" }));
    m.setAttribute("aria-label", `1년 범위 ${nf0.format(f.min_1y)}~${nf0.format(f.max_1y)}원 중 ${nf0.format(f.usdkrw)}원`);
    clear($("fx-meter-labels")).append(el("span", null, "최저 ", el("b", null, nf0.format(f.min_1y))), el("span", null, "1년 평균 ", el("b", null, nf0.format(f.mean_1y))), el("span", null, "최고 ", el("b", null, nf0.format(f.max_1y))));
    const add = kvAdder(clear($("fx-kv")));
    add("지금 위치", posText(f.pct_1y, "1년"), posText(f.pct_3y, "3년"));
    const H = { working: ["", "나스닥이 빠질 때 원화가 약해져서, TIGER 손실을 덜어주고 있어요."], weak: ["", "나스닥과 환율이 반대로 움직이던 관계가 약해졌어요."],
      broken: [" bad", "나스닥 하락과 원화 강세가 같이 오고 있어요. TIGER가 이중으로 손실을 볼 수 있어요."] }[f.hedge.state];
    add("자연 헤지", el("span", { class: "chip" + H[0] }, f.hedge.label));
    prose($("fx-hedge"), H[1]);
  }
  function renderSplit(d) {
    const a = account(), sp = effectiveSplit(d, a), s = clear($("split")), ul = clear($("etfs")), e = d.etf;
    $("etf-date").textContent = e.tiger.date ? md(e.tiger.date) + " 종가" : "";
    if (sp.tiger > 0) s.append(el("div", { style: `flex:${sp.tiger};background:var(--s1)` }));
    if (sp.kodex > 0) s.append(el("div", { style: `flex:${sp.kodex};background:var(--s2)` }));
    s.setAttribute("aria-label", `TIGER ${sp.tiger}%, KODEX(H) ${sp.kodex}%`);
    for (const [k, c, kind] of [["tiger", "var(--s1)", "환율에 노출"], ["kodex", "var(--s2)", "환헤지"]]) {
      const x = e[k];
      ul.append(el("li", null, el("i", { style: "background:" + c }), el("span", { class: "tx" }, el("b", null, x.short + " ", el("small", null, x.code)), el("span", { class: "n" }, kind)),
        el("span", { class: "vl" }, x.price ? el("b", null, won(x.price)) : el("b", null, "-"), x.price ? delta(x.chg_pct) : null), el("span", { class: "wt" }, sp[k] + "%")));
    }
    const c = d.fx.carry, kv = clear($("etf-kv"));
    if (c && (Date.now() - new Date(c.us_date + "T00:00:00").getTime()) / 86400000 <= 60)
      kvAdder(kv)("환헤지 비용", `연 약 ${abs1(c.kodex_vs_tiger_pp)}%p`, `KODEX(H)가 ${c.kodex_vs_tiger_pp < 0 ? "불리" : "유리"} · 금리 ${md(c.us_date)}`);
    prose($("split-why"), sp.why);
  }

  // ---------------------------------------------------------------- 차트
  const SERIES = [
    { key: "ma120", name: "120일선", color: "var(--s4)", short: "120일" },
    { key: "ma60", name: "60일선", color: "var(--s3)", short: "60일" },
    { key: "ma20", name: "20일선", color: "var(--s2)", short: "20일" },
    { key: "close", name: "나스닥100", color: "var(--s1)", short: "나스닥100" },
  ];
  // 겹치는 라벨을 무리 지어 원래 위치의 평균 근처에 gap 간격으로 늘어놓는다
  function spread(items, gap, top, bottom) {
    items.sort((a, b) => a.y0 - b.y0);
    const place = (k) => { const h = (k.items.length - 1) * gap; k.start = Math.max(top, Math.min(bottom - h, k.mean - h / 2)); return k; };
    const cl = items.map((it) => place({ items: [it], mean: it.y0 }));
    for (let i = 1; i < cl.length; ) {
      const a = cl[i - 1], b = cl[i];
      if (a.start + a.items.length * gap > b.start) {
        const its = a.items.concat(b.items);
        cl.splice(i - 1, 2, place({ items: its, mean: its.reduce((t, v) => t + v.y0, 0) / its.length }));
        i = Math.max(1, i - 1);
      } else i++;
    }
    for (const k of cl) k.items.forEach((it, j) => (it.yy = k.start + j * gap));
    return items;
  }
  function niceStep(span, n) {
    const raw = span / n, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
    return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p;
  }
  let chartObs = null, fitChart = () => {};      // fitChart: 폭이 달라졌으면 다시 그린다 (숨겨져 있던 탭을 열 때도)
  function renderChart(d) {
    const c = d.pond.chart, host = $("chart"), lg = clear($("chart-legend")), N = c.dates.length;
    for (const s of [...SERIES].reverse()) lg.append(el("span", null, el("i", { style: "background:" + s.color }), s.name));
    let idx = N - 1;

    function draw() {
      clear(host);
      if (!host.clientWidth) return;      // 다른 탭을 보는 중: 보일 때 그린다
      const W = Math.max(260, host.clientWidth), H = W < 520 ? 230 : 300;
      const M = { t: 18, r: 10, b: 28, l: 44 };
      const vals = [];
      for (const s of SERIES) for (const v of c[s.key]) if (v != null) vals.push(v);
      let lo = Math.min(...vals), hi = Math.max(...vals);
      const pad = (hi - lo) * 0.06; lo -= pad; hi += pad;
      const step = niceStep(hi - lo, 4);
      const y = (v) => M.t + (1 - (v - lo) / (hi - lo)) * (H - M.t - M.b);
      // 끝 라벨: 좁은 화면은 범례만, 넓은 화면은 겹치지 않게 위아래로 밀어 배치
      const ends = W < 520 ? [] : spread(SERIES.map((s) => ({ s, y0: y(c[s.key][N - 1]) })), 16, M.t, H - M.b);
      if (ends.length) M.r = 74;
      const x = (i) => M.l + (i / (N - 1)) * (W - M.l - M.r);
      const svg = sv("svg", { viewBox: `0 0 ${W} ${H}`, height: H, role: "img", tabindex: "0",
        "aria-label": `나스닥100 최근 6개월. 마지막 ${nf0.format(c.close[N - 1])}, 20일선 ${nf0.format(c.ma20[N - 1])}, 60일선 ${nf0.format(c.ma60[N - 1])}, 120일선 ${nf0.format(c.ma120[N - 1])}` });
      for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) {
        svg.append(sv("line", { x1: M.l, x2: W - M.r, y1: y(v), y2: y(v), stroke: "var(--grid)", "stroke-width": 1 }));
        const t = sv("text", { x: M.l - 8, y: y(v) + 4, "text-anchor": "end", "font-size": 12, fill: "var(--ink-3)" });
        t.textContent = v >= 10000 ? (v / 1000).toFixed(v % 1000 ? 1 : 0) + "K" : nf0.format(v);
        svg.append(t);
      }
      let prevM = null, lastX = -1e9;
      c.dates.forEach((s, i) => {
        const mth = +s.slice(5, 7);
        if (prevM !== null && mth !== prevM && x(i) - lastX > 34) {
          const t = sv("text", { x: x(i), y: H - 8, "text-anchor": "middle", "font-size": 12, fill: "var(--ink-3)" });
          t.textContent = mth + "월"; svg.append(t); lastX = x(i);
        }
        prevM = mth;
      });
      for (const s of SERIES) {
        let dstr = "", pen = false;
        c[s.key].forEach((v, i) => { if (v == null) { pen = false; return; } dstr += (pen ? "L" : "M") + x(i).toFixed(1) + "," + y(v).toFixed(1); pen = true; });
        svg.append(sv("path", { d: dstr, fill: "none", stroke: s.color, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }));
      }
      for (const e of ends) {
        const t = sv("text", { x: W - M.r + 8, y: e.yy + 4, "font-size": 12, fill: "var(--ink-2)" });
        if (Math.abs(e.yy - e.y0) > 2) svg.append(sv("line", { x1: W - M.r + 2, x2: W - M.r + 6, y1: e.y0, y2: e.yy, stroke: "var(--axis)", "stroke-width": 1 }));
        t.textContent = e.s.short; svg.append(t);
      }
      // 신호 표시
      const byDate = {};
      for (const f of c.fires) (byDate[f.date] = byDate[f.date] || []).push(f.stage);
      let lastUp = -1e9, lastDn = -1e9;
      for (const [dt, st] of Object.entries(byDate)) {
        const i = c.dates.indexOf(dt); if (i < 0) continue;
        const cx = x(i), cy = y(c.close[i]);
        svg.append(sv("circle", { cx, cy, r: 4.5, fill: "var(--ink)", stroke: "var(--card)", "stroke-width": 2 }));
        const up = cx - lastUp >= 20, dn = !up && cx - lastDn >= 20;
        if (!up && !dn) continue;
        const t = sv("text", { x: cx, y: up ? cy - 11 : cy + 21, "text-anchor": "middle", "font-size": 12, "font-weight": 700, fill: "var(--ink)", class: "halo" });
        t.textContent = st.sort().join("·"); svg.append(t);
        if (up) lastUp = cx; else lastDn = cx;
      }
      // 손가락·마우스·화살표로 값 읽기
      const cross = sv("line", { y1: M.t, y2: H - M.b, stroke: "var(--axis)", "stroke-width": 1, visibility: "hidden" });
      const dot = sv("circle", { r: 4.5, fill: "var(--s1)", stroke: "var(--card)", "stroke-width": 2, visibility: "hidden" });
      const hit = sv("rect", { x: M.l, y: 0, width: W - M.l - M.r, height: H, fill: "transparent" });
      svg.append(cross, dot, hit);
      const tip = el("div", { class: "tip" });
      host.append(svg, tip);
      function show(i) {
        idx = Math.max(0, Math.min(N - 1, i));
        const cx = x(idx);
        for (const k of ["x1", "x2"]) cross.setAttribute(k, cx);
        cross.setAttribute("visibility", "visible");
        dot.setAttribute("cx", cx); dot.setAttribute("cy", y(c.close[idx])); dot.setAttribute("visibility", "visible");
        clear(tip).append(el("div", { class: "h" }, mdw(c.dates[idx])));
        for (const s of [...SERIES].reverse()) {
          const v = c[s.key][idx];
          tip.append(el("div", { class: "r" }, el("i", { style: "background:" + s.color }), el("span", null, s.name), el("b", null, v == null ? "-" : nf0.format(v))));
        }
        const f = byDate[c.dates[idx]];
        if (f) tip.append(el("div", { class: "h sig" }, f.sort().join("·") + "차 신호"));
        tip.style.display = "block";
        const tw = tip.offsetWidth;
        tip.style.left = Math.max(0, cx + 12 + tw > W ? cx - tw - 12 : cx + 12) + "px";
        tip.style.top = M.t + "px";
      }
      function hide() { cross.setAttribute("visibility", "hidden"); dot.setAttribute("visibility", "hidden"); tip.style.display = "none"; }
      const pick = (ev) => { const r = svg.getBoundingClientRect(), px = ((ev.clientX - r.left) / r.width) * W; show(Math.round(((px - M.l) / (W - M.l - M.r)) * (N - 1))); };
      hit.addEventListener("pointermove", pick);
      hit.addEventListener("pointerdown", pick);
      hit.addEventListener("pointerleave", hide);
      svg.addEventListener("focus", () => show(idx));
      svg.addEventListener("blur", hide);
      svg.addEventListener("keydown", (ev) => {
        if (ev.key === "ArrowLeft") { show(idx - 1); ev.preventDefault(); }
        if (ev.key === "ArrowRight") { show(idx + 1); ev.preventDefault(); }
      });
    }
    draw();
    let wPrev = host.clientWidth;
    fitChart = () => { if (host.clientWidth !== wPrev) { wPrev = host.clientWidth; draw(); } };
    if (chartObs) chartObs.disconnect();
    if ("ResizeObserver" in window) { chartObs = new ResizeObserver(() => fitChart()); chartObs.observe(host); }

    // 표로 보기 (주 단위 + 신호)
    const fires = {}, rows = [], body = el("tbody");
    for (const f of c.fires) (fires[f.date] = fires[f.date] || []).push(f.stage);
    for (let i = N - 1; i >= 0; i -= 5) rows.push(i);
    for (const f of Object.keys(fires)) { const i = c.dates.indexOf(f); if (i >= 0 && !rows.includes(i)) rows.push(i); }
    rows.sort((p, q) => q - p);
    for (const i of rows) body.append(el("tr", null, el("td", null, c.dates[i].slice(2).replace(/-/g, ".")),
      ...["close", "ma20", "ma60", "ma120"].map((k) => el("td", null, c[k][i] == null ? "-" : nf0.format(c[k][i]))),
      el("td", null, fires[c.dates[i]] ? fires[c.dates[i]].sort().join("·") + "차" : "")));
    clear($("chart-table")).append(el("table", { class: "plain" }, el("thead", null, el("tr", null, ...["날짜", "나스닥100", "20일선", "60일선", "120일선", "신호"].map((h) => el("th", null, h)))), body));
  }

  // ---------------------------------------------------------------- 내 계좌
  let acctWired = false;
  function renderAccount(d) {
    const a = account();
    for (const [k, id] of Object.entries({ cash: "in-cash", tiger: "in-tiger", kodex: "in-kodex" })) {
      const inp = $(id);
      if (document.activeElement !== inp) inp.value = a[k] ? nf0.format(a[k]) : "";
      if (acctWired) continue;
      inp.addEventListener("input", () => {
        const v = +(inp.value.replace(/[^0-9]/g, "") || 0);
        inp.value = v ? nf0.format(v) : "";
        const cur = account(); cur[k] = v; store.set("nd2x.acct", cur);
        renderAccountOut(D); renderHero(D); renderSplit(D);
      });
    }
    if (!acctWired && !canSave) prose($("acct-save"), "미리보기라서 저장되지 않아요. 배포된 페이지에서는 브라우저에 저장돼요.");
    acctWired = true;
    renderAccountOut(d);
  }
  function renderAccountOut(d) {
    const a = account(), out = clear($("acct-out")), tw = tigerWeight(d, a);
    out.hidden = !tw && !a.cash;
    if (out.hidden) return;
    if (tw) {
      const [lo, hi] = d.fx.band, ok = tw.w >= lo && tw.w <= hi;
      out.append(el("div", { class: "tot" }, el("span", null, "내 ETF"), el("b", null, won(tw.vt + tw.vk))));
      // 막대: 파랑 TIGER, 주황 KODEX(H). 괄호 모양 눈금이 맞춰야 할 범위(40~60%)
      out.append(el("div", { class: "band", role: "img", "aria-label": `TIGER 비중 ${tw.w.toFixed(1)}%, 기준 범위 ${lo}~${hi}%` },
        el("div", { class: "bar" }, el("span", { style: `flex:${tw.w};background:var(--s1)` }), el("span", { style: `flex:${100 - tw.w};background:var(--s2)` })),
        el("div", { class: "ok", style: `left:${lo}%;width:${hi - lo}%` }), el("div", { class: "lb", "aria-hidden": "true" }, el("span", { style: `left:${lo}%` }, lo), el("span", { style: `left:${hi}%` }, hi))));
      const kv = el("dl", { class: "kv" }), add = kvAdder(kv);
      add("TIGER", won(tw.vt), tw.w.toFixed(1) + "%");
      add("KODEX(H)", won(tw.vk), (100 - tw.w).toFixed(1) + "%");
      if (a.cash) add("대기 현금", won(a.cash), `전체의 ${((a.cash / (tw.vt + tw.vk + a.cash)) * 100).toFixed(0)}%`);
      out.append(kv);
      prose(out.appendChild(el("p", { class: "note" + (ok ? "" : " bad") })), ok ? `TIGER 비중이 기준 범위(${lo}~${hi}%) 안에 있어요.` : effectiveSplit(d, a).why);
    }
  }

  // ---------------------------------------------------------------- 판단 기준
  function renderRules(d) {
    const z = d.criteria.ci_zones, names = d.criteria.ci_zone_names, P = d.criteria.plan, pc = d.criteria.pond, lv = d.ci.levels, b = [null, ...z, null];
    // 근사값으로 1980년부터 다시 계산해 확인한 시기
    const MEAN = ["1999~2000년 닷컴 버블", "1997년 하반기~98년, 2021년 11월, 2025년 10월~2026년 10월의 대부분", "2021년, 2024년, 2025년의 대부분", "2018년, 2020년, 2022~23년",
      "2004~07년, 2014~15년, 2017년, 2022년 말 바닥", "2002년 7월~2003년 5월, 2008년, 2010~13년, 2016년, 2020년 3월 며칠", "2008년 10월~2009년 8월"];
    const name = (i) => el("td", null, el("i", { class: "sw", style: "background:" + zoneColor(i) }), names[i], i === d.ci.zone ? el("span", { class: "here" }, "지금") : null);
    const cur = (i) => (i === d.ci.zone ? { class: "cur" } : null);
    const t1 = clear($("t-ci").tBodies[0]);
    names.forEach((nm, i) => {
      const lo = b[i], hi = b[i + 1], pTop = lo == null ? null : lv[String(lo)], pBot = hi == null ? null : lv[String(hi)];   // 준수지수가 낮을수록 가격이 높다
      t1.append(el("tr", cur(i), name(i), el("td", null, lo == null ? `${hi}% 미만` : hi == null ? `${lo}% 이상` : `${lo}~${hi}%`),
        el("td", null, pTop == null ? `${nf0.format(pBot)} 위` : pBot == null ? `${nf0.format(pTop)} 아래` : `${nf0.format(pBot)}~${nf0.format(pTop)}`), el("td", null, glue(MEAN[i]))));
    });
    const cell = (f) => (f <= 0 ? "안 사요" : f >= 1 ? "전부" : Math.round(f * 100) + "%");
    const DCA = { hold: "모으기", half: "절반 사기", buy: "바로 사기" }, t3 = clear($("t-mx").tBodies[0]);
    P.forEach((r, i) => t3.append(el("tr", cur(i), name(i), el("td", null, glue(DCA[r.dca])), ...[1, 2, 3, 4].map((k) => el("td", null, glue(cell(r.stages[String(k)])))),
      el("td", null, r.review_holdings ? "보유 비중 점검(선택)" : r.deploy >= 1 ? "대기 현금 바로 전부" : r.deploy > 0 ? `적립일마다 대기 현금 ${Math.round(r.deploy * 100)}%` : ""))));
    const t2 = clear($("t-pond").tBodies[0]), ma = pc.ma, dy = (n) => (n > 1 ? n + "일" : "한 번에");
    [1, 2, 3].map((k) => [`${k}차`, `${ma[k - 1]}일선 터치`, dy(pc.days[k]), `${ma[k - 1]}일선보다 ${pc.rearm_pct}% 위로 회복`])
      .concat([["4차", `${ma[2]}일선 아래에서 RSI ${pc.rsi_buy} 미만`, dy(pc.days[4]), `RSI ${pc.rsi_rearm} 위로 회복`]])
      .forEach((r) => t2.append(el("tr", null, ...r.map((v) => el("td", null, glue(v))))));
    // 좁은 화면에서는 줄마다 카드로 쌓으므로 칸마다 제목을 붙여 둔다
    for (const id of ["t-ci", "t-mx", "t-pond"]) {
      const heads = [...$(id).tHead.rows[0].cells].map((th) => th.textContent.trim());
      for (const tr of $(id).tBodies[0].rows) [...tr.cells].forEach((td, i) => { td.setAttribute("data-label", heads[i]); if (!td.textContent) td.className = "none"; });
    }
    const bullets = (id, list) => { const ul = clear($(id)); for (const t of list) ul.append(prose(el("li"), t)); };
    bullets("pond-notes", ["나스닥100 종가로 판단하고, 다음 한국 장부터 사요.", "나눠 사기 시작하면|중간에 선 위로 회복해도 끝까지 이어서 사요.", "나눠 사는 날은 한국 장이 열리는 날로 세요. 미국이 쉬어서 새 종가가 없는 다음 날은 건너뛰어요.",
      "공개된 2차 자료를 바탕으로 한 해석이에요. 원 저자의 세부 기준과 다를 수 있어요."]);
    const fx = d.criteria.fx;
    bullets("t-etf", [
      `기본은 TIGER ${fx.base_tiger} : KODEX(H) ${100 - fx.base_tiger}이에요. 환율 영향이 1배가 되어서, 미국 QLD를 원화로 산 것과 비슷해요.`,
      `환율이 아주 높으면 ${fx.tilt_when_high} : ${100 - fx.tilt_when_high}로 환헤지형을 더 사요. 1년 평균보다 ${fx.z}표준편차 넘게 높고, 3년 중 상위 ${100 - fx.pct_high}%에 들 때예요.`,
      `환율이 아주 낮으면 ${fx.tilt_when_low} : ${100 - fx.tilt_when_low}로 TIGER를 더 사요. 나스닥 하락과 원화 강세가 같이 오는 때(자연 헤지 붕괴)에는 기본 비율을 지켜요.`,
      `갖고 있는 TIGER 비중이 ${fx.band[0]}~${fx.band[1]}%를 벗어나면, 팔지 말고 새로 살 때만 맞춰요.`,
      "환율 때문에 매수를 미루지 않아요. 언제 살지는 지수가, 무엇을 살지는 환율이 정해요.",
    ]);
    bullets("principles", [
      "기본은 팔지 않고 보유해요. 초고위험 구간에서만 2배 ETF 비중을 점검해요(선택).",
      "준수지수는 \"오늘 사야 할까, 팔아야 할까\"가 아니라|\"오늘 움직일 이유가 있는가\"를 묻는 도구예요(준수성가).",
      "신호는 미국 장 마감 값으로 판단하고, 다음 한국 장에서 지정가로 사요.",
      "지표는 미국 지수로만 계산해요. 국내 ETF 차트에는 환율이 섞여서 신호가 틀어져요.",
      "2배 ETF는 크게 빠질 수 있어요. 2000년대 초를 시뮬레이션하면|98%까지 빠졌어요. 감당할 수 있는 만큼만 넣으세요.",
      "이 규칙이 수익을 크게 늘려 주지는 않아요. 1991년부터 시뮬레이션하면|최종 금액이 매달 전액 적립과 거의 같았고,|과열 구간에서 목돈을 덜 잃는 효과가 있었어요.",
    ]);
  }

  function renderFoot(d) {
    const cal = d.ci.calibration, f = clear($("foot")), last = (cal.check || [])[(cal.check || []).length - 1];
    for (const t of [
      ["준수지수는 준수성가의 공개값으로 역산한 비공식 근사값이에요. 공식값과 다를 수 있어요.", cal.n_used ? `2023년 6월 이후 공식값 ${cal.n_used}개와 비교하면 평균 ${cal.mean_abs_err}%p, 최대 ${cal.max_abs_err}%p 차이예요.` : "",
        last ? `마지막으로 맞춰 본 공식값은 ${last.date.replace(/-/g, ".")}의 ${last.official}%예요(근사값 ${nf1.format(last.model)}%).` : ""],
      [`자료는 ${d.sources.ci}, ${d.sources.pond}, ${d.sources.fx}, ${d.sources.rates}, ${d.sources.etf}예요.`, "평일 하루 7번, 미국과 한국 장 마감 뒤와 환율이 바뀌는 때에 자동으로 계산해요."],
      ["투자 권유가 아니에요. 판단과 책임은 본인에게 있어요."],
    ]) f.append(prose(el("p"), t));
  }

  // ---------------------------------------------------------------- 전체 그리기
  let D = null;
  function renderAll(d) {
    D = d;
    for (const s of d.pond.stages) if (s.to_line_pct == null && s.line_value) s.to_line_pct = (s.line_value / d.pond.close - 1) * 100;   // 예전 형식의 결과
    $("layout").hidden = false;
    renderStamp(d); renderCI(d); renderPond(d); renderFX(d); renderSplit(d); renderChart(d); renderRules(d); renderFoot(d); renderGlance(d);
    renderAccount(d); renderHero(d);
  }
  const newer = (a, b) => !b || (a && a.generated_utc > b.generated_utc);
  function remember(d) { try { localStorage.setItem("nd2x.cache", JSON.stringify(d)); } catch (e) { /* 저장 공간 없음: 무시 */ } }
  function cached() { try { return JSON.parse(localStorage.getItem("nd2x.cache") || "null"); } catch (e) { return null; } }

  // ---------------------------------------------------------------- 화면 이동
  // 좁은 화면: 아래 탭으로 한 화면씩. 넓은 화면(1000px~): 모두 보이고 위쪽 메뉴는 그 자리로 스크롤
  const wide = window.matchMedia("(min-width: 1000px)");
  const mark = (v) => { for (const a of $("tabs").children) { if (a.dataset.go === v) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); } };
  function go(hash) {
    const t = hash.length > 1 ? $(hash.slice(1)) : null, sec = t && t.closest("[data-tab]"), v = sec ? sec.dataset.tab.split(" ")[0] : "today";
    document.body.dataset.view = v;
    fitChart();
    if (wide.matches) { if (t) window.scrollTo({ top: v === "today" || v === "account" ? 0 : t.getBoundingClientRect().top + window.scrollY - 84 }); }
    else if (t && t !== sec) window.scrollTo({ top: t.getBoundingClientRect().top + window.scrollY - 64 });
    else window.scrollTo({ top: 0 });
    mark(v);
  }
  function openAccount() { go("#account"); $("in-cash").focus({ preventScroll: true }); }
  function spy() {      // 넓은 화면: 스크롤 위치에 맞춰 메뉴 표시
    if (!wide.matches) return;
    let v = "today";
    for (const id of ["signals", "rules"]) if ($(id).getBoundingClientRect().top < 200) v = id;
    if (window.innerHeight + window.scrollY > document.documentElement.scrollHeight - 4 && window.scrollY > 200) v = "rules";
    mark(v);
  }
  function placeSide() {   // 옆 칸이 화면보다 길면 끝까지 보인 뒤에 붙는다
    const s = $("side");
    s.style.top = wide.matches ? Math.min(84, window.innerHeight - s.offsetHeight - 24) + "px" : "";
  }
  function wireNav() {
    window.addEventListener("hashchange", () => go(location.hash));
    document.addEventListener("click", (ev) => {     // 같은 탭을 다시 누르면 맨 위로
      const a = ev.target.closest && ev.target.closest('a[href^="#"]');
      if (!a) return;
      if (a.getAttribute("href") === location.hash) { ev.preventDefault(); go(location.hash); }
      if (wide.matches && a.dataset.go === "account") setTimeout(() => $("in-cash").focus({ preventScroll: true }), 0);
    });
    let tick = false;
    window.addEventListener("scroll", () => { if (!tick) { tick = true; requestAnimationFrame(() => { tick = false; spy(); }); } }, { passive: true });
    window.addEventListener("resize", placeSide);
    if ("ResizeObserver" in window) new ResizeObserver(placeSide).observe($("side"));
    const onWide = () => { placeSide(); if (wide.matches) spy(); else mark(document.body.dataset.view); };
    if (wide.addEventListener) wide.addEventListener("change", onWide);
    if (location.hash) go(location.hash);
    placeSide();
  }

  // ---------------------------------------------------------------- 자동 계산 일정 (워크플로의 cron, UTC)
  function cronSet(f, lo, hi) {
    const out = new Set();
    for (const part of String(f).split(",")) {
      const [rng, st] = part.split("/"), step = st ? +st : 1;
      let a = lo, b = hi;
      if (rng !== "*") { const [x, y] = rng.split("-"); a = +x; b = y !== undefined ? +y : (st ? hi : +x); }
      for (let v = a; v <= b; v += step) out.add(v === 7 && hi === 7 ? 0 : v);
    }
    return out;
  }
  function parseCron(e) {
    const f = String(e).trim().split(/\s+/);
    if (f.length !== 5) return null;
    return { mi: cronSet(f[0], 0, 59), ho: cronSet(f[1], 0, 23), dom: f[2] === "*" ? null : cronSet(f[2], 1, 31),
      mon: f[3] === "*" ? null : cronSet(f[3], 1, 12), dow: f[4] === "*" ? null : cronSet(f[4], 0, 7) };
  }
  const cronHit = (c, t) => c.mi.has(t.getUTCMinutes()) && c.ho.has(t.getUTCHours()) && (!c.dom || c.dom.has(t.getUTCDate())) &&
    (!c.mon || c.mon.has(t.getUTCMonth() + 1)) && (!c.dow || c.dow.has(t.getUTCDay()));
  // dir = +1: 지금 뒤 첫 예약 시각, -1: 지금 앞 마지막 예약 시각 (최대 8일 안에서)
  function cronScan(list, from, dir) {
    const cs = (list || []).map(parseCron).filter(Boolean);
    if (!cs.length) return null;
    let t = Math.floor(from.getTime() / 60000) * 60000 + (dir > 0 ? 60000 : 0);
    for (let i = 0; i < 8 * 1440; i++, t += dir * 60000) { const d = new Date(t); if (cs.some((c) => cronHit(c, d))) return d; }
    return null;
  }
  // 한국 시간 표시: 오늘이면 "09:35", 아니면 "12/18 05:35"
  function kstLabel(t) {
    const k = kst(t.getTime()), n = kst();
    const hm = String(k.getUTCHours()).padStart(2, "0") + ":" + String(k.getUTCMinutes()).padStart(2, "0");
    return k.toISOString().slice(0, 10) === n.toISOString().slice(0, 10) ? hm : (k.getUTCMonth() + 1) + "/" + k.getUTCDate() + " " + hm;
  }
  const nextRun = (d) => cronScan(d && d.schedule_utc, new Date(), +1);
  const prevRun = (d) => cronScan(d && d.schedule_utc, new Date(), -1);

  // ---------------------------------------------------------------- 새로고침 (토큰 없음)
  // 계산은 GitHub Actions가 평일 하루 7번 자동으로 하고(장 마감 값이 바뀌는 때에 맞춤), 결과를 이 페이지에 배포한다.
  // 새로고침은 방금 배포된 최신 결과를 바로 불러오고, GitHub에서 계산 중이면 끝날 때까지 지켜보다가 화면을 바꾼다.
  // 시세 사이트(Yahoo)는 다른 사이트의 브라우저 요청을 막기 때문에, 페이지가 직접 시세를 받아 계산할 수는 없다.
  const GH = "https://api.github.com";
  const WF = "update-data.yml";
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  function repoOf(d) {
    if (d && d.repo) return d.repo;
    const m = location.hostname.match(/^([^.]+)\.github\.io$/i), seg = location.pathname.split("/").filter(Boolean)[0];
    return m && seg ? m[1] + "/" + seg : null;
  }
  const actionsUrl = (repo) => `https://github.com/${repo}/actions/workflows/${WF}`;
  // links: [{text, href, onClick}]
  function status(text, kind, links) {
    const s = clear($("rstatus"));
    s.className = "rstatus" + (kind ? " " + kind : "");
    if (!text) return;
    prose(s, text);
    for (const l of links || []) {
      const a = el("a", { href: l.href || "#", target: l.href ? "_blank" : null, rel: l.href ? "noopener" : null }, l.text);
      if (l.onClick) a.addEventListener("click", (ev) => { if (!l.href) ev.preventDefault(); l.onClick(); });
      s.append(a, " ");
    }
  }
  async function fromPages() {
    const r = await fetch("data/latest.json?t=" + Date.now(), { cache: "no-store" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return r.json();
  }
  // 공개 저장소라 토큰 없이 읽을 수 있다 (IP당 시간당 60회 한도 → 꼭 필요할 때만 부른다)
  async function ghPublic(path) {
    const r = await fetch(GH + path, { cache: "no-store", headers: { Accept: "application/vnd.github+json" } });
    if (!r.ok) throw new Error("GitHub HTTP " + r.status);
    return r.json();
  }
  const recentRuns = async (repo) => ((await ghPublic(`/repos/${repo}/actions/workflows/${WF}/runs?per_page=5`)).workflow_runs || []);
  function apply(nd) {
    if (newer(nd, D)) { remember(nd); renderAll(nd); return true; }
    return false;
  }
  const when = (d) => md(d.generated_kst.slice(0, 10)) + " " + d.generated_kst.slice(11);
  let busy = false, lastCheck = Date.now();
  function setBusy(b) {
    busy = b;
    const btn = $("btn-refresh");
    btn.disabled = b; btn.classList.toggle("spin", b);
  }
  const nowLink = (repo) => repo ? [{ text: "GitHub에서 지금 계산", href: actionsUrl(repo), onClick: () => watchForNew(repo) }] : [];
  const logLink = (href) => ({ text: "실행 기록 보기", href });

  // 지금 화면 데이터가 최신인지 짧게 알려 준다
  function summary(changed) {
    const repo = repoOf(D), prev = prevRun(D), next = nextRun(D), gen = new Date(D.generated_utc);
    if (prev && gen < prev) {
      // GitHub 예약 실행은 보통 30분~1시간 반 늦게 시작한다(실측 24~82분). 2시간이 지나도 없으면 실패나 누락으로 본다
      const late = (Date.now() - prev.getTime()) / 60000;
      if (late > 120) return status(`${kstLabel(prev)}에 예정된 자동 계산이 2시간 넘게 반영되지 않았어요. GitHub이 늦거나 시세를 받지 못했을 수 있어요.`, "warn",
        repo ? [logLink(actionsUrl(repo)), ...nowLink(repo)] : []);
      return status(`${changed ? "새 결과로 바꿨어요." : "지금 나와 있는 가장 최근 결과예요."} ${kstLabel(prev)} 계산은 아직이에요. GitHub이 보통 30분~1시간 반 늦게 시작해요.`, "ok", nowLink(repo));
    }
    status(`${changed ? "새 결과로 바꿨어요." : "이미 최신 결과예요."}` + (next ? ` 다음 자동 계산은 ${kstLabel(next)} 이후예요.` : ""), "ok", nowLink(repo));
  }

  // GitHub에서 돌고 있는 계산이 끝날 때까지 지켜보다가 새 결과를 불러온다
  async function watchRun(repo, run) {
    const t0 = Date.now(), before = D.generated_utc, sec = () => Math.round((Date.now() - t0) / 1000);
    let apiOk = true;
    while (Date.now() - t0 < 8 * 60000) {
      if (apiOk && run.status === "completed") break;
      status((!apiOk || run.status === "in_progress" ? "GitHub에서 최신 데이터로 계산하고 있어요" : "GitHub 계산 순서를 기다리고 있어요") +
        `(${sec()}초). 끝나면 자동으로 바뀌어요. 보통 1~3분 걸려요.`, null, [{ text: "진행 상황", href: run.html_url }]);
      await sleep(10000);
      if (apiOk) { try { run = await ghPublic(`/repos/${repo}/actions/runs/${run.id}`); } catch (e) { apiOk = false; } }
      if (!apiOk) { try { if (apply(await fromPages())) break; } catch (e) { /* 다음에 다시 */ } }   // 한도 초과 등: 결과 파일만 확인
    }
    // 배포 직후에는 페이지가 잠깐 이전 파일을 줄 수 있어 몇 번 더 확인한다
    for (let i = 0; i < 4 && D.generated_utc === before; i++) {
      try { if (apply(await fromPages())) break; } catch (e) { /* 다시 */ }
      await sleep(5000);
    }
    lastCheck = Date.now();
    const done = apiOk ? run.status === "completed" : true;
    if (D.generated_utc !== before) return status("새로 계산한 결과로 바꿨어요.", "ok");
    if (!done) return status("계산이 아직 끝나지 않았어요. 잠시 뒤 다시 눌러 주세요.", "warn", [{ text: "진행 상황", href: run.html_url }]);
    if (run.conclusion && run.conclusion !== "success") return status("GitHub 계산이 실패했어요. 화면은 지난 결과 그대로예요.", "err", [logLink(run.html_url)]);
    status("계산은 끝났지만 새 결과가 아직 없어요. 1~2분 뒤 다시 눌러 주세요.", "warn", [logLink(run.html_url)]);
  }

  async function refresh() {
    if (busy) return;
    setBusy(true);
    try {
      status("최신 결과를 확인하고 있어요…");
      const changed = apply(await fromPages());
      lastCheck = Date.now();
      const repo = repoOf(D);
      let run = null;
      if (repo) { try { run = (await recentRuns(repo)).find((x) => x.status !== "completed") || null; } catch (e) { /* 확인 못 하면 일정만 안내 */ } }
      if (run) await watchRun(repo, run);
      else summary(changed);
    } catch (e) {
      status(location.protocol === "file:" ? "미리보기 파일에서는 새로고침이 동작하지 않아요. 배포된 페이지에서 눌러 주세요."
        : e instanceof TypeError ? "서버에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요."
        : `최신 결과를 불러오지 못했어요(${e.message || e}).`, "err");
    } finally {
      setBusy(false);
    }
  }

  // 'GitHub에서 지금 계산'을 누른 뒤: 새 실행이 시작되면 끝날 때까지 지켜본다 (GitHub 로그인 후 Run workflow 필요)
  async function watchForNew(repo) {
    if (busy) return;
    setBusy(true);
    const t0 = Date.now();
    try {
      status("열린 GitHub 화면에서 'Run workflow'를 눌러 주세요. 계산이 시작되면 끝날 때까지 지켜보다가 자동으로 바꿔요.");
      let run = null;
      while (!run && Date.now() - t0 < 10 * 60000) {
        await sleep(20000);
        try { run = (await recentRuns(repo)).find((x) => new Date(x.created_at).getTime() >= t0 - 60000) || null; }
        catch (e) { status("GitHub 상태를 확인하지 못했어요(조회 한도). 계산이 끝난 뒤 새로고침을 눌러 주세요.", "warn"); return; }
      }
      if (!run) { status("새 계산이 시작되지 않았어요. GitHub에서 Run workflow를 눌렀는지 확인해 주세요.", "warn", nowLink(repo)); return; }
      await watchRun(repo, run);
    } finally {
      setBusy(false);
    }
  }

  // 열어 둔 동안: 화면으로 돌아오거나 5분마다 새 결과가 있는지 조용히 확인한다 (GitHub 조회 한도는 쓰지 않음)
  async function autoCheck() {
    if (busy || document.hidden || !D || window.__DASH_DATA__ || Date.now() - lastCheck < 4 * 60000) return;
    lastCheck = Date.now();
    try { if (apply(await fromPages())) status("새 결과가 나와서 자동으로 바꿨어요.", "ok"); else { renderStamp(D); renderHero(D); } }
    catch (e) { /* 조용히 무시 */ }
  }

  // ---------------------------------------------------------------- 시작
  async function main() {
    for (const n of document.querySelectorAll("[data-prose]")) prose(n, n.textContent);
    $("btn-refresh").addEventListener("click", () => {      // 안내와 새 기준 시각이 보이도록 맨 위로
      window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      refresh();
    });
    let d = window.__DASH_DATA__ || null, offline = false;
    if (!d) {
      try { d = await fromPages(); remember(d); }
      catch (e) { d = cached(); offline = true; if (!d) { prose($("stamp"), "데이터를 불러오지 못했어요. 잠시 뒤 새로고침을 눌러 주세요."); return; } }
    }
    renderAll(d);
    wireNav();
    document.addEventListener("visibilitychange", autoCheck);
    setInterval(autoCheck, 5 * 60000);
    if (offline) status("인터넷에 연결되지 않아서 마지막으로 받은 결과를 보여 드려요.", "warn");
    try { localStorage.removeItem("nd2x.gh"); } catch (e) { /* 예전 토큰 기능의 흔적 정리 */ }
  }
  main();
})();
