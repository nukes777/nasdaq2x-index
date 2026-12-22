#!/usr/bin/env python3
"""나스닥 2배 투자 대시보드 - 데이터 수집과 지표 계산.

GitHub Actions에서 평일 하루 7번 실행되어 docs/data/latest.json 을 만든다.
API 키가 필요 없는 무료 소스만 쓴다 (Yahoo Finance 차트 API, FRED CSV).

판단 규칙의 숫자는 config/settings.json 에서 바꾼다.
"""
import io
import json
import math
import os
import sys
import time
import datetime as dt
from statistics import NormalDist

import numpy as np
import pandas as pd
import requests

try:
    import holidays  # 한국 공휴일(대체공휴일 포함). 없으면 날짜가 고정된 공휴일만 쓴다
except ImportError:
    holidays = None

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SETTINGS = os.path.join(ROOT, "config", "settings.json")
OFFICIAL = os.path.join(ROOT, "config", "ci_official.json")
OUT = os.path.join(ROOT, "docs", "data", "latest.json")
WORKFLOW = os.path.join(ROOT, ".github", "workflows", "update-data.yml")

# 브라우저인 척하지 않고 이 프로그램 이름을 그대로 밝힌다 (Yahoo는 크롬 흉내 요청에 429를 돌려준다).
UA = {"User-Agent": "nasdaq-dashboard/1.0"}
ND = NormalDist()
KST = dt.timezone(dt.timedelta(hours=9))
WARN = []


def warn(msg, err=None):
    """화면 경고는 짧게, 자세한 오류는 실행 기록(Actions 로그)에만 남긴다."""
    WARN.append(msg)
    if err is not None:
        print(f"[detail] {msg} <- {err!r}"[:600], file=sys.stderr)

ETFS = {
    "tiger": {"symbol": "418660.KS", "code": "418660", "name": "TIGER 미국나스닥100레버리지(합성)", "short": "TIGER"},
    "kodex": {"symbol": "409820.KS", "code": "409820", "name": "KODEX 미국나스닥100레버리지(합성 H)", "short": "KODEX(H)"},
}


# ----------------------------------------------------------------------------- fetch
def _get(url, params=None, tries=3, timeout=40):
    last = None
    for i in range(tries):
        try:
            r = requests.get(url, params=params, headers=UA, timeout=timeout)
            if r.status_code == 200:
                return r
            last = f"HTTP {r.status_code}"
            time.sleep((20 if r.status_code == 429 else 4) * (i + 1))  # 429: 요청 제한 → 길게 쉼
        except requests.RequestException as e:  # 네트워크 일시 오류: 재시도
            last = repr(e)
            time.sleep(4 * (i + 1))
    raise RuntimeError(f"{url} 실패: {last}")


# 테스트용: DASH_OFFLINE_DIR 에 미리 받아 둔 파일이 있으면 네트워크 대신 그 파일을 읽는다.
OFFLINE = os.environ.get("DASH_OFFLINE_DIR")
OFFLINE_FILES = {"^IXIC": "yh_IDX_IXIC.json", "^NDX": "yh_IDX_NDX.json", "KRW=X": "yh_KRW_X.json",
                 "418660.KS": "yh_418660.KS.json", "409820.KS": "yh_409820.KS.json"}


