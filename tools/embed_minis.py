#!/usr/bin/env python3
"""Genera ejemplos/*.fmv desde ejemplos/fuentes/*.dsp.js y los incluye como mini VST integrados en www/app.js.
Uso: python3 tools/embed_minis.py"""
import json, re, os
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = lambda *a: os.path.join(root, *a)
def p(id, name, mn, mx, df, unit='', curve=1):
    d = {"id": id, "name": name, "min": mn, "max": mx, "def": df, "unit": unit}
    if curve != 1: d["curve"] = curve
    return d
violin = {"fmv": 1, "name": "Mini Violín", "author": "Flora Ensamble", "kind": "instrument",
  "desc": "Violín monofónico por modelado físico (guía de ondas + fricción de arco)",
  "params": [
    p("bow", "Presión arco", 0, 1, 0.5, "%"), p("speed", "Veloc. arco", 0, 1, 0.6, "%"),
    p("pos", "Pos. arco", 0.05, 0.5, 0.13), p("bright", "Brillo", 0, 1, 0.6, "%"),
    p("noise", "Ruido arco", 0, 1, 0.1, "%"), p("attack", "Ataque", 5, 500, 60, "ms", 2),
    p("release", "Release", 20, 1000, 150, "ms", 2), p("vibDepth", "Vib. prof.", 0, 100, 25, "ct"),
    p("vibRate", "Vib. veloc.", 2, 9, 5.5, "Hz"), p("vibDelay", "Vib. retardo", 0, 1500, 350, "ms"),
    p("glide", "Portamento", 0, 500, 80, "ms", 2), p("body", "Cuerpo", 0, 1, 0.5, "%"),
    p("tune", "Afinación", -50, 50, 0, "ct"), p("vol", "Nivel", 0, 1, 0.7, "%")],
  "dsp": open(P('ejemplos', 'fuentes', 'MiniViolin.dsp.js'), encoding='utf-8').read().strip()}
json.dump(violin, open(P('ejemplos', 'MiniViolin.fmv'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
files = ['MiniPluck.fmv', 'MiniViolin.fmv']
defs = [json.load(open(P('ejemplos', f), encoding='utf-8')) for f in files]
s = open(P('www', 'app.js'), encoding='utf-8').read()
new = 'const BUILTIN_MINIS = ' + json.dumps(defs, ensure_ascii=False) + ';'
s, n = re.subn(r'^const BUILTIN_MINIS = .*;$', lambda m: new, s, flags=re.M)
assert n == 1, 'no se encontró BUILTIN_MINIS'
open(P('www', 'app.js'), 'w', encoding='utf-8').write(s)
print('ok:', [d['name'] for d in defs])
