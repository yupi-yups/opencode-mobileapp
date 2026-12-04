"""Busca un elemento en el volcado de uiautomator y muestra el centro "x y".

Uso: python3 buscar.py ui.xml <testID o texto>
Coincide por resource-id (testID de React Native), texto o descripción.
"""
import re
import sys
import xml.etree.ElementTree as ET

path, target = sys.argv[1], sys.argv[2]
# "~texto" busca nodos cuyo texto contenga "texto"; "=id" imprime el texto de ese nodo.
contains = target.startswith("~")
show_text = target.startswith("=")
if contains or show_text:
    target = target[1:]
try:
    root = ET.parse(path).getroot()
except Exception:
    sys.exit(0)

for node in root.iter("node"):
    rid = node.get("resource-id", "")
    if contains:
        hit = target in (node.get("text") or "")
    else:
        hit = rid == target or rid.endswith(":id/" + target) or node.get("text") == target or node.get("content-desc") == target or node.get("hint") == target
    if hit and show_text:
        print(node.get("text") or "")
        break
    if hit:
        m = re.match(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", node.get("bounds", ""))
        if m:
            x1, y1, x2, y2 = map(int, m.groups())
            print((x1 + x2) // 2, (y1 + y2) // 2)
            break