def yahoo(symbol, rng):
    """Yahoo 일봉 -> DataFrame(open, high, low, close), 거래소 현지 날짜 인덱스."""
    if OFFLINE:
        res = json.load(open(os.path.join(OFFLINE, OFFLINE_FILES[symbol]), encoding="utf-8"))
    else:
        url = "https://query1.finance.yahoo.com/v8/finance/chart/" + requests.utils.quote(symbol)
        q = {"interval": "1d", "includeAdjustedClose": "true"}
        if rng == "max":  # range=max 는 일봉 대신 분기봉을 돌려준다 → 시작·끝 날짜를 직접 준다
            q.update(period1=str(int(pd.Timestamp("1971-01-01", tz="UTC").timestamp())), period2=str(int(time.time()) + 86400))
        else:
            q["range"] = rng
        res = _get(url, q).json()
    res = res["chart"]["result"][0]
    gran = res["meta"].get("dataGranularity", "1d")
    if gran != "1d":  # 일봉이 아니면 지표가 틀어진다 → 실패로 보고 대체 소스를 쓴다
        raise RuntimeError(f"{symbol}: 일봉이 아닌 데이터({gran})")
    tz = res["meta"].get("exchangeTimezoneName", "UTC")
    idx = (pd.to_datetime(res["timestamp"], unit="s", utc=True)
           .tz_convert(tz).normalize().tz_localize(None))
    q = res["indicators"]["quote"][0]
    df = pd.DataFrame({k: q.get(k) for k in ("open", "high", "low", "close")}, index=idx)
    # Yahoo가 마지막 날 종가만 비워서 줄 때가 있다 → 같은 날의 최종 체결가로 채운다
    mt, mp = res["meta"].get("regularMarketTime"), res["meta"].get("regularMarketPrice")
    if len(df) and mt and mp and pd.isna(df["close"].iloc[-1]):
        if pd.Timestamp(mt, unit="s", tz="UTC").tz_convert(tz).normalize().tz_localize(None) == df.index[-1]:
            df.iloc[-1, df.columns.get_loc("close")] = float(mp)
    df = df[~df.index.duplicated(keep="last")].dropna(subset=["close"]).astype(float)
    # 장중 미완성 봉 제거 (미국 지수·한국 ETF). 환율은 실시간 값 그대로 쓴다.
    close_hm = {"America/New_York": (16, 20), "Asia/Seoul": (15, 40)}.get(tz)
    if close_hm and len(df) and not OFFLINE:
        now = pd.Timestamp.now(tz=tz)
        if df.index[-1] == now.normalize().tz_localize(None) and (now.hour, now.minute) < close_hm:
            df = df.iloc[:-1]
    return df


def fred(series, quick=False):
    # FRED는 GitHub 서버의 자동 요청에 응답하지 않을 때가 많다 → 짧게 시도하고 넘어간다
    if OFFLINE:
        df = pd.read_csv(os.path.join(OFFLINE, f"fred_{series}.csv"))
    else:
        r = _get("https://fred.stlouisfed.org/graph/fredgraph.csv", {"id": series},
                 tries=1 if quick else 2, timeout=15 if quick else 25)
        df = pd.read_csv(io.StringIO(r.text))
    df.columns = ["date", "v"]
    df["date"] = pd.to_datetime(df["date"])
    df["v"] = pd.to_numeric(df["v"], errors="coerce")
    return df.dropna().set_index("date")["v"]


def close_series(symbol, rng, fred_id=None):
    try:
        return yahoo(symbol, rng)["close"], "Yahoo Finance"
    except Exception as e:
        if not fred_id:
            raise
        warn(f"{symbol} 값을 Yahoo에서 받지 못해 FRED {fred_id} 값을 썼어요.", e)
        return fred(fred_id), f"FRED {fred_id}"


# ----------------------------------------------------------------------------- helpers
def phi(x):
    return 0.5 * (1.0 + math.erf(x / math.sqrt(2.0)))


def rnd(x, k=2):
    if x is None or (isinstance(x, float) and (math.isnan(x) or math.isinf(x))):
        return None
    return round(float(x), k)


def d2s(d):
    return pd.Timestamp(d).strftime("%Y-%m-%d")


# ----------------------------------------------------------------------------- 한국 거래일
KR_FIXED = {(1, 1), (3, 1), (5, 1), (5, 5), (6, 6), (7, 17), (8, 15), (10, 3), (10, 9), (12, 25)}
_kr_year = {}


def krx_closed(d):
    """한국거래소 휴장일: 주말, 공휴일(대체공휴일·선거일 포함), 노동절, 연말 마지막 평일."""
    d = pd.Timestamp(d).date()
    if d.weekday() >= 5 or (d.month, d.day) == (5, 1):
        return True
    last = dt.date(d.year, 12, 31)
    while last.weekday() >= 5:
        last -= dt.timedelta(days=1)
    if d == last:
        return True
    if holidays is None:
        return (d.month, d.day) in KR_FIXED
    if d.year not in _kr_year:
        _kr_year[d.year] = holidays.country_holidays("KR", years=d.year)
    return d in _kr_year[d.year]


