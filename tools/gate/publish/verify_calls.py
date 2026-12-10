# Compare the publish_files calls recorded in the session transcript with send.json.
# usage: python verify_calls.py <transcript.jsonl> [n]   (n = how many of the latest calls to show)
import json, os, sys

transcript, here = sys.argv[1], os.path.dirname(os.path.abspath(__file__))
show = int(sys.argv[2]) if len(sys.argv) > 2 else 3
plan = json.load(open(os.path.join(here, "send.json"), encoding="utf-8"))
expected = {x["as"]: x["path"] for x in plan["send"]}

calls, results = [], {}
with open(transcript, encoding="utf-8") as f:
    for line in f:
        try:
            o = json.loads(line)
        except Exception:
            continue
        content = (o.get("message") or {}).get("content")
        if not isinstance(content, list):
            continue
        for c in content:
            if not isinstance(c, dict):
                continue
            if c.get("type") == "tool_use" and str(c.get("name", "")).endswith("publish_files"):
                calls.append(c)
            if c.get("type") == "tool_result":
                body = c.get("content")
                text = body if isinstance(body, str) else "".join(
                    p.get("text", "") for p in body if isinstance(p, dict))
                results[c.get("tool_use_id")] = text

sent_ok = {}
for c in calls[-show:]:
    inp = c.get("input") or {}
    files = inp.get("files") or []
    if isinstance(files, str):
        files = json.loads(files)
    remove = inp.get("remove") or []
    if isinstance(remove, str):
        remove = json.loads(remove)
    res = results.get(c.get("id"), "")
    ok = "nothing was published" not in res and "error" not in res[:40].lower() and res != ""
    bad = [x for x in files if expected.get(x.get("as")) != x.get("path")]
    dup = len(files) - len({x.get("as") for x in files})
    print(f"call: base={inp.get('base_version')} mode={inp.get('mode')} files={len(files)} remove={len(remove)} "
          f"wrong-or-unexpected={len(bad)} duplicates={dup} published={'yes' if ok else 'no'}")
    for x in bad[:10]:
        print("   MISMATCH:", x)
    if remove:
        print("   remove == plan:", sorted(remove) == sorted(plan["remove"]))
    if ok:
        for x in files:
            sent_ok[x["as"]] = x["path"]
        try:
            r = json.loads(res[: res.index("}") + 1]) if res.strip().startswith("{") else {}
        except Exception:
            r = {}
        print("   result:", res[:300].replace(chr(10), " "))
missing = [a for a in expected if a not in sent_ok]
print("published so far (from successful calls among those shown):", len(sent_ok), " still to send:", len(missing))
json.dump(missing, open(os.path.join(here, "missing.json"), "w", encoding="utf-8"))
