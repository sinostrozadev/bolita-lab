"""Lee el registro del sintetizador (t,clave,frecuencia,dB,voces) y verifica:
notas contra la tabla pentatónica de Do (Do Re Mi Sol La en cualquier octava), golpes por segundo y voces simultáneas."""
import math, sys, collections
PENT = {0, 2, 4, 7, 9}
tramos = []; cur = None
for line in open(sys.argv[1]):
    line = line.strip()
    if not line:
        continue
    if line.startswith("#tramo"):
        cur = {"meta": line, "ev": []}; tramos.append(cur); continue
    t, k, f, db, v = line.split(",")
    cur["ev"].append((float(t), k, float(f), float(db), int(v)))
ev = [e for tr in tramos for e in tr["ev"]]
fuera = collections.Counter(); notas = collections.Counter()
for t, k, f, db, v in ev:
    if f <= 0:
        continue  # ruido (sin altura)
    semi = 12 * math.log2(f / 261.63)
    r = round(semi)
    if abs(semi - r) > 0.1 or (r % 12) not in PENT:
        fuera[(k, round(f, 1), round(semi, 2))] += 1
    else:
        notas[{0: "Do", 2: "Re", 4: "Mi", 7: "Sol", 9: "La"}[r % 12]] += 1
print("sonidos registrados:", len(ev), "· tramos:", len(tramos), "·", "; ".join(tr["meta"][7:] for tr in tramos))
print("notas por grado:", dict(notas))
print("fuera de la pentatónica:", sum(fuera.values()), dict(list(fuera.items())[:8]))
# densidad: sonidos por segundo dentro de cada tramo
por_s = collections.Counter()
for i, tr in enumerate(tramos):
    for e in tr["ev"]:
        por_s[(i, int(e[0]))] += 1
vals = sorted(por_s.values())
if vals:
    q = lambda p: vals[min(len(vals) - 1, int(p * len(vals)))]
    print(f"sonidos por segundo: mediana {q(0.5)} · p90 {q(0.9)} · máx {vals[-1]}")
vs = sorted(e[4] for e in ev)
if vs:
    print(f"voces simultáneas al disparar: mediana {vs[len(vs)//2]} · p90 {vs[int(0.9*len(vs))]} · máx {vs[-1]}")