def next_kr_day(us_date):
    """미국 날짜의 종가를 보고 살 수 있는 첫 한국 거래일."""
    d = pd.Timestamp(us_date) + pd.Timedelta(days=1)
    while krx_closed(d):
        d += pd.Timedelta(days=1)
    return d


def wilder_rsi(c, n):
    d = c.diff()
    up = d.clip(lower=0).ewm(alpha=1 / n, adjust=False).mean()
    dn = (-d.clip(upper=0)).ewm(alpha=1 / n, adjust=False).mean()
    return 100 - 100 / (1 + up / dn)


# ----------------------------------------------------------------------------- 준수지수 (복제)
def ci_model(ix, cfg, official):
    """비공개 원식을 공개값으로 역산한 근사치: 고정 출발점 확률분포 속 현재 위치(상위 %)."""
    o = ix.index.searchsorted(pd.Timestamp(cfg["origin"]))
    lp = np.log(ix.values)
    lp0 = lp[o]

    def prev_close(kst_date):  # 한국 날짜 발표값 = 그 전 미국 종가 기준
        return ix.index.searchsorted(pd.Timestamp(kst_date)) - 1

    def ci_at(t, m, s):
        n = t - o
        return 100.0 * (1.0 - phi((lp[t] - lp0 - m * n) / (s * math.sqrt(n))))

    m, s = cfg["m_daily"], cfg["s_daily"]
    pts = [(v["date"], float(v["value"])) for v in official.get("values", [])]
    calib = [(d, v) for d, v in pts if d >= cfg["calibrate_since"] and prev_close(d) > o]
    source = "기본값"
    if cfg.get("auto_calibrate") and len(calib) >= cfg["calibrate_min_points"]:
        T = np.array([prev_close(d) for d, _ in calib])
        n = T - o
        y = (lp[T] - lp0) / np.sqrt(n)
        X = np.column_stack([np.sqrt(n), [ND.inv_cdf(1 - v / 100) for _, v in calib]])
        (m2, s2), *_ = np.linalg.lstsq(X, y, rcond=None)
        last = len(ix) - 1
        shift = abs(ci_at(last, m2, s2) - ci_at(last, m, s))
        if s2 > 0 and shift <= cfg["calibrate_max_shift_pp"]:
            m, s, source = float(m2), float(s2), f"공식값 {len(calib)}개로 자동 보정"
        else:
            WARN.append(f"준수지수 자동 보정 결과가 기본값과 {shift:.2f}%p 달라서 쓰지 않았어요. 입력한 공식값을 확인해 주세요.")

    check = []
    for d, v in pts:
        t = prev_close(d)
        if t <= o:
            continue
        check.append({"date": d, "official": v, "model": rnd(ci_at(t, m, s)),
                      "err": rnd(ci_at(t, m, s) - v), "used": d >= cfg["calibrate_since"]})
    used = [c["err"] for c in check if c["used"]]
    last = len(ix) - 1
    n = last - o
    sdn = s * math.sqrt(n)
    val = ci_at(last, m, s)
    fair = math.exp(lp0 + m * n)
    z = cfg["zones"]
    # 반올림은 화면에서 한 번만 한다: 정수로 줄여 저장하면 다시 계산할 때 끝자리가 1씩 틀어진다
    levels = {str(c): rnd(math.exp(lp0 + m * n + ND.inv_cdf(1 - c / 100) * sdn), 2) for c in z + [50]}
    ago = {}
    for lab, k in (("1주 전", 5), ("1개월 전", 21), ("3개월 전", 63)):
        if last - k > o:
            ago[lab] = rnd(ci_at(last - k, m, s), 1)
    hist = [[d2s(ix.index[t]), rnd(ci_at(t, m, s), 2)] for t in range(max(o + 1, last - 130), last + 1)]
    return {
        "at": lambda us_date: ci_at(ix.index.searchsorted(pd.Timestamp(us_date), side="right") - 1, m, s),   # 과거 날짜의 값 (저장하지 않음)
        "value": rnd(val, 1), "value_raw": rnd(val, 3), "date": d2s(ix.index[-1]),
        "index_close": rnd(ix.iloc[-1], 2), "fair": rnd(fair, 2), "premium_pct": rnd((ix.iloc[-1] / fair - 1) * 100, 1),
        "levels": levels, "ago": ago, "history": hist,
        "calibration": {"source": source, "m_daily": m, "s_daily": s,
                         "mean_abs_err": rnd(np.mean(np.abs(used)), 2) if used else None,
                         "max_abs_err": rnd(np.max(np.abs(used)), 2) if used else None,
                         "n_used": len(used), "check": check},
    }


