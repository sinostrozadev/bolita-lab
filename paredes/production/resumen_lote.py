#!/usr/bin/env python3
"""Resumen y ranking de un lote (resultados.jsonl). Solo biblioteca estándar.
Candidatas:
  - remontada: victoria con energía mínima < 20 (o perdió una mejora y ganó igual)
  - ajustada: victoria con < 25 de energía al final, o derrota con < 15 % del muro final en pie
Puntaje = tensión del final + mejoras vistas - tiempo muerto; duración ideal 70–110 s."""
import json, sys, statistics as st

rows = [json.loads(l) for l in open(sys.argv[1]) if l.strip()]
n = len(rows)
win = [r for r in rows if r["result"] == "victoria"]
lose = [r for r in rows if r["result"] == "derrota"]
other = [r for r in rows if r["result"] not in ("victoria", "derrota")]
def q(xs, p):
    xs = sorted(xs); return xs[min(len(xs) - 1, int(p * len(xs)))] if xs else 0
dur = [r["s"] for r in rows]
print(f"semillas={n} victorias={len(win)} ({100*len(win)/n:.0f} %) derrotas={len(lose)} otros={len(other)}")
print(f"duración s: mediana={st.median(dur):.1f} p10={q(dur,.1):.1f} p90={q(dur,.9):.1f} max={max(dur):.1f}")
rot = [r["paredes_rotas"] for r in rows]
print(f"paredes rotas: mediana={st.median(rot):.0f} p10={q(rot,.1)} p90={q(rot,.9)} (de ~{rows[0]['paredes_total']})")
print(f"daño final: mediana={st.median([r['dano_final'] for r in rows]):.0f}  nivel mediana={st.median([r['nivel'] for r in rows]):.0f}")
llega = [r for r in rows if r["llega_muro_s"] >= 0]
print(f"llegan al muro final: {len(llega)} ({100*len(llega)/n:.0f} %); llegada mediana {st.median([r['llega_muro_s'] for r in llega]) if llega else 0:.1f} s")
if lose:
    cerca = [r for r in lose if r["muro_final_frac"] < 0.15]
    print(f"derrotas con el muro final bajo 15 %: {len(cerca)} de {len(lose)} ({100*len(cerca)/len(lose):.0f} % de las derrotas); muro final dañado (<100 %): {len([r for r in lose if r['muro_final_frac']<1])}")
    print(f"derrotas: muro restante mediana {100*st.median([r['muro_final_frac'] for r in lose]):.0f} %  ·  energía 0 en s mediana {st.median([r['s'] for r in lose]):.1f}")
print(f"tiempo muerto (>1,5 s sin dañar nada) mediana {st.median([r['muerto_s'] for r in rows]):.1f} s  p90 {q([r['muerto_s'] for r in rows],.9):.1f}")
mej = [len([m for m in r["mejoras"] if m[1] != "energia"]) for r in rows]; per = [len(r["perdidas"]) for r in rows]
print(f"mejoras (sin contar energía) por partida mediana {st.median(mej):.0f} (p10 {q(mej,.1)}, p90 {q(mej,.9)}); perdidas por trampa mediana {st.median(per):.0f} (máx {max(per)})")
primera = [r["mejoras"][0][0] for r in rows if r["mejoras"]]
if primera: print(f"primera mejora en s mediana {st.median(primera):.1f}")
tipos = {}
for r in rows:
    for _, t in r["mejoras"]:
        tipos[t] = tipos.get(t, 0) + 1
print("mejoras por tipo:", ", ".join(f"{k} {v}" for k, v in sorted(tipos.items(), key=lambda x: -x[1])))

def score(r):
    s = 0.0
    if r["result"] == "victoria":
        s += 40 + max(0, 30 - r["energia_fin"]) + max(0, 25 - r["energia_min"]) + (20 if "remontada" in tag(r) else 0)
    elif r["result"] == "derrota" and r["llega_muro_s"] >= 0:
        s += 25 + 40 * (1 - min(1, r["muro_final_frac"] / 0.3))
    s += min(10, len(r["mejoras"])) * 1.5 + len(r["perdidas"]) * 3
    s -= r["muerto_s"] * 2
    if not 65 <= r["s"] <= 115:
        s -= 15
    return s

