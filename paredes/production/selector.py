"""Selector de partidas «buenas para video» (Shorts del pozo).

Corre (o lee) un lote por variante y elige semilla + punto de corte con un criterio ESCRITO:
  1. Final ajustado: victoria con energía final < 10, o derrota con el muro final bajo 5 %.
  2. Clip de 30–45 s (desde el corte hasta el final, más los 4 s de pantalla final).
  3. La pelea final (llegada al muro → final) pesa ≤ 30 % del clip.
  4. Antes del muro, dentro del clip, se ve al menos una mejora ganada (no energía) y una perdida.
Puntaje: más ajustado (menos energía / menos muro) y más mejoras ganadas/perdidas a la vista.

Uso:
  python3 production/selector.py --variantes production/variantes-pozo.json --semillas 120 --desde 1 \
      --procesos 8 --out salida/selector [--solo-leer]
Escribe <out>/candidatos.json (todas las que pasan, por variante) e imprime las mejores.
"""
import argparse, json, os, subprocess, sys

HOLD = 4.0


def evaluar(r):
    """Devuelve el mejor corte que cumple el criterio, o None."""
    if r.get("llega_muro_s", -1) < 0 or r["result"] not in ("victoria", "derrota"):
        return None
    if r["result"] == "victoria" and not r["energia_fin"] < 10:
        return None
    if r["result"] == "derrota" and not r["muro_final_frac"] < 0.05:
        return None
    fin, llega = float(r["s"]), float(r["llega_muro_s"])
    pelea = fin - llega
    mejor = None
    for desde in range(int(fin + HOLD - 45), int(fin + HOLD - 30) + 1):
        if desde < 0:
            continue
        largo = fin - desde + HOLD
        if not (30 <= largo <= 45) or pelea / largo > 0.30:
            continue
        gan = [m for m in r["mejoras"] if desde + 1.5 <= m[0] < llega and m[1] != "energia"]
        per = [m for m in r["perdidas"] if desde + 1.5 <= m[0] < llega]
        if not gan or not per:
            continue
        ajuste = (10 - r["energia_fin"]) / 10 if r["result"] == "victoria" else (0.05 - r["muro_final_frac"]) / 0.05
        puntaje = round(2 * ajuste + 0.4 * min(len(gan), 4) + 0.6 * min(len(per), 3) - abs(largo - 36) / 20, 3)
        c = {"semilla": r["seed"], "resultado": r["result"], "desde_s": desde, "largo_s": round(largo, 1),
             "pelea_s": round(pelea, 1), "pelea_frac": round(pelea / largo, 3), "fin_s": fin,
             "energia_fin": r["energia_fin"], "muro_frac": r["muro_final_frac"], "hash": r["hash"],
             "ganadas": [m[1] for m in gan], "perdidas": [m[1] for m in per], "puntaje": puntaje}
        if mejor is None or c["puntaje"] > mejor["puntaje"]:
            mejor = c
    return mejor


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--variantes", required=True)
    ap.add_argument("--semillas", type=int, default=120)
    ap.add_argument("--desde", type=int, default=1)
    ap.add_argument("--procesos", type=int, default=os.cpu_count() or 2)
    ap.add_argument("--out", default="salida/selector")
    ap.add_argument("--solo-leer", action="store_true")
    a = ap.parse_args()
    raiz = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    variantes = json.load(open(a.variantes))
    os.makedirs(a.out, exist_ok=True)
    todos = {}
    for v in variantes:
        dir_v = os.path.abspath(os.path.join(a.out, v["nombre"]))
        res = os.path.join(dir_v, "resultados.jsonl")
        if not a.solo_leer:
            env = dict(os.environ, PERFIL=v.get("perfil", "pozo"), OV=json.dumps(v.get("ov", {}), separators=(",", ":")))
            subprocess.run([os.path.join(raiz, "production/run_batch.sh"), str(a.semillas), str(a.desde), str(a.procesos), dir_v],
                           env=env, check=True, stdout=subprocess.DEVNULL)
        rs = [json.loads(l) for l in open(res)]
        cands = sorted(filter(None, (evaluar(r) for r in rs)), key=lambda c: -c["puntaje"])
        for c in cands:
            c["variante"] = v["nombre"]
        todos[v["nombre"]] = {"variante": v, "n": len(rs), "candidatos": cands}
        vic = sum(1 for c in cands if c["resultado"] == "victoria")
        print(f"{v['nombre']}: {len(cands)} de {len(rs)} pasan ({vic} victorias, {len(cands) - vic} derrotas)")
        for c in cands[:4]:
            print(f"   semilla {c['semilla']:>4} {c['resultado']:<9} corte {c['desde_s']:>3}s clip {c['largo_s']}s pelea {c['pelea_frac']:.0%} "
                  f"E {c['energia_fin']} muro {c['muro_frac']:.1%} +{','.join(c['ganadas'])} -{','.join(c['perdidas'])} p={c['puntaje']}")
    json.dump(todos, open(os.path.join(a.out, "candidatos.json"), "w"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    sys.exit(main())