def ci_zone(v, zones):
    """공식 7구간(준수성가 2025년 영상): 경계 6개로 0~6 번호를 돌려준다. 낮을수록 과열."""
    for i, b in enumerate(zones):
        if v < b:
            return i
    return len(zones)


def zone_nav(ci, zones, names):
    """지금 구간의 위아래 경계와, 그 경계에 해당하는 나스닥 종합 가격."""
    i, lv, px = ci["zone"], ci["levels"], ci["index_close"]
    nav = {}
    if i > 0:      # 가격이 오르면 더 과열 쪽 구간으로
        b = zones[i - 1]
        nav["hotter"] = {"name": names[i - 1], "ci": b, "level": lv[str(b)], "dist_pct": rnd((lv[str(b)] / px - 1) * 100, 1)}
    if i < len(zones):   # 가격이 내리면 저평가 쪽 구간으로
        b = zones[i]
        nav["cooler"] = {"name": names[i + 1], "ci": b, "level": lv[str(b)], "dist_pct": rnd((lv[str(b)] / px - 1) * 100, 1)}
    f = ci["fair"] / px
    nav["to_fair"] = {"index_pct": rnd((f - 1) * 100, 1), "lev2_pct": rnd((f * f - 1) * 100, 0)}
    return nav


# ----------------------------------------------------------------------------- 웅덩이 단계 (나스닥100)
def pond_engine(px, cfg):
    c = px["close"]
    w1, w2, w3 = cfg["ma"]
    ma = {1: c.rolling(w1).mean(), 2: c.rolling(w2).mean(), 3: c.rolling(w3).mean()}
    rsi = wilder_rsi(c, cfg["rsi_period"])
    rearm = 1 + cfg["rearm_pct"] / 100
    start = int(np.argmax(ma[3].notna().values))
    armed = {1: True, 2: True, 3: True, 4: True}
    last_fire = {1: None, 2: None, 3: None, 4: None}
    fires = []
    for t in range(start, len(c)):
        p = c.iloc[t]
        for k in (1, 2, 3):
            m = ma[k].iloc[t]
            if p <= m:
                if armed[k]:
                    fires.append((t, k)); last_fire[k] = t; armed[k] = False
            elif p > m * rearm:
                armed[k] = True
        r = rsi.iloc[t]
        if p <= ma[3].iloc[t] and r < cfg["rsi_buy"]:
            if armed[4]:
                fires.append((t, 4)); last_fire[4] = t; armed[4] = False
        elif r > cfg["rsi_rearm"]:
            armed[4] = True

    L = len(c) - 1
    p = c.iloc[L]
    r = rsi.iloc[L]
    names = {1: f"{w1}일선", 2: f"{w2}일선", 3: f"{w3}일선"}
    stages = []
    for k in (1, 2, 3, 4):
        days = cfg["days"][str(k)]
        if k < 4:
            m = ma[k].iloc[L]
            cond = bool(p <= m)
            # dist: 선에서 지금 가격까지, to_line: 지금 가격에서 선까지 (분모가 달라 값이 조금 다르다)
            info = {"line": names[k], "line_value": rnd(m, 4), "dist_pct": rnd((p / m - 1) * 100, 1),
                    "to_line_pct": rnd((m / p - 1) * 100, 1), "rearm_value": rnd(m * rearm, 4)}
            trigger = f"{names[k]} 터치"
        else:
            cond = bool(p <= ma[3].iloc[L] and r < cfg["rsi_buy"])
            info = {"line": f"{names[3]} 아래 + RSI {cfg['rsi_buy']} 미만", "rsi": rnd(r, 1),
                    "below_ma": bool(p <= ma[3].iloc[L])}
            trigger = f"{names[3]} 아래 + RSI {cfg['rsi_buy']} 미만"
        lf = last_fire[k]
        # 나눠 사는 날은 화면이 할 일을 알려 주는 한국 장으로 센다: 미국 종가가 새로 나온 다음 첫 한국 장.
        # 한국이 쉬는 날과, 미국이 쉬어서 새 종가가 없는 다음 날은 건너뛰므로 몫이 빠지지 않는다.
        # 도중에 선 위로 회복해도 시작한 분할 매수는 끝까지 이어 간다.
        day = None if lf is None else len({next_kr_day(d) for d in c.index[lf:]})
        stages.append({
            "id": k, "trigger": trigger, "days": days, "armed": armed[k], "cond_now": cond,
            "last_fire": None if lf is None else d2s(c.index[lf]),
            "sessions_since": None if lf is None else L - lf,
            "window_active": day is not None and day <= days,
            "window_day": day,
            **info,
        })
    depth = 0
    for k in (1, 2, 3):
        if p <= ma[k].iloc[L]:
            depth = k
    if stages[3]["cond_now"]:
        depth = 4
    hi = c.iloc[max(0, L - 251):L + 1].max()
    n0 = max(0, L - 125)
    chart = {
        "dates": [d2s(d) for d in c.index[n0:]],
        "close": [rnd(x) for x in c.iloc[n0:]],
        "ma20": [rnd(x, 4) for x in ma[1].iloc[n0:]],
        "ma60": [rnd(x, 4) for x in ma[2].iloc[n0:]],
        "ma120": [rnd(x, 4) for x in ma[3].iloc[n0:]],
        "fires": [{"date": d2s(c.index[t]), "stage": k, "close": rnd(c.iloc[t])} for t, k in fires if t >= n0],
    }
    return {
        "date": d2s(c.index[L]), "close": rnd(p), "rsi": rnd(r, 1),
        "high_52w": rnd(hi), "from_high_pct": rnd((p / hi - 1) * 100, 1),
        "depth": depth, "stages": stages,
        "new_today": [s["id"] for s in stages if s["window_day"] == 1],   # 다음 한국 장에서 처음 살 수 있는 신호
        "chart": chart,
    }