def tag(r):
    t = []
    if r["result"] == "victoria" and r["energia_min"] < 20 and r["energia_fin"] - r["energia_min"] >= 15: t.append("remontada")
    if (r["result"] == "victoria" and r["energia_fin"] < 25) or (r["result"] == "derrota" and r["muro_final_frac"] < 0.15): t.append("ajustada")
    return ",".join(t) or "-"

print(f"fracción del tiempo con energía < 50: mediana {st.median([r.get('bajo50_frac',0) for r in rows]):.2f}")
if rows[0].get("jefes"):
    print(f"muros jefe: {rows[0]['jefes']} por partida; rotos mediana {st.median([r['jefes_rotos'] for r in rows]):.0f}")
fin = [r["s"] - r["llega_muro_s"] for r in rows if r["llega_muro_s"] >= 0]
if fin:
    print(f"pelea con el muro final (desde que se ve hasta el fin): mediana {st.median(fin):.1f} s")
if fin:
    pf = [(r["s"] - r["llega_muro_s"]) / r["s"] for r in rows if r["llega_muro_s"] >= 0]
    print(f"pelea final / duración total: mediana {100*st.median(pf):.0f} %  p90 {100*q(pf,.9):.0f} %  (partidas con ≤ 25 %: {100*len([x for x in pf if x<=0.25])/len(pf):.0f} %)")
if rows[0].get("etapas", 1) > 1:
    E = rows[0]["etapas"]
    from collections import Counter
    cae = Counter(r["etapa_alcanzada"] for r in lose)
    print(f"etapas: {E}; derrotas por etapa: " + ", ".join(f"E{k}:{cae.get(k,0)}" for k in range(1, E + 1)))
    enm = len([r for r in lose if r.get("en_muro")])
    print(f"derrotas peleando contra el muro de su etapa: {enm} de {len(lose)}; muro de etapa bajo 15 %: {len([r for r in lose if r.get('en_muro') and r.get('muro_actual_frac',1)<0.15])}")
    print(f"duración min: mediana {st.median(dur)/60:.1f}  p10 {q(dur,.1)/60:.1f}  p90 {q(dur,.9)/60:.1f}  max {max(dur)/60:.1f}")
    print(f"escombros (contraataques) mediana {st.median([r.get('escombros',0) for r in rows]):.0f}")
print("\nTOP 12 candidatas (seed · resultado · s · rotas · E fin · E min · muro restante · mejoras/perdidas · muerto · etiqueta):")
for r in sorted(rows, key=score, reverse=True)[:12]:
    print(f"  {r['seed']:4d} {r['result']:9s} {r['s']:6.1f}s rotas={r['paredes_rotas']:4d} Efin={r['energia_fin']:5.1f} Emin={r['energia_min']:5.1f} "
          f"muro={100*r['muro_final_frac']:4.0f}% mej={len(r['mejoras']):2d}/{len(r['perdidas'])} muerto={r['muerto_s']:4.1f} {tag(r)} score={score(r):.0f}")
hs = {r["seed"]: r["hash"] for r in rows}
print(f"\nhashes distintos: {len(set(hs.values()))}/{n}")


def apuro_por_etapa(rs):
    """Mediana, por etapa, de la energía mínima dentro de la etapa (entre las partidas que la jugaron)."""
    import statistics as st
    n = max((len(r.get("e_min_etapas", [])) for r in rs), default=0)
    out = []
    for k in range(n):
        v = [r["e_min_etapas"][k] for r in rs if len(r.get("e_min_etapas", [])) > k]
        if v:
            out.append((k + 1, round(st.median(v), 1), len(v)))
    return out


if __name__ == "__main__" and len(sys.argv) > 1:
    _rs = [json.loads(l) for l in open(sys.argv[1])]
    if any("e_min_etapas" in r for r in _rs):
        print("apuro por etapa (mediana de la energía mínima · partidas): " + " · ".join(f"E{k} {m} ({n})" for k, m, n in apuro_por_etapa(_rs)))
