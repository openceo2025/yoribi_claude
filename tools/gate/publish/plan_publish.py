# Plan the republish: compare what the artifact holds now (the last list_files result in the
# session transcript) with the local set to publish (publish.json), by path and sha256.
# Writes send.json (list of {as, path} still to send) and prints the names in batches.
import hashlib, json, os, sys

transcript, here = sys.argv[1], os.path.dirname(os.path.abspath(__file__))
want = json.load(open(os.path.join(here, "publish.json"), encoding="utf-8"))

calls, results = {}, {}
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
            if c.get("type") == "tool_use" and str(c.get("name", "")).endswith("list_files"):
                calls[c.get("id")] = True
            if c.get("type") == "tool_result" and c.get("tool_use_id") in calls:
                body = c.get("content")
                text = body if isinstance(body, str) else "".join(
                    p.get("text", "") for p in body if isinstance(p, dict))
                results[c.get("tool_use_id")] = text
last = list(results.values())[-1]
remote = json.loads(last)
have = {f["path"]: f for f in remote["files"]}
print("remote version:", remote.get("version"), "remote files:", len(have))

def sha(p):
    h = hashlib.sha256()
    with open(p, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()

send, same = [], []
for it in want:
    r = have.get(it["as"])
    if r and r.get("sha256") == sha(it["path"]) and r.get("size") == os.path.getsize(it["path"]):
        same.append(it["as"])
    else:
        send.append(it)
wanted = {it["as"] for it in want}
remove = sorted(p for p in have if p not in wanted)
print("expected:", len(want), " already there and identical:", len(same), " to send:", len(send), " to remove:", len(remove))
print("remove:", json.dumps(remove))
json.dump({"send": send, "remove": remove, "same": same}, open(os.path.join(here, "send.json"), "w", encoding="utf-8"), indent=0)
size = sum(os.path.getsize(x["path"]) for x in send)
print("send bytes:", size, "=", round(size / 1048576, 2), "MB")