# ----------------------------------------------------------------------------- 환율과 ETF 배분
def fx_engine(fx, ndx_close, cfg, dff, krc):
    fx = fx.dropna()
    last = float(fx.iloc[-1])
    y1 = fx.iloc[-250:]
    y3 = fx.iloc[-750:]
    z1 = (last - y1.mean()) / y1.std()
    pct1 = float((y1 < last).mean() * 100)
    pct3 = float((y3 < last).mean() * 100)
    # 자연 헤지: 최근 26주 나스닥100 vs 원/달러 주간 수익률 상관 (아직 안 끝난 이번 주는 뺀다: 이름표가 날마다 흔들리지 않게)
    wk = pd.concat([ndx_close.resample("W-FRI").last(), fx.resample("W-FRI").last()], axis=1, sort=True).dropna()
    wk = wk[wk.index <= ndx_close.index[-1]]
    wr = np.log(wk).diff().dropna().iloc[-cfg["hedge_weeks"]:]
    corr = float(wr.iloc[:, 0].corr(wr.iloc[:, 1])) if len(wr) > 10 else float("nan")
    if corr <= -0.2:
        hedge = ("working", "작동", "나스닥이 빠질 때 원화가 약해져 TIGER 손실을 덜어주는 관계가 유지되고 있습니다.")
    elif corr < 0:
        hedge = ("weak", "약화", "나스닥과 환율의 반대 움직임이 약해졌습니다.")
    else:
        hedge = ("broken", "붕괴", "나스닥 하락과 원화 강세가 같이 오고 있습니다. TIGER가 이중으로 손실을 볼 수 있습니다.")

    tiger = cfg["base_tiger"]
    tilt, why = "neutral", "환율이 극단 구간이 아니어서 기본 비율을 씁니다."
    if z1 >= cfg["z"] and pct3 >= cfg["pct_high"]:
        tiger, tilt, why = cfg["tilt_when_high"], "high", "환율이 3년 기준 최상단입니다. 환헤지형(KODEX H) 비중을 늘립니다."
    elif z1 <= -cfg["z"] and pct3 <= cfg["pct_low"]:
        if hedge[0] == "broken":
            why = "환율은 최하단이지만 자연 헤지가 깨져 있어 TIGER 쏠림 없이 기본 비율을 유지합니다."
        else:
            tiger, tilt, why = cfg["tilt_when_low"], "low", "환율이 3년 기준 최하단입니다. 환노출형(TIGER) 비중을 늘립니다."

    carry = None
    try:
        us, kr = float(dff.iloc[-1]), float(krc.iloc[-1])
        gap = 2 * (us - kr)
        carry = {"us_rate": rnd(us), "us_date": d2s(dff.index[-1]), "kr_rate": rnd(kr), "kr_date": d2s(krc.index[-1]),
                 "kodex_vs_tiger_pp": rnd(-gap, 1)}
    except Exception:
        pass
    return {
        "usdkrw": rnd(last), "date": d2s(fx.index[-1]),
        "chg_1d_pct": rnd((last / fx.iloc[-2] - 1) * 100),
        "mean_1y": rnd(y1.mean()), "min_1y": rnd(y1.min()), "max_1y": rnd(y1.max()),
        "z_1y": rnd(z1), "pct_1y": rnd(pct1, 0), "pct_3y": rnd(pct3, 0),
        "split": {"tiger": tiger, "kodex": 100 - tiger}, "tilt": tilt, "split_reason": why,
        "hedge": {"corr": rnd(corr), "state": hedge[0], "label": hedge[1], "text": hedge[2]},
        "carry": carry, "band": cfg["band"],
    }


