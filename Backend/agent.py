"""Agente AguaFlow: interpreta el pedido (Gemini o regex) y negocia (determinista)."""

import json
import logging
import os
import re
from decimal import Decimal

from common import money

log = logging.getLogger(__name__)

FIELDS = ("liters", "zone", "time_window", "max_budget")

# ---------------------------------------------------------------- parse
_PROMPT = """Extrae de este pedido de agua (pipa) en español SOLO un JSON con las claves:
"liters" (entero, litros totales o null), "zone" (colonia/alcaldía o null),
"time_window" (texto corto como "hoy 4-7pm" o null), "max_budget" (número en pesos o null).
Si un dato no aparece explícito usa null. NO inventes ni supongas valores.
Responde únicamente el JSON, sin texto adicional.

Pedido: """


def _to_number(s: str):
    """'5,000' -> 5000 ; '1.500' (miles) -> 1500 ; '2.5' -> 2.5"""
    s = s.strip().replace(" ", "")
    if re.fullmatch(r"\d{1,3}(,\d{3})+(\.\d+)?", s):
        s = s.replace(",", "")
    elif re.fullmatch(r"\d{1,3}(\.\d{3})+", s):
        s = s.replace(".", "")
    else:
        s = s.replace(",", ".") if re.fullmatch(r"\d+,\d{1,2}", s) else s.replace(",", "")
    try:
        return float(s)
    except ValueError:
        return None


def _clean(d: dict) -> dict:
    out = {"liters": None, "zone": None, "time_window": None, "max_budget": None}
    try:
        v = d.get("liters")
        if v is not None and not isinstance(v, bool) and float(v) > 0:
            out["liters"] = int(round(float(v)))
    except (TypeError, ValueError):
        pass
    try:
        v = d.get("max_budget")
        if v is not None and not isinstance(v, bool) and float(v) > 0:
            f = float(v)
            out["max_budget"] = int(f) if f == int(f) else f
    except (TypeError, ValueError):
        pass
    for k in ("zone", "time_window"):
        v = d.get(k)
        if isinstance(v, str) and v.strip() and v.strip().lower() not in ("null", "none"):
            out[k] = v.strip()[:120]
    out["missing"] = [k for k in FIELDS if out[k] is None]
    return out


_NUM = r"\d[\d.,]*"
_STOP = {
    "entre", "desde", "de", "a", "para", "hoy", "mañana", "manana", "por", "con", "max",
    "máximo", "maximo", "hasta", "y", "antes", "después", "despues", "pasado", "el", "la",
    "los", "las", "que", "si", "pero", "tengo", "necesitamos", "necesito", "presupuesto",
    "tope", "no", "al", "se", "lunes", "martes", "miércoles", "miercoles", "jueves",
    "viernes", "sábado", "sabado", "domingo", "esta", "este", "somos", "son", "total",
}


def _fb_liters(t: str):
    m = re.search(rf"({_NUM})\s*(mil\b)?\s*(?:litros?|lts?\b|lt\b|l\b)", t, re.I)
    if not m:
        return None
    n = _to_number(m.group(1))
    if n is None:
        return None
    if m.group(2):
        n *= 1000
    n = int(round(n))
    return n if n > 0 else None


def _fb_budget(t: str):
    pats = [
        rf"\$\s*({_NUM})\s*(mil\b)?",
        rf"(?:m[aá]ximo|max\.?|presupuesto|tope|hasta|no\s+m[aá]s\s+de|menos\s+de)\D{{0,25}}?({_NUM})\s*(mil\b)?(?!\s*(?:litros?|lts?\b|l\b))",
        rf"({_NUM})\s*(mil\b)?\s*(?:pesos|mxn|mn)\b",
    ]
    for p in pats:
        for m in re.finditer(p, t, re.I):
            after = t[m.end():m.end() + 12].lower()
            if re.match(r"\s*(litros?|lts?\b|l\b)", after):
                continue
            n = _to_number(m.group(1))
            if n is None or n <= 0:
                continue
            if m.group(2):
                n *= 1000
            return int(n) if n == int(n) else n
    return None


def _fb_zone(t: str):
    for m in re.finditer(
        r"\b(?:en|zona|colonia|col\.|alcald[ií]a|delegaci[oó]n)\s+(?:(?:la|el|los|las)\s+)?([A-Za-zÁÉÍÓÚÜÑáéíóúüñ][\wÁÉÍÓÚÜÑáéíóúüñ.]*(?:\s+[\wÁÉÍÓÚÜÑáéíóúüñ.]+){0,3})",
        t,
        re.I,
    ):
        words = []
        for w in m.group(1).split():
            wl = w.lower().strip(".,;")
            if wl in _STOP and words and not (wl in ("de", "del", "la", "las", "el", "los") and False):
                break
            if wl in _STOP and not words:
                break
            if re.match(r"\d", w):
                break
            words.append(w.strip(",;"))
        if not words:
            continue
        # no tratar "en la tarde", "en total", etc. como zona
        if words[0].lower() in {"tarde", "noche", "mañana", "manana", "total", "pipa", "litros", "pesos"}:
            continue
        zone = " ".join(words).strip(".")
        return zone.title() if zone.islower() else zone
    return None


