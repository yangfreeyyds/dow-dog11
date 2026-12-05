"""冒烟测试：验证服务可用性、双引擎延迟、音色覆盖。"""
import json
import sys
import time
import urllib.request

BASE = "http://127.0.0.1:9880"


def get(path, timeout=60):
    with urllib.request.urlopen(BASE + path, timeout=timeout) as r:
        return r.read()


def post(path, payload, timeout=120):
    req = urllib.request.Request(
        BASE + path,
        data=json.dumps(payload).encode(),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    t0 = time.time()
    with urllib.request.urlopen(req, timeout=timeout) as r:
        data = r.read()
        hdr = {k.lower(): v for k, v in r.headers.items()}
    return data, hdr, round((time.time() - t0) * 1000)


def main():
    print("=" * 60)
    h = json.loads(get("/health"))
    print(f"服务版本 {h['version']} · 默认引擎 {h['default_engine']}")
    for name, info in h["engines"].items():
        flag = "✓" if info["ready"] else "✗"
        print(f"  {flag} {name:<8} {info['voices']:>3} 音色  {info.get('error') or ''}")
    print("=" * 60)

    text = "您好，我是雅迪导购小雅，这款车续航八十公里。"

    for eng, voice in (("kokoro", "zf_001"), ("edge", "zh-CN-XiaoxiaoNeural")):
        info = h["engines"].get(eng, {})
        if not info.get("ready"):
            print(f"[skip] {eng} 未就绪")
            continue
        try:
            data, hdr, total = post("/tts", {"text": text, "voice": voice, "engine": eng})
            size = len(data)
            synth = hdr.get("x-synth-ms", "?")
            dur = hdr.get("x-duration", "?")
            rtf = hdr.get("x-rtf", "?")
            print(f"[{eng}] {size//1024}KB · 合成{synth}ms · 端到端{total}ms · {dur}s音频 · RTF {rtf}")
        except Exception as e:
            print(f"[{eng}] 失败：{e}")

    # 缓存验证
    try:
        _d, hdr, total = post("/tts", {"text": text, "voice": "zf_001", "engine": "kokoro"})
        print(f"[cache] {hdr.get('x-cache')} · {total}ms")
    except Exception as e:
        print(f"[cache] 失败：{e}")

    # 音色数量
    v = json.loads(get("/voices"))
    fem = sum(1 for x in v["voices"] if x.get("gender") == "female")
    mal = sum(1 for x in v["voices"] if x.get("gender") == "male")
    print(f"[voices] 共 {v['count']} 个（女 {fem} / 男 {mal}）")
    print("=" * 60)
    print("OK")


if __name__ == "__main__":
    try:
        main()
    except urllib.error.URLError as e:
        print(f"服务未启动：{e}")
        sys.exit(1)