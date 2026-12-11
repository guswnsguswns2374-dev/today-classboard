import hashlib, json, os, struct, sys
src, dst = sys.argv[1], sys.argv[2]
files = sorted(f for f in os.listdir(src) if os.path.isfile(os.path.join(src, f)))
entries, blobs, off = {}, [], 0
for f in files:
    data = open(os.path.join(src, f), 'rb').read()
    h = hashlib.sha256(data).hexdigest()
    entries[f] = {"size": len(data), "integrity": {"algorithm": "SHA256", "hash": h, "blockSize": 4194304,
                  "blocks": [hashlib.sha256(data[i:i+4194304]).hexdigest() for i in range(0, max(len(data),1), 4194304)]},
                  "offset": str(off)}
    blobs.append(data); off += len(data)
js = json.dumps({"files": entries}, separators=(',', ':'), ensure_ascii=False).encode('utf-8')
pad = (4 - len(js) % 4) % 4
header_pickle = struct.pack('<II', 4 + len(js) + pad, len(js)) + js + b'\0' * pad
out = struct.pack('<II', 4, len(header_pickle)) + header_pickle + b''.join(blobs)
open(dst, 'wb').write(out)
print("packed", files, len(out))