def _fb_time(t: str):
    low = t.lower()
    day = None
    for d in ("pasado mañana", "pasado manana", "hoy", "mañana", "manana", "lunes", "martes",
              "miércoles", "miercoles", "jueves", "viernes", "sábado", "sabado", "domingo"):
        if re.search(rf"\b{d}\b", low):
            day = d.replace("manana", "mañana")
            break
    rng = None
    m = re.search(
        r"(?:entre|de|desde)?\s*(?:las\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm|h|hrs)?\s*(?:y|a|al?|-|–)\s*(?:las\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm|h|hrs)?(?!\d)",
        low,
    )
    if m and (m.group(3) or m.group(6) or re.search(r"(entre|de|desde)\s+(las\s+)?\d", low[max(0, m.start() - 1):m.end()])):
        a = m.group(1) + (":" + m.group(2) if m.group(2) else "")
        b = m.group(4) + (":" + m.group(5) if m.group(5) else "")
        suf = m.group(6) or m.group(3) or ""
        suf2 = suf if suf in ("am", "pm") else ("h" if suf else "")
        s1 = m.group(3) if m.group(3) in ("am", "pm") else ""
        rng = f"{a}{s1 if s1 != suf2 else ''}-{b}{suf2}"
    else:
        m = re.search(r"\ba\s+las\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm|h|hrs)?", low)
        if m:
            rng = f"{m.group(1)}{':' + m.group(2) if m.group(2) else ''}{m.group(3) if m.group(3) in ('am', 'pm') else ''}"
            rng = "a las " + rng
    part = None
    for p in ("por la mañana", "por la manana", "en la mañana", "por la tarde", "en la tarde",
              "por la noche", "en la noche", "temprano", "mediodía", "mediodia"):
        if p in low:
            part = p
            break
    pieces = [x for x in (day, rng, part if not rng else None) if x]
    return " ".join(pieces) if pieces else None


def _fallback_parse(text: str) -> dict:
    return _clean(
        {
            "liters": _fb_liters(text),
            "zone": _fb_zone(text),
            "time_window": _fb_time(text),
            "max_budget": _fb_budget(text),
        }
    )


def _gemini_parse(text: str) -> dict:
    from google import genai  # import perezoso: solo si hay key

    client = genai.Client(api_key=os.environ["GEMINI_API_KEY"])
    resp = client.models.generate_content(
        model=os.environ.get("GEMINI_MODEL", "gemini-3.5-flash-lite"),
        contents=_PROMPT + text,
        config={"response_mime_type": "application/json"},
    )
    raw = (resp.text or "").strip()
    raw = re.sub(r"^```(?:json)?|```$", "", raw, flags=re.M).strip()
    data = json.loads(raw)
    if isinstance(data, list) and data:
        data = data[0]
    if not isinstance(data, dict):
        raise ValueError("Gemini no devolvió un objeto JSON")
    return _clean(data)


def parse(text) -> dict:
    text = (text or "").strip() if isinstance(text, str) else ""
    if not text:
        return _clean({})
    if os.environ.get("GEMINI_API_KEY"):
        try:
            return _gemini_parse(text)
        except Exception as exc:  # red, cuota, JSON inválido...
            log.warning("Gemini falló, usando parser de respaldo: %s", exc)
    return _fallback_parse(text)


# ---------------------------------------------------------------- negociación
def negotiate(providers, liters, max_budget):
    """Negociación determinista de 3 rondas. Devuelve (best | None, log)."""
    liters = int(liters)
    budget = money(max_budget) if max_budget is not None else None
    entries = []
    finals = []
    for p in sorted(providers, key=lambda x: x["id"]):
        pid = p["id"]
        min_total = money(p["min_total"])
        base = money(Decimal(str(p["fixed_fee"])) + Decimal(str(p["price_per_1000"])) * liters / 1000)
        offer = base
        entries.append({"provider_id": pid, "round": 1, "offer": offer,
                        "message": f"Precio inicial: ${offer:,.2f} por {liters:,} L."})
        for rnd in (2, 3):
            already_floor = offer <= min_total
            ask = money(offer * Decimal("0.90"))
            new = min(offer, max(min_total, ask))
            if already_floor:
                msg = f"Ya estoy en mi precio mínimo de ${offer:,.2f}; no puedo bajar más."
                new = offer
            elif new == min_total and ask < min_total:
                msg = (f"Pediste ${ask:,.2f}; lo más bajo que puedo es ${new:,.2f} "
                       f"(precio mínimo).")
            else:
                msg = f"Pediste ${ask:,.2f}; acepto bajar a ${new:,.2f}."
            offer = new
            entries.append({"provider_id": pid, "round": rnd, "offer": offer, "message": msg})
        finals.append((offer, pid, p))
    best = None
    if budget is not None:
        ok = [f for f in finals if f[0] <= budget]
        if ok:
            offer, pid, p = min(ok, key=lambda f: (f[0], f[1]))
            best = {"provider_id": pid, "provider_name": p.get("name"), "total": offer}
    return best, entries