def etf_prices():
    out = {}
    for key, e in ETFS.items():
        try:
            df = yahoo(e["symbol"], "1mo")
            c = df["close"]
            out[key] = {**{k: e[k] for k in ("code", "name", "short")}, "price": rnd(c.iloc[-1], 0),
                        "date": d2s(c.index[-1]), "chg_pct": rnd((c.iloc[-1] / c.iloc[-2] - 1) * 100)}
        except Exception as ex:
            warn(f"{e['short']} 가격을 받지 못했어요. 살 주식 수는 계산하지 못해요.", ex)
            out[key] = {**{k: e[k] for k in ("code", "name", "short")}, "price": None, "date": None, "chg_pct": None}
    return out


# ----------------------------------------------------------------------------- 종합 판단
def decide(ci, zi, pond, fx, plan, pond_cfg, names, zone_at=None):
    """zone_at(미국 날짜) → 그날의 구간 번호. 신호가 난 날의 구간으로 살 비율을 정하고 끝까지 유지한다."""
    P = plan[zi]
    fr = P["stages"]
    st = {s["id"]: s for s in pond["stages"]}
    order = lambda l: (l["fired"], l["stage"])   # 먼저 난 신호부터 대기 현금을 배정한다
    legs, ended = [], []
    if P["deploy"] < 1 and any(v > 0 for v in fr.values()):   # 전액 투입·매수 중단 구간에서는 나눠 살 것이 없다
        for k in (1, 2, 3, 4):
            s = st[k]
            if not s["last_fire"]:
                continue
            f = plan[zone_at(s["last_fire"]) if zone_at else zi]["stages"][str(k)]
            if f > 0:
                (legs if s["window_active"] else ended).append(
                    {"stage": k, "fraction": f, "days": s["days"], "day": s["window_day"], "fired": s["last_fire"]})
        legs.sort(key=order)
        # 나눠 사는 도중에 온 나중 신호가 먼저 끝난 경우(3차 5일 중에 4차를 하루에 산 때 등): 하루 몫을 구하는 데 필요하다
        ended = sorted((l for l in ended if legs and order(l) > order(legs[0])), key=order)
    new = [l for l in legs if l["day"] == 1]
    spent = [{"stage": k, "fired": st[k]["last_fire"], "fraction": fr[str(k)]}
             for k in (1, 2, 3, 4) if not st[k]["armed"] and st[k]["last_fire"]]

    # 다음 신호: 켜져 있는 1~3차 가운데 지금 가격에서 가장 가까운 선. 없으면 4차
    nxt = None
    if all(v == 0 for v in fr.values()):
        nxt = {"stage": None, "text": f"{names[zi]} 구간에서는 웅덩이 신호가 와도 사지 않습니다", "dist_pct": None}
    else:
        ready = [st[k] for k in (1, 2, 3) if st[k]["armed"] and not st[k]["cond_now"] and fr[str(k)] > 0]
        if ready:
            s = max(ready, key=lambda q: q["line_value"])
            nxt = {"stage": s["id"], "text": f"{s['id']}차: 나스닥100이 {s['line']}({s['line_value']:,.0f})까지 내려오면",
                   "line": s["line"], "level": s["line_value"], "dist_pct": s["to_line_pct"]}
        elif st[4]["armed"] and not st[4]["cond_now"] and fr["4"] > 0:
            nxt = {"stage": 4, "text": (f"4차: RSI가 {pond_cfg['rsi_buy']} 아래로 내려가면 (현재 {st[4]['rsi']})"
                                        if st[4]["below_ma"] else
                                        f"4차: {st[3]['line']} 아래에서 RSI가 {pond_cfg['rsi_buy']} 미만이면"),
                   "dist_pct": None}

    if new:
        ks = "·".join(f"{l['stage']}차" for l in new)
        state, head = "NEW", f"새 매수 신호: 웅덩이 {ks}"
    elif legs:
        ks = " · ".join(f"{l['stage']}차 {l['day']}/{l['days']}일차" for l in legs)
        state, head = "SPLIT", f"분할 매수 진행 중 ({ks})"
    elif P["deploy"] >= 1:
        state, head = "DEPLOY", f"{names[zi]}: 대기 현금 전부 투입"
    elif P["dca"] == "buy":
        state, head = "DCA", f"{names[zi]}: 적립 매수"
    else:
        state, head = "WAIT", f"{names[zi]}: " + ("매수 중단" if zi == 0 else "매수 쉬기" if P["dca"] == "hold" else "매수 대기")

    dca_text = {"hold": "월 적립금은 대기 현금으로 모아 두세요.",
                "half": "월 적립금은 절반만 사고, 절반은 대기 현금으로 모아 두세요.",
                "buy": "월 적립금은 받는 대로 바로 사세요."}[P["dca"]]
    reasons = [
        {"k": "준수지수", "v": f"{ci['value']}% · {ci['zone_label']}"},
        {"k": "웅덩이", "v": (f"{pond['depth']}차 구간" if pond["depth"] else "신호 없음") +
                           f" · 나스닥100 고점 대비 {pond['from_high_pct']}%".replace("-", "−")},
        {"k": "환율", "v": f"{fx['usdkrw']:,.0f}원 · TIGER {fx['split']['tiger']} : KODEX(H) {fx['split']['kodex']}"},
    ]
    return {"state": state, "headline": head, "zone": zi, "zone_label": names[zi],
            "legs": legs, "ended": ended, "spent": spent, "next": nxt,
            "dca": {"mode": P["dca"], "text": dca_text}, "deploy": P["deploy"],
            "review_holdings": bool(P.get("review_holdings")), "split": fx["split"], "reasons": reasons}


