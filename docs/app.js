/* 나스닥 2배 투자 대시보드 - 화면 */
(function () {
  "use strict";

  // ---------------------------------------------------------------- 유틸
  const $ = (id) => document.getElementById(id);
  const WD = ["일", "월", "화", "수", "목", "금", "토"];
  const nf0 = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 0 });
  const nf1 = new Intl.NumberFormat("ko-KR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const won = (x) => nf0.format(Math.round(x)) + "원";
  const pct = (x, k = 1) => (x > 0 ? "+" : x < 0 ? "−" : "") + Math.abs(x).toFixed(k) + "%";
  const md = (s) => { if (!s) return "-"; const p = s.split("-"); return +p[1] + "/" + +p[2]; };
  const mdw = (s) => { if (!s) return "-"; const d = new Date(s + "T00:00:00"); return md(s) + "(" + WD[d.getDay()] + ")"; };
  const fracText = (stage, f) => {
    const base = stage >= 3 ? "남은 대기 현금" : "대기 현금";
    return f >= 1 ? base + " 전부" : base + "의 " + Math.round(f * 100) + "%";
  };
  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (k === "class") e.className = v; else if (k === "style") e.style.cssText = v; else e.setAttribute(k, v);
    }
    for (const k of kids) if (k != null) e.append(k.nodeType ? k : document.createTextNode(String(k)));
    return e;
  }
  const clear = (n) => { while (n.firstChild) n.removeChild(n.firstChild); return n; };

  // 저장소 (미리보기처럼 막힌 환경에서도 동작)
  const mem = {};
  let canSave = true;
  try { localStorage.setItem("nd2x.t", "1"); localStorage.removeItem("nd2x.t"); } catch (e) { canSave = false; }
  const store = {
    get(k, d) { try { const v = canSave ? localStorage.getItem(k) : mem[k]; return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { const s = JSON.stringify(v); try { if (canSave) localStorage.setItem(k, s); else mem[k] = s; } catch (e) { mem[k] = s; } },
  };

  // 공식 7구간: 0 초고위험 … 6 초저평가. 색은 빨강 3단계 · 회색 · 파랑 3단계
  const zoneColor = (i) => `var(--z${i + 1})`;
  function zonePos(v, z) {          // 7칸을 같은 너비로 그리고, 칸 안에서는 비례
    const b = [0, ...z, 100], k = b.length - 1;
    let i = 0;
    while (i < k - 1 && v >= b[i + 1]) i++;
    return ((i + Math.max(0, Math.min(1, (v - b[i]) / (b[i + 1] - b[i])))) / k) * 100;
  }
  // 구간별 '오늘 할 일' 문구 (신호가 없는 날)
  const ZONE_COPY = [
    { pill: "매수 중단", head: "초고위험 구간입니다. 새로 사지 마세요",
      sub: "웅덩이 신호가 와도 사지 않고, 월 적립금은 현금으로 모읍니다. 2배 ETF 비중이 원래 정한 수준보다 커졌다면 일부를 현금으로 돌릴지 점검하세요(선택)." },
    { pill: "매수 쉬기", head: "지나친 고평가 구간입니다. 새로 사지 마세요",
      sub: "보유는 그대로 두고 월 적립금은 현금으로 모읍니다. 웅덩이 신호가 오면 평소의 절반만 삽니다." },
    { pill: "매수 대기", head: "오늘은 새로 살 신호가 없습니다",
      sub: "약간의 고평가 구간입니다. 보유는 그대로 두고, 월 적립금은 절반만 사고 절반은 대기 현금으로 모으세요." },
    { pill: "적립 매수", act: true, head: "적정 구간입니다. 월 적립금은 하던 대로 사세요",
      sub: "급락이 와도 적정 범위 안이면 하던 대로 사고 보유합니다. 대기 현금은 웅덩이 신호에 씁니다." },
    { pill: "적립 매수", act: true, head: "저평가 구간입니다. 월 적립금을 바로 사세요",
      sub: "웅덩이 3·4차가 오면 남은 대기 현금을 모두 씁니다." },
    { pill: "적극 매수", act: true, head: "지나친 저평가 구간입니다. 대기 현금도 나눠 넣으세요",
      sub: "월 적립일마다 적립금과 함께 대기 현금의 일부를 사고, 웅덩이 2차부터는 남은 현금을 모두 씁니다." },
    { pill: "전액 투입", act: true, head: "초저평가 구간입니다. 대기 현금을 모두 투입하세요",
      sub: "역사적으로 매우 드문 구간입니다(2008~09년 등). 신호를 기다리지 않습니다." },
  ];

  // ---------------------------------------------------------------- 계좌 상태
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
    const base = d.decision.split, [lo, hi] = d.fx.band;
    const tw = tigerWeight(d, a);
    if (tw && tw.w > hi) return { tiger: 0, kodex: 100, band: true, why: `보유 TIGER 비중 ${tw.w.toFixed(0)}%로 ${hi}%를 넘었습니다. 팔지 말고 신규 매수는 KODEX(H)만 사서 맞춥니다.` };
    if (tw && tw.w < lo) return { tiger: 100, kodex: 0, band: true, why: `보유 TIGER 비중 ${tw.w.toFixed(0)}%로 ${lo}%보다 낮습니다. 신규 매수는 TIGER만 사서 맞춥니다.` };
    return { tiger: base.tiger, kodex: base.kodex, band: false, why: d.fx.split_reason };
  }

  // ---------------------------------------------------------------- 상단
  function renderStamp(d) {
    const s = clear($("stamp")), nx = nextRun(d);
    // GitHub 예약 실행은 정한 시각보다 보통 30분~1시간 늦게 시작하므로 '이후'로 적는다
    s.append(el("span", null, el("b", null, "미국 " + mdw(d.us_date) + " 종가"), " 기준 → 한국 " + mdw(d.trade_date_kr) + " 장"),
      el("span", null, "계산 " + d.generated_kst.slice(5).replace("-", "/") + (nx ? " · 다음 계산 " + kstLabel(nx) + " 이후" : "")));
    const w = [...(d.warnings || [])];
    const age = (Date.now() - new Date(d.us_date + "T21:00:00Z").getTime()) / 86400000;
    if (age > 4.5) w.unshift(`데이터가 ${Math.floor(age)}일 전 값입니다. 자동 갱신이 멈췄는지 확인하세요.`);
    const wb = $("warnbar");
    wb.textContent = w.join(" / ");
    wb.classList.toggle("on", w.length > 0);
  }

  // ---------------------------------------------------------------- 오늘 할 일
  function renderHero(d) {
    const dec = d.decision, a = account(), sp = effectiveSplit(d, a);
    const legs = [...dec.legs].sort((x, y) => x.stage - y.stage);
    const zc = ZONE_COPY[dec.zone], P = d.criteria.plan[dec.zone];
    let pill = zc.pill, act = !!zc.act, head = zc.head, sub = zc.sub;
    const rowNote = dec.zone === 1 ? " 지나친 고평가 구간이라 평소의 절반만 삽니다." :
      (dec.zone >= 4 && legs.some((l) => l.stage >= 3)) ? " 저평가 구간이라 남은 현금을 모두 씁니다." : "";
    if (dec.state === "NEW") {
      pill = "새 매수 신호"; act = true;
      if (legs.length === 1) {
        const l = legs[0];
        head = `웅덩이 ${l.stage}차: ${fracText(l.stage, l.fraction)}를 ` + (l.days > 1 ? `${l.days}일에 나눠 사세요` : "오늘 사세요");
      } else {
        const tot = 1 - legs.reduce((p, l) => p * (1 - l.fraction), 1);
        head = `웅덩이 ${legs.map((l) => l.stage).join("·")}차: 대기 현금의 ${Math.round(tot * 100)}%를 나눠 사세요`;
      }
      sub = "나스닥100이 " + legs.map((l) => d.pond.stages[l.stage - 1].trigger).join(", ") + " 조건에 닿았습니다." + rowNote;
    } else if (dec.state === "SPLIT") {
      pill = "분할 매수 중"; act = true;
      head = legs.map((l) => `${l.stage}차 매수 ${l.day}/${l.days}일차`).join(" · ") + ": 오늘 몫을 사세요";
      sub = legs.map((l) => `${md(l.fired)} 발동`).join(", ") + "한 매수를 나눠 사는 중입니다." + rowNote;
    }
    $("pill").classList.toggle("act", act);
    $("pill-text").textContent = pill;
    $("headline").textContent = head;
    $("sub").textContent = sub;

    const todo = clear($("todo"));
    const row = (k, v) => todo.append(el("li", null, el("span", { class: "k" }, k), el("span", { class: "v" }, v)));
    if (dec.state === "NEW" || dec.state === "SPLIT") row("언제", `한국 ${mdw(d.trade_date_kr)} 장, 지정가로`);
    row("살 때 비율", sp.tiger === 0 ? "KODEX(H)만" : sp.kodex === 0 ? "TIGER만" : `TIGER ${sp.tiger} : KODEX(H) ${sp.kodex}`);
    const dcaTxt = { hold: "대기 현금으로 모으기", half: "절반 사고, 절반은 대기 현금으로", buy: "받는 대로 바로 사기" }[dec.dca.mode];
    row("월 적립금", dcaTxt + (dec.deploy > 0 && dec.deploy < 1 ? ` + 대기 현금의 ${Math.round(dec.deploy * 100)}%도 함께` : ""));
    if (dec.deploy >= 1) row("대기 현금", "신호를 기다리지 말고 전부 투입");
    if (dec.next && dec.deploy < 1) {
      const nf = dec.next.stage ? P.stages[String(dec.next.stage)] : 0;
      row("다음 신호", dec.next.text + (dec.next.dist_pct != null ? ` (지금보다 ${pct(dec.next.dist_pct)})` : "") + (nf > 0 ? ` → ${fracText(dec.next.stage, nf)} 매수` : ""));
    }

    // 금액
    const money = clear($("money"));
    const unchecked = spentList(d).filter((s) => !s.done && s.inZone);
    let plan = null;
    if (legs.length) plan = { title: "오늘 살 금액", legs: legs.map((l) => ({ ...l })) };
    else if (dec.deploy >= 1) plan = { title: "지금 투입할 금액", legs: [{ stage: 0, fraction: 1, days: 1, day: 1 }] };
    else if (unchecked.length && unchecked.some((s) => s.fraction > 0)) plan = { title: "체크 안 된 단계를 지금 산다면", legs: unchecked.filter((s) => s.fraction > 0).map((s) => ({ stage: s.stage, fraction: s.fraction, days: 1, day: 1 })) };
    else if (dec.deploy > 0) plan = { title: `다음 월 적립일에 함께 살 대기 현금 (${Math.round(dec.deploy * 100)}%)`, legs: [{ stage: 0, fraction: dec.deploy, days: 1, day: 1 }] };
    if (plan && a.cash > 0) {
      let rem = a.cash, today = 0, total = 0;
      for (const l of plan.legs) { const t = rem * l.fraction; rem -= t; total += t; today += t / l.days; }
      const pt = d.etf.tiger.price, pk = d.etf.kodex.price;
      const at = (today * sp.tiger) / 100, ak = (today * sp.kodex) / 100;
      money.classList.remove("empty");
      money.append(el("div", { class: "m-title" }, plan.title + " (대기 현금 " + won(a.cash) + " 기준)"), el("div", { class: "big" }, won(today)));
      const r = el("div", { class: "row" });
      if (at > 0) r.append(el("span", null, `TIGER ${won(at)}` + (pt ? ` (약 ${nf0.format(Math.floor(at / pt))}주)` : "")));
      if (ak > 0) r.append(el("span", null, `KODEX(H) ${won(ak)}` + (pk ? ` (약 ${nf0.format(Math.floor(ak / pk))}주)` : "")));
      money.append(r);
      if (Math.abs(total - today) > 1) money.append(el("div", { class: "m-note" }, `이번 단계 총액 ${won(total)}을 나눠 사는 중 · 남는 현금 ${won(rem)}`));
    } else if (plan) {
      money.classList.add("empty");
      money.textContent = "아래 '내 계좌'에 대기 현금을 넣으면 살 금액과 주식 수를 계산해 드립니다.";
    } else {
      money.classList.add("empty");
      money.textContent = a.cash > 0 ? `대기 현금 ${won(a.cash)}은 그대로 두세요.` : "살 금액이 없는 날입니다.";
    }

    renderSpent(d);
    const rs = clear($("reasons"));
    for (const r of dec.reasons) {
      // 보유 비중 때문에 살 비율이 바뀌면 환율 칩도 실제로 살 비율을 보여 준다
      const v = r.k === "환율" && sp.band ? r.v.split(" · ")[0] + " · 비중 맞추기: " + (sp.tiger === 100 ? "TIGER만" : "KODEX(H)만") : r.v;
      rs.append(el("span", { class: "chip" }, r.k + " ", el("b", null, v)));
    }
  }

  function spentList(d) {
    const done = store.get("nd2x.done", {});
    return d.decision.spent.map((s) => {
      const st = d.pond.stages[s.stage - 1];
      return { ...s, key: s.stage + "@" + s.fired, done: !!done[s.stage + "@" + s.fired], inZone: st.cond_now, trigger: st.trigger };
    });
  }
  function renderSpent(d) {
    const list = spentList(d), box = $("spent");
    box.hidden = !list.length || d.decision.deploy >= 1;
    if (!list.length) return;
    const ul = clear($("spent-list"));
    for (const s of list) {
      const cb = el("input", { type: "checkbox", "data-key": s.key });
      cb.checked = s.done;
      cb.addEventListener("change", () => {
        const done = store.get("nd2x.done", {});
        if (cb.checked) done[s.key] = true; else delete done[s.key];
        store.set("nd2x.done", done);
        renderHero(d);  // 목록을 다시 그리므로 키보드 포커스를 같은 칸으로 돌려준다
        const again = $("spent-list").querySelector(`input[data-key="${s.key}"]`);
        if (again) again.focus();
      });
      ul.append(el("li", null, el("label", null, cb,
        el("span", null, el("b", null, `${s.stage}차`), ` ${md(s.fired)} · ${s.trigger} · ` + (s.fraction > 0 ? fracText(s.stage, s.fraction) : "지금 구간에서는 사지 않음"),
          s.fraction > 0 ? el("span", { class: "muted" }, s.inZone ? " · 아직 구간 안" : " · 구간 벗어남") : null))));
    }
    const left = list.filter((s) => !s.done);
    $("spent-note").textContent = list.every((s) => s.fraction <= 0) ? "지금 구간에서는 안 산 단계도 따라 사지 않습니다. 그때 산 단계만 체크해 두세요." :
      !left.length ? "모두 샀다고 표시했습니다. 다음 신호를 기다리세요." :
      left.some((s) => s.inZone) ? "그때 산 단계는 체크하세요. 안 산 단계가 아직 구간 안이면 지금 그 비율만큼 사도 규칙에 맞습니다." :
        "그때 산 단계는 체크하세요. 구간을 벗어난 단계는 지금 따라 사지 말고 다음 신호를 기다립니다.";
  }

  // 값 목록: 이름 | 값 (+ 값 아래 작은 설명)
  const kvAdder = (kv) => (k, v, note) => kv.append(el("dt", null, k), el("dd", null, v, note ? el("span", { class: "dd-note" }, note) : null));

  // ---------------------------------------------------------------- 준수지수 카드
  function renderCI(d) {
    const c = d.ci;
    $("ci-date").textContent = "미국 " + md(c.date) + " 종가";
    $("ci-val").textContent = nf1.format(c.value);
    $("ci-val").append(el("small", null, "%"));
    const z = d.criteria.ci_zones, names = d.criteria.ci_zone_names;
    const tag = clear($("ci-zone"));
    tag.append(el("span", { class: "swatch", style: "background:" + zoneColor(c.zone) }), c.zone_label);
    const bar = clear($("zbar"));
    const track = el("div", { class: "track" });
    names.forEach((_, i) => track.append(el("div", { class: "seg", style: "background:" + zoneColor(i) })));
    const mk = el("div", { class: "marker", style: "left:" + zonePos(c.value, z) + "%" });
    const ticks = el("div", { class: "ticks", "aria-hidden": "true" });
    z.forEach((b, i) => ticks.append(el("span", { style: "left:" + ((i + 1) / names.length) * 100 + "%" }, String(b))));
    const ends = el("div", { class: "ends", "aria-hidden": "true" }, el("span", null, "← 비쌈(과열)"), el("span", null, "쌈(저평가) →"));
    bar.append(track, mk, ticks, ends);
    bar.setAttribute("aria-label", `준수지수 ${c.value}%, ${c.zone_label} 구간 (7구간 중 ${c.zone + 1}번째)`);
    const kv = clear($("ci-kv")), add = kvAdder(kv);
    add("나스닥 종합", nf0.format(c.index_close));
    add("적정가 (50%)", nf0.format(c.fair), "지금 " + pct(c.premium_pct));
    const nv = c.nav || {};
    if (nv.hotter) add(`${nv.hotter.name}까지`, nf0.format(nv.hotter.level), `지금보다 ${pct(nv.hotter.dist_pct)}`);
    if (nv.cooler) add(`${nv.cooler.name}까지`, nf0.format(nv.cooler.level), `지금보다 ${pct(nv.cooler.dist_pct)}`);
    // 2배 ETF는 지수 변화의 제곱보다 더 빠진다(변동성 손실·비용). 그래서 '넘게'로 표시
    if (nv.to_fair && nv.to_fair.index_pct < 0) add("적정가로 내리면", `약 ${Math.abs(nv.to_fair.lev2_pct)}% 넘게 손실`, "2배 ETF 기준");
    const tr = clear($("ci-trend"));
    const ag = Object.entries(c.ago || {}).reverse();
    if (ag.length) {
      const row = el("div", { class: "trend-row" });
      ag.forEach(([k, v]) => row.append(el("span", null, k, el("b", null, nf1.format(v)))));
      row.append(el("span", { class: "now" }, "지금", el("b", null, nf1.format(c.value))));
      const first = ag[0][1], dlt = c.value - first;
      const dir = Math.abs(dlt) < 1 ? "큰 변화 없음" : dlt > 0 ? "저평가 쪽으로 이동 중" : "과열 쪽으로 이동 중";
      tr.append(row, el("p", { class: "note" }, `${ag[0][0]}보다 ${dlt >= 0 ? "+" : ""}${nf1.format(dlt)}%p\u00a0· ${dir}`));   // '·'가 줄 맨 앞에 오지 않게
    }
  }

  // ---------------------------------------------------------------- 웅덩이 카드
  function renderPond(d) {
    const p = d.pond;
    $("pond-date").textContent = "미국 " + md(p.date) + " 종가";
    $("pond-val").textContent = p.depth ? p.depth + "차 구간" : "신호 없음";
    $("pond-tag").textContent = "고점 대비 " + pct(p.from_high_pct);
    const ul = clear($("stages"));
    for (const s of p.stages) {
      const spent = !s.armed && s.last_fire;
      let detail, stTop, stBot;
      if (s.id < 4) {
        detail = `${s.line} ${nf0.format(s.line_value)} · 지금 ${pct(s.dist_pct)}`;
      } else {
        detail = s.below_ma ? `120일선 아래일 때 · 지금 RSI ${nf1.format(s.rsi)}` : `120일선 아래일 때 · 지금은 120일선 위 (RSI ${nf1.format(s.rsi)})`;
      }
      if (spent) {
        stTop = "발동 " + md(s.last_fire);
        stBot = s.id < 4 ? `${s.line} +${d.criteria.pond.rearm_pct}% 회복 시 다시 켜짐` : `RSI ${d.criteria.pond.rsi_rearm} 회복 시 다시 켜짐`;
      } else {
        stTop = "대기";
        stBot = s.id < 4 ? (s.dist_pct > 0 ? `발동까지 ${pct(-s.dist_pct)}` : "") :
          (s.below_ma ? `발동까지 ${nf1.format(s.rsi - d.criteria.pond.rsi_buy)} 더 하락` : "");
      }
      const lines = [el("div", { class: "d" }, detail)];
      if (spent) lines.push(el("div", { class: "d" }, stBot));
      else if (stBot) lines[0].append(" · " + stBot);
      ul.append(el("li", { class: "stage" + (spent ? " fired" : "") },
        el("span", { class: "no", "aria-hidden": "true" }, s.id),
        el("div", null, el("div", { class: "hd" }, el("span", { class: "t" }, `${s.id}차 · ` + (s.id < 4 ? s.trigger : `RSI ${d.criteria.pond.rsi_buy} 미만`)), el("span", { class: "st" }, stTop)), ...lines)));
    }
  }

  // ---------------------------------------------------------------- 환율 카드
  function renderFX(d) {
    const f = d.fx, a = account(), sp = effectiveSplit(d, a);
    $("fx-date").textContent = md(f.date);
    $("fx-val").textContent = nf0.format(f.usdkrw);
    $("fx-val").append(el("small", null, "원"));
    $("fx-chg").textContent = "전일 대비 " + pct(f.chg_1d_pct, 2);
    const m = clear($("fx-meter"));
    const span = f.max_1y - f.min_1y || 1;
    const at = ((f.usdkrw - f.min_1y) / span) * 100, av = ((f.mean_1y - f.min_1y) / span) * 100;
    m.append(el("div", { class: "fill", style: "width:" + Math.max(0, Math.min(100, at)) + "%" }),
      el("div", { class: "avg", style: "left:" + av + "%" }), el("div", { class: "pin", style: "left:" + Math.max(0, Math.min(100, at)) + "%" }));
    m.setAttribute("aria-label", `1년 범위 ${nf0.format(f.min_1y)}~${nf0.format(f.max_1y)}원 중 ${nf0.format(f.usdkrw)}원`);
    const ml = clear($("fx-meter-labels"));
    ml.append(el("span", null, "1년 최저 " + nf0.format(f.min_1y)), el("span", null, el("i", { class: "avg-key", "aria-hidden": "true" }), "평균 " + nf0.format(f.mean_1y)), el("span", null, "최고 " + nf0.format(f.max_1y)));
    const s = clear($("split"));
    // 막대는 비율만 보여 주고, 숫자는 아래 목록에 크게 적는다
    if (sp.tiger > 0) s.append(el("div", { class: "t", style: "flex:" + sp.tiger }));
    if (sp.kodex > 0) s.append(el("div", { class: "h", style: "flex:" + sp.kodex }));
    s.setAttribute("aria-label", `TIGER ${sp.tiger}%, KODEX(H) ${sp.kodex}%`);
    const lg = clear($("split-legend"));
    for (const [c, name, kind, v] of [["var(--s1)", "TIGER 418660", "환율 노출", sp.tiger], ["var(--s2)", "KODEX(H) 409820", "환헤지", sp.kodex]])
      lg.append(el("div", null, el("i", { style: "background:" + c }), el("span", null, name + " ", el("span", { class: "muted" }, "(" + kind + ")")), el("b", null, v + "%")));
    $("split-why").textContent = sp.why;
    const kv = clear($("fx-kv")), add = kvAdder(kv);
    add("환율 위치", `1년 하위 ${f.pct_1y}%`, `3년 하위 ${f.pct_3y}%`);
    const hb = el("span", { class: "badge" + (f.hedge.state === "broken" ? " bad" : "") }, f.hedge.label);
    add("자연 헤지", hb);
    const carryAge = f.carry ? (Date.now() - new Date(f.carry.us_date + "T00:00:00").getTime()) / 86400000 : Infinity;
    if (carryAge <= 60) add("헤지 비용", `연 약 ${Math.abs(f.carry.kodex_vs_tiger_pp).toFixed(1)}%p`,
      `KODEX(H)가 ${f.carry.kodex_vs_tiger_pp < 0 ? "불리" : "유리"}\u00a0· 금리 ${md(f.carry.us_date)} 기준`);
    const e = d.etf;
    const px = (x) => x.price ? el("span", null, nf0.format(x.price) + "원 ", el("span", { class: "chg" }, pct(x.chg_pct, 2))) : "-";
    add("TIGER", px(e.tiger));
    add("KODEX(H)", px(e.kodex));
    $("fx-hedge").textContent = f.hedge.text;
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
    let cl = items.map((it) => place({ items: [it], mean: it.y0 }));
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
  let chartObs = null;
  function renderChart(d) {
    const c = d.pond.chart, host = $("chart");
    const lg = clear($("chart-legend"));
    for (const s of [...SERIES].reverse()) lg.append(el("span", null, el("i", { class: "line", style: "background:" + s.color }), s.name));
    const N = c.dates.length;
    const NS = "http://www.w3.org/2000/svg";
    const sv = (tag, at) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); return e; };
    let idx = N - 1;

    function draw() {
      clear(host);
      const W = Math.max(300, host.clientWidth), H = W < 520 ? 240 : 300;
      const M = { t: 18, r: 12, b: 28, l: 50 };
      const vals = [];
      for (const s of SERIES) for (const v of c[s.key]) if (v != null) vals.push(v);
      let lo = Math.min(...vals), hi = Math.max(...vals);
      const pad = (hi - lo) * 0.06; lo -= pad; hi += pad;
      const step = niceStep(hi - lo, 4);
      const y = (v) => M.t + (1 - (v - lo) / (hi - lo)) * (H - M.t - M.b);
      // 끝 라벨: 좁은 화면은 범례만, 넓은 화면은 겹치지 않게 위아래로 밀어 배치
      const ends = W < 520 ? [] : spread(SERIES.map((s) => ({ s, y0: y(c[s.key][N - 1]) })), 15, M.t, H - M.b);
      if (ends.length) M.r = 72;
      const x = (i) => M.l + (i / (N - 1)) * (W - M.l - M.r);
      const svg = sv("svg", { viewBox: `0 0 ${W} ${H}`, height: H, role: "img", tabindex: "0",
        "aria-label": `나스닥100 최근 6개월. 마지막 ${nf0.format(c.close[N - 1])}, 20일선 ${nf0.format(c.ma20[N - 1])}, 60일선 ${nf0.format(c.ma60[N - 1])}, 120일선 ${nf0.format(c.ma120[N - 1])}` });
      // 눈금선
      for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) {
        svg.append(sv("line", { x1: M.l, x2: W - M.r, y1: y(v), y2: y(v), stroke: "var(--grid)", "stroke-width": 1 }));
        const t = sv("text", { x: M.l - 8, y: y(v) + 4, "text-anchor": "end", "font-size": 12, fill: "var(--ink-2)" });
        t.textContent = v >= 10000 ? (v / 1000).toFixed(v % 1000 ? 1 : 0) + "K" : nf0.format(v);
        svg.append(t);
      }
      // 월 경계
      let prevM = null;
      c.dates.forEach((s, i) => {
        const mth = +s.slice(5, 7);
        if (prevM !== null && mth !== prevM) {
          const t = sv("text", { x: x(i), y: H - 8, "text-anchor": "middle", "font-size": 12, fill: "var(--ink-2)" });
          t.textContent = mth + "월"; svg.append(t);
          svg.append(sv("line", { x1: x(i), x2: x(i), y1: H - M.b, y2: H - M.b + 4, stroke: "var(--axis)", "stroke-width": 1 }));
        }
        prevM = mth;
      });
      svg.append(sv("line", { x1: M.l, x2: W - M.r, y1: H - M.b, y2: H - M.b, stroke: "var(--axis)", "stroke-width": 1 }));
      // 선
      for (const s of SERIES) {
        let dstr = "", pen = false;
        c[s.key].forEach((v, i) => { if (v == null) { pen = false; return; } dstr += (pen ? "L" : "M") + x(i).toFixed(1) + "," + y(v).toFixed(1); pen = true; });
        svg.append(sv("path", { d: dstr, fill: "none", stroke: s.color, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }));
      }
      for (const e of ends) {
        const t = sv("text", { x: W - M.r + 6, y: e.yy + 4, "font-size": 12, fill: "var(--ink-2)" });
        if (Math.abs(e.yy - e.y0) > 2) svg.append(sv("line", { x1: W - M.r + 1, x2: W - M.r + 4, y1: e.y0, y2: e.yy, stroke: "var(--axis)", "stroke-width": 1 }));
        t.textContent = e.s.short; svg.append(t);
      }
      // 신호 표시
      const byDate = {};
      for (const f of c.fires) (byDate[f.date] = byDate[f.date] || []).push(f.stage);
      let lastUp = -1e9, lastDn = -1e9;
      for (const [dt, st] of Object.entries(byDate)) {
        const i = c.dates.indexOf(dt); if (i < 0) continue;
        const cx = x(i), cy = y(c.close[i]);
        svg.append(sv("circle", { cx, cy, r: 4.5, fill: "var(--ink)", stroke: "var(--surface)", "stroke-width": 2 }));
        const up = cx - lastUp >= 20, dn = !up && cx - lastDn >= 20;
        if (!up && !dn) continue;
        const t = sv("text", { x: cx, y: up ? cy - 11 : cy + 21, "text-anchor": "middle", "font-size": 12, "font-weight": 700, fill: "var(--ink)", class: "halo" });
        t.textContent = st.sort().join("·"); svg.append(t);
        if (up) lastUp = cx; else lastDn = cx;
      }
      // 크로스헤어
      const cross = sv("line", { y1: M.t, y2: H - M.b, stroke: "var(--axis)", "stroke-width": 1, visibility: "hidden" });
      const dot = sv("circle", { r: 4, fill: "var(--s1)", stroke: "var(--surface)", "stroke-width": 2, visibility: "hidden" });
      svg.append(cross, dot);
      const hit = sv("rect", { x: M.l, y: 0, width: W - M.l - M.r, height: H, fill: "transparent" });
      svg.append(hit);
      host.append(svg);
      const tip = el("div", { class: "tip" });
      host.append(tip);
      function show(i) {
        idx = Math.max(0, Math.min(N - 1, i));
        const cx = x(idx);
        cross.setAttribute("x1", cx); cross.setAttribute("x2", cx); cross.setAttribute("visibility", "visible");
        dot.setAttribute("cx", cx); dot.setAttribute("cy", y(c.close[idx])); dot.setAttribute("visibility", "visible");
        clear(tip);
        tip.append(el("div", { class: "h" }, mdw(c.dates[idx])));
        for (const s of [...SERIES].reverse()) {
          const v = c[s.key][idx];
          tip.append(el("div", { class: "r" }, el("i", { style: "background:" + s.color }), el("b", null, v == null ? "-" : nf0.format(v)), el("span", null, s.name)));
        }
        const f = byDate[c.dates[idx]];
        if (f) tip.append(el("div", { class: "h", style: "margin:4px 0 0" }, f.sort().join("·") + "차 신호"));
        tip.style.display = "block";
        const tw = tip.offsetWidth;
        tip.style.left = (cx + 12 + tw > W ? cx - tw - 12 : cx + 12) + "px";
        tip.style.top = M.t + "px";
      }
      function hide() { cross.setAttribute("visibility", "hidden"); dot.setAttribute("visibility", "hidden"); tip.style.display = "none"; }
      const pick = (ev) => { const r = svg.getBoundingClientRect(); const px = ((ev.clientX - r.left) / r.width) * W; show(Math.round(((px - M.l) / (W - M.l - M.r)) * (N - 1))); };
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
    if (chartObs) chartObs.disconnect();
    if ("ResizeObserver" in window) { chartObs = new ResizeObserver(() => { if (host.clientWidth !== wPrev) { wPrev = host.clientWidth; draw(); } }); chartObs.observe(host); }

    // 표 보기 (주 단위 + 신호)
    const tb = el("table");
    tb.append(el("thead", null, el("tr", null, ...["날짜", "나스닥100", "20일선", "60일선", "120일선", "신호"].map((h) => el("th", null, h)))));
    const body = el("tbody");
    const fires = {};
    for (const f of c.fires) (fires[f.date] = fires[f.date] || []).push(f.stage);
    const rows = [];
    for (let i = N - 1; i >= 0; i -= 5) rows.push(i);
    for (const f of Object.keys(fires)) { const i = c.dates.indexOf(f); if (i >= 0 && !rows.includes(i)) rows.push(i); }
    rows.sort((p, q) => q - p);
    for (const i of rows) body.append(el("tr", null, el("td", null, c.dates[i]),
      ...["close", "ma20", "ma60", "ma120"].map((k) => el("td", { class: "num" }, c[k][i] == null ? "-" : nf0.format(c[k][i]))),
      el("td", null, fires[c.dates[i]] ? fires[c.dates[i]].sort().join("·") + "차" : "")));
    tb.append(body);
    clear($("chart-table")).append(tb);
  }

  // ---------------------------------------------------------------- 내 계좌
  let acctWired = false;
  function renderAccount(d) {
    const ids = { cash: "in-cash", tiger: "in-tiger", kodex: "in-kodex" };
    const a = account();
    for (const [k, id] of Object.entries(ids)) {
      const inp = $(id);
      inp.value = a[k] ? nf0.format(a[k]) : "";
      if (acctWired) continue;
      inp.addEventListener("input", () => {
        const v = +(inp.value.replace(/[^0-9]/g, "") || 0);
        inp.value = v ? nf0.format(v) : "";
        const cur = account(); cur[k] = v; store.set("nd2x.acct", cur);
        renderAccountOut(D); renderHero(D); renderFX(D);
      });
    }
    acctWired = true;
    if (!canSave) $("acct-save").textContent = "이 화면에서는 저장되지 않습니다 (미리보기). 배포된 페이지에서는 브라우저에 저장됩니다.";
    renderAccountOut(d);
  }
  function renderAccountOut(d) {
    const a = account(), out = clear($("acct-out")), tw = tigerWeight(d, a);
    if (!tw && !a.cash) { out.append(el("p", { class: "caption" }, "보유 수량과 대기 현금을 넣으면 비중 점검과 매수 금액 계산이 켜집니다.")); return; }
    const kv = el("dl", { class: "kv" }), add = kvAdder(kv);
    if (tw) {
      const [lo, hi] = d.fx.band;
      const okBand = tw.w >= lo && tw.w <= hi;
      add("TIGER 평가액", won(tw.vt));
      add("KODEX(H) 평가액", won(tw.vk));
      add("ETF 합계", won(tw.vt + tw.vk));
      add("TIGER 비중", tw.w.toFixed(1) + "%",
        el("span", { class: "badge" + (okBand ? "" : " bad") }, okBand ? `범위 ${lo}~${hi}% 안` : `범위 ${lo}~${hi}% 벗어남 → 신규 매수로 조정`));
    }
    if (a.cash) {
      const tot = (tw ? tw.vt + tw.vk : 0) + a.cash;
      add("대기 현금", won(a.cash), tw ? `ETF 포함 전체의 ${((a.cash / tot) * 100).toFixed(0)}%` : null);
    }
    out.append(kv);
  }

  // ---------------------------------------------------------------- 판단 기준
  function renderRules(d) {
    const z = d.criteria.ci_zones, names = d.criteria.ci_zone_names, P = d.criteria.plan, pc = d.criteria.pond, lv = d.ci.levels;
    const b = [null, ...z, null];
    const MEAN = [
      "1999~2000년 버블 때만 나타난 자리",
      "1997~98년, 2021년 말 고점, 2026년 4~11월",
      "조금 비쌈. 준수성가는 42.3%를 '약간의 고평가'라고 평가",
      "가장 흔한 자리. 50%가 적정가",
      "적정가보다 쌈. 2022년 하락장 바닥 무렵",
      "2002년, 2008년, 2010~2016년 대부분, 2020년 3월",
      "2008년 10월~2009년 9월 등 매우 드묾",
    ];
    const t1 = clear($("t-ci").tBodies[0]);
    names.forEach((nm, i) => {
      const lo = b[i], hi = b[i + 1];
      const rng = lo == null ? `${hi}% 미만` : hi == null ? `${lo}% 이상` : `${lo}~${hi}%`;
      const pTop = lo == null ? null : lv[String(lo)], pBot = hi == null ? null : lv[String(hi)];   // 준수지수가 낮을수록 가격이 높다
      const price = pTop == null ? `${nf0.format(pBot)} 위` : pBot == null ? `${nf0.format(pTop)} 아래` : `${nf0.format(pBot)}~${nf0.format(pTop)}`;
      t1.append(el("tr", i === d.ci.zone ? { class: "cur" } : null,
        el("td", null, el("span", { class: "swatch", style: "background:" + zoneColor(i) }), nm),
        el("td", null, rng), el("td", null, price), el("td", null, MEAN[i])));
    });
    const cell = (k, f) => f <= 0 ? "안 삼" : f >= 1 ? "전부" : (k >= 3 ? "남은 " : "") + Math.round(f * 100) + "%";
    const DCA = { hold: "모으기", half: "절반 매수", buy: "바로 매수" };
    const t3 = clear($("t-mx").tBodies[0]);
    P.forEach((r, i) => {
      const extra = r.review_holdings ? "보유 비중 점검(선택)" : r.deploy >= 1 ? "대기 현금 즉시 전부" : r.deploy > 0 ? `월 적립일마다 대기 현금 ${Math.round(r.deploy * 100)}%` : "";
      t3.append(el("tr", i === d.ci.zone ? { class: "cur" } : null,
        el("td", null, el("span", { class: "swatch", style: "background:" + zoneColor(i) }), names[i]),
        el("td", null, DCA[r.dca]), ...[1, 2, 3, 4].map((k) => el("td", null, cell(k, r.stages[String(k)]))), el("td", null, extra)));
    });
    const t2 = clear($("t-pond").tBodies[0]);
    const days = pc.days, ma = pc.ma;
    [
      ["1차", `${ma[0]}일선 터치`, `${days["1"]}일`, `${ma[0]}일선보다 ${pc.rearm_pct}% 위로 회복`],
      ["2차", `${ma[1]}일선 터치`, `${days["2"]}일`, `${ma[1]}일선보다 ${pc.rearm_pct}% 위로 회복`],
      ["3차", `${ma[2]}일선 터치`, `${days["3"]}일`, `${ma[2]}일선보다 ${pc.rearm_pct}% 위로 회복`],
      ["4차", `${ma[2]}일선 아래 + RSI ${pc.rsi_buy} 미만`, days["4"] > 1 ? `${days["4"]}일` : "한 번에", `RSI ${pc.rsi_rearm} 위로 회복`],
    ].forEach((r) => t2.append(el("tr", null, ...r.map((v) => el("td", null, v)))));
    // 휴대폰에서는 표를 줄마다 카드로 쌓으므로 칸마다 제목을 붙여 둔다 (wide: 긴 설명 칸)
    for (const [t, wide] of [[$("t-ci"), 3], [$("t-mx"), 6], [$("t-pond"), -1]]) {
      const heads = [...t.tHead.rows[0].cells].map((th) => th.textContent.trim());
      for (const tr of t.tBodies[0].rows) [...tr.cells].forEach((td, i) => { td.setAttribute("data-label", heads[i]); if (i === wide) td.classList.add("wide"); });
    }
    const fx = d.criteria.fx;
    const ul = clear($("t-etf"));
    [
      `기본은 TIGER ${fx.base_tiger} : KODEX(H) ${100 - fx.base_tiger}. 환율 노출이 1배가 되어 미국 QLD를 원화로 산 것과 같은 구조입니다.`,
      `환율이 1년 평균보다 ${fx.z}표준편차 넘게 높고 3년 중 상위 ${100 - fx.pct_high}% 안이면 ${fx.tilt_when_high} : ${100 - fx.tilt_when_high} (헤지형을 늘림).`,
      `반대로 아주 낮으면 ${fx.tilt_when_low} : ${100 - fx.tilt_when_low}. 단, 나스닥 하락과 원화 강세가 같이 오는 시기(자연 헤지 붕괴)에는 기본 비율을 유지합니다.`,
      `보유 비중이 TIGER ${fx.band[0]}~${fx.band[1]}%를 벗어나면 팔지 말고 신규 매수로만 맞춥니다.`,
      "환율 때문에 매수를 미루지 않습니다. 언제 살지는 지수가, 무엇을 살지는 환율이 정합니다.",
    ].forEach((t) => ul.append(el("li", null, t)));
  }

  function renderFoot(d) {
    const cal = d.ci.calibration, f = clear($("foot"));
    f.append(el("p", null, `준수지수(근사): 준수성가의 공개값으로 역산한 비공식 근사치로, 공식값과 다를 수 있습니다. ` +
      (cal.n_used ? `2023년 6월 이후 공식값 ${cal.n_used}개 기준 평균 오차 ${cal.mean_abs_err}%p, 최대 ${cal.max_abs_err}%p.` : "")));
    f.append(el("p", null, "7구간 경계와 이름은 준수성가 공개 영상 기준입니다. 구간별로 할 일(매수 비율 등)은 이 대시보드의 제안입니다."));
    f.append(el("p", null, "웅덩이 규칙: 공개된 2차 자료를 바탕으로 한 해석입니다. 원 저자의 세부 기준과 다를 수 있습니다."));
    f.append(el("p", null, `자료: ${d.sources.ci}, ${d.sources.pond}, ${d.sources.fx}, ${d.sources.rates}, ${d.sources.etf}. 평일 하루 7번(미국·한국 장 마감 뒤와 환율) 자동으로 계산합니다.`));
    f.append(el("p", null, "투자 권유가 아니며, 판단과 책임은 본인에게 있습니다."));
  }

  // ---------------------------------------------------------------- 전체 그리기
  let D = null;
  function renderAll(d) {
    D = d;
    renderStamp(d); renderCI(d); renderPond(d); renderFX(d); renderChart(d); renderRules(d); renderFoot(d);
    renderAccount(d); renderHero(d);
  }
  const newer = (a, b) => !b || (a && a.generated_utc > b.generated_utc);
  function remember(d) { try { localStorage.setItem("nd2x.cache", JSON.stringify(d)); } catch (e) { /* 저장 공간 없음: 무시 */ } }
  function cached() { try { return JSON.parse(localStorage.getItem("nd2x.cache") || "null"); } catch (e) { return null; } }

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
    const k = new Date(t.getTime() + 9 * 3600000), n = new Date(Date.now() + 9 * 3600000);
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
    s.append(text);
    for (const l of links || []) {
      const a = el("a", { href: l.href || "#", target: l.href ? "_blank" : null, rel: l.href ? "noopener" : null }, l.text);
      if (l.onClick) a.addEventListener("click", (ev) => { if (!l.href) ev.preventDefault(); l.onClick(); });
      s.append(" ", a);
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
  const when = (d) => d.generated_kst.slice(5).replace("-", "/");
  let busy = false, lastCheck = Date.now();
  function setBusy(b) {
    busy = b;
    const btn = $("btn-refresh");
    btn.disabled = b; btn.classList.toggle("spin", b);
  }
  const nowLink = (repo) => repo ? [{ text: "GitHub에서 지금 계산", href: actionsUrl(repo), onClick: () => watchForNew(repo) }] : [];

  // 지금 화면 데이터가 최신인지 한 줄로 알려 준다
  function summary(changed) {
    const repo = repoOf(D), prev = prevRun(D), next = nextRun(D), gen = new Date(D.generated_utc);
    const base = `(미국 ${mdw(D.us_date)} 종가 · 계산 ${when(D)})`;
    if (prev && gen < prev) {
      // GitHub 예약 실행은 보통 30분~1시간 늦게 시작한다(실측 24~61분). 2시간이 지나도 없으면 실패나 누락으로 본다
      const late = (Date.now() - prev.getTime()) / 60000;
      if (late > 120) return status(`예정된 ${kstLabel(prev)} 자동 계산이 2시간 넘게 반영되지 않았습니다 ${base}. GitHub 지연이나 데이터 수집 실패일 수 있습니다.`, "warn",
        repo ? [{ text: "실행 기록 보기", href: actionsUrl(repo) }, ...nowLink(repo)] : []);
      return status(`${changed ? "새 계산 결과로 바꿨습니다" : "지금 나와 있는 가장 최근 결과입니다"} ${base}. ${kstLabel(prev)} 예정 자동 계산은 아직 반영 전입니다(GitHub에서 보통 30분~1시간 늦게 시작).`, "ok", nowLink(repo));
    }
    status(`${changed ? "새 계산 결과로 바꿨습니다" : "최신 결과입니다"} ${base}.` + (next ? ` 다음 자동 계산은 ${kstLabel(next)} 이후입니다.` : ""), "ok", nowLink(repo));
  }

  // GitHub에서 돌고 있는 계산이 끝날 때까지 지켜보다가 새 결과를 불러온다
  async function watchRun(repo, run) {
    const t0 = Date.now(), before = D.generated_utc, sec = () => Math.round((Date.now() - t0) / 1000);
    let apiOk = true;
    while (Date.now() - t0 < 8 * 60000) {
      if (apiOk && run.status === "completed") break;
      status((!apiOk || run.status === "in_progress" ? "GitHub에서 최신 데이터로 계산하는 중" : "GitHub 계산 순서를 기다리는 중") +
        `… ${sec()}초. 끝나면 자동으로 바뀝니다(보통 1~3분).`, null, [{ text: "진행 상황", href: run.html_url }]);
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
    if (D.generated_utc !== before) return status(`새로 계산한 결과로 바꿨습니다 (미국 ${mdw(D.us_date)} 종가 · 계산 ${when(D)}).`, "ok");
    if (!done) return status("계산이 아직 끝나지 않았습니다. 잠시 뒤 다시 눌러 주세요.", "warn", [{ text: "진행 상황", href: run.html_url }]);
    if (run.conclusion && run.conclusion !== "success") return status("GitHub 계산이 실패했습니다. 화면은 지난 결과 그대로입니다.", "err", [{ text: "실행 기록 보기", href: run.html_url }]);
    status("계산은 끝났지만 새 결과가 아직 없습니다. 1~2분 뒤 다시 눌러 보세요.", "warn", [{ text: "실행 기록 보기", href: run.html_url }]);
  }

  async function refresh() {
    if (busy) return;
    setBusy(true);
    try {
      status("최신 계산 결과를 확인하는 중…");
      const changed = apply(await fromPages());
      lastCheck = Date.now();
      const repo = repoOf(D);
      let run = null;
      if (repo) { try { run = (await recentRuns(repo)).find((x) => x.status !== "completed") || null; } catch (e) { /* 확인 못 하면 일정만 안내 */ } }
      if (run) await watchRun(repo, run);
      else summary(changed);
    } catch (e) {
      const msg = location.protocol === "file:" ? "미리보기 파일에서는 새로고침이 동작하지 않습니다. 배포된 페이지에서 눌러 주세요."
        : e instanceof TypeError ? "서버에 연결하지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요."
        : `최신 계산 결과를 불러오지 못했습니다 (${e.message || e}).`;
      status(msg, "err");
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
      status("열린 GitHub 화면에서 'Run workflow'를 누르세요. 계산이 시작되면 여기서 끝날 때까지 지켜보다가 자동으로 바꿉니다.");
      let run = null;
      while (!run && Date.now() - t0 < 10 * 60000) {
        await sleep(20000);
        try { run = (await recentRuns(repo)).find((x) => new Date(x.created_at).getTime() >= t0 - 60000) || null; }
        catch (e) { status("GitHub 상태를 확인하지 못했습니다(조회 한도). 계산이 끝난 뒤 새로고침을 눌러 주세요.", "warn"); return; }
      }
      if (!run) { status("새 계산이 시작되지 않았습니다. GitHub에서 Run workflow를 눌렀는지 확인해 주세요.", "warn", nowLink(repo)); return; }
      await watchRun(repo, run);
    } finally {
      setBusy(false);
    }
  }

  // 열어 둔 동안: 화면으로 돌아오거나 5분마다 새 결과가 있는지 조용히 확인한다 (GitHub 조회 한도는 쓰지 않음)
  async function autoCheck() {
    if (busy || document.hidden || !D || window.__DASH_DATA__ || Date.now() - lastCheck < 4 * 60000) return;
    lastCheck = Date.now();
    try { if (apply(await fromPages())) status(`새 계산 결과가 나와 자동으로 바꿨습니다 (미국 ${mdw(D.us_date)} 종가 · 계산 ${when(D)}).`, "ok"); else renderStamp(D); }
    catch (e) { /* 조용히 무시 */ }
  }

  // ---------------------------------------------------------------- 시작
  async function main() {
    let d = window.__DASH_DATA__ || null, offline = false;
    if (!d) {
      try { d = await fromPages(); remember(d); }
      catch (e) { d = cached(); offline = true; if (!d) { $("stamp").textContent = "데이터를 불러오지 못했습니다: " + e; return; } }
    }
    renderAll(d);
    $("btn-refresh").addEventListener("click", refresh);
    document.addEventListener("visibilitychange", autoCheck);
    setInterval(autoCheck, 5 * 60000);
    if (offline) status("인터넷에 연결되지 않아 마지막으로 받은 결과를 보여 줍니다.", "warn");
    try { localStorage.removeItem("nd2x.gh"); } catch (e) { /* 예전 토큰 기능의 흔적 정리 */ }
  }
  main();
})();