def previous_carry(max_days=60):
    """금리를 못 받았을 때: 지난 계산의 헤지 비용을 그대로 쓴다 (금리 날짜가 너무 오래됐으면 버린다)."""
    try:
        c = json.load(open(OUT, encoding="utf-8"))["fx"]["carry"]
        if c and (dt.date.today() - dt.date.fromisoformat(c["us_date"])).days <= max_days:
            return c
    except Exception:
        pass
    return None


def schedule_utc():
    """워크플로 파일의 예약 실행(cron, UTC)을 그대로 읽어 화면에 '다음 자동 계산' 시각을 보여 준다."""
    try:
        import re
        return re.findall(r'^\s*-\s*cron:\s*"([^"]+)"', open(WORKFLOW, encoding="utf-8").read(), re.M)
    except OSError:
        return []


# ----------------------------------------------------------------------------- main
def main():
    S = json.load(open(SETTINGS, encoding="utf-8"))
    official = json.load(open(OFFICIAL, encoding="utf-8")) if os.path.exists(OFFICIAL) else {"values": []}

    ix, ix_src = close_series(S["ci"]["index"], "max", "NASDAQCOM")
    try:
        ndx = yahoo(S["pond"]["index"], "3y")
        ndx_src = "Yahoo Finance"
    except Exception as e:
        warn("나스닥100 값을 Yahoo에서 받지 못해 FRED 값을 썼어요.", e)
        ndx = fred("NASDAQ100").to_frame("close")
        ndx_src = "FRED NASDAQ100"
    fx, fx_src = close_series("KRW=X", "5y", "DEXKOUS")
    rates_ok = True
    try:
        dff = fred("DFF", quick=True)
        krc = fred("IRSTCI01KRM156N", quick=True)
    except Exception as e:  # 헤지 비용은 참고용이라 화면 경고 없이 지난 값을 쓴다
        print(f"[detail] 금리 데이터(FRED)를 받지 못함 → 지난 값 사용 <- {e!r}"[:600], file=sys.stderr)
        dff = krc = pd.Series(dtype=float)
        rates_ok = False

    ci = ci_model(ix, S["ci"], official)
    names = S["ci"]["zone_names"]
    zi = ci_zone(ci["value_raw"], S["ci"]["zones"])
    ci.update({"zone": zi, "zone_label": names[zi]})
    ci["nav"] = zone_nav(ci, S["ci"]["zones"], names)
    pond = pond_engine(ndx, S["pond"])
    fxo = fx_engine(fx, ndx["close"], S["fx"], dff, krc)
    if not rates_ok and fxo["carry"] is None:
        fxo["carry"] = previous_carry()
    etf = etf_prices()
    ci_on = ci.pop("at")
    dec = decide(ci, zi, pond, fxo, S["plan"], S["pond"], names, lambda d: ci_zone(ci_on(d), S["ci"]["zones"]))

    us_date = pond["date"]
    if ci["date"] != us_date:
        WARN.append(f"나스닥 종합({ci['date']})과 나스닥100({us_date})의 기준일이 달라요.")
    # 미국 평일로 센다: 휴일 하루와 아직 안 끝난 오늘 장까지는 정상(2일)
    behind = int(np.busday_count(us_date, pd.Timestamp.now(tz="America/New_York").date()))
    if behind > 2:
        WARN.append(f"미국 지수가 평일 기준 {behind}일 전 값이에요. 수집이 늦어지고 있는지 확인해 주세요.")

    now = dt.datetime.now(dt.timezone.utc)
    out = {
        "schema": 1,
        "repo": os.environ.get("GITHUB_REPOSITORY") or S.get("repo"),
        "generated_utc": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "generated_kst": now.astimezone(KST).strftime("%Y-%m-%d %H:%M"),
        "us_date": us_date,
        "trade_date_kr": d2s(next_kr_day(us_date)),
        "schedule_utc": schedule_utc(),
        "decision": dec, "ci": ci, "pond": pond, "fx": fxo, "etf": etf,
        "criteria": {"ci_zones": S["ci"]["zones"], "ci_zone_names": names, "plan": S["plan"], "pond": S["pond"], "fx": S["fx"]},
        "sources": {"ci": ix_src + " ^IXIC", "pond": ndx_src + " ^NDX", "fx": fx_src + " USD/KRW",
                    "rates": "FRED DFF, IRSTCI01KRM156N", "etf": "Yahoo Finance (KRX)"},
        "warnings": WARN,
    }
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    tmp = OUT + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, OUT)
    print(f"[ok] {OUT}  US {us_date}  CI {ci['value']}% ({names[zi]})  depth {pond['depth']}  "
          f"FX {fxo['usdkrw']}  -> {dec['state']}: {dec['headline']}")
    for w in WARN:
        print("[warn]", w)


if __name__ == "__main__":
    try:
        main()
    except Exception as e:  # 실패하면 이전 latest.json 을 그대로 둔다
        print("[error]", e, file=sys.stderr)
        sys.exit(1)
