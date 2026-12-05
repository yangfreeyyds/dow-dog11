"""
下载 Kokoro 中文模型与全部音色（走 hf-mirror，国内可达）。

用法：
    ./.venv/Scripts/python.exe download_models.py

下载内容（约 363MB）：
    models/kokoro/kokoro-v1_1-zh.pth   模型权重 327MB
    models/kokoro/config.json          模型配置
    models/kokoro/voices/*.pt          100 个中文音色，每个 512KB
"""
from __future__ import annotations

import concurrent.futures as cf
import json
import sys
import urllib.request
from pathlib import Path

REPO = "hexgrad/Kokoro-82M-v1.1-zh"
MIRROR = "https://hf-mirror.com"
ROOT = Path(__file__).resolve().parent
OUT = ROOT / "models" / "kokoro"
VOICES = OUT / "voices"

# 模型权重若下到一半中断，重下前先校验大小
EXPECTED_PTH_SIZE = 327_247_856


def _url(rel: str) -> str:
    return f"{MIRROR}/{REPO}/resolve/main/{rel}"


def _download(rel: str, dest: Path, retries: int = 3) -> tuple[str, str]:
    """
    下载单个文件。

    注意：hf-mirror 会拦截 urllib 的默认 User-Agent 并返回 403，
    必须显式带一个常规 UA，否则 config.json 这类小文件会静默失败。
    """
    if dest.exists() and dest.stat().st_size > 1024:
        return rel, "skip"
    dest.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(_url(rel), headers={"User-Agent": "Mozilla/5.0 (compatible; kokoro-dl/1.0)"})
    for attempt in range(retries):
        try:
            with urllib.request.urlopen(req, timeout=120) as r, open(dest, "wb") as f:
                while True:
                    chunk = r.read(1 << 20)
                    if not chunk:
                        break
                    f.write(chunk)
            if dest.stat().st_size == 0:
                raise IOError("下载内容为空")
            return rel, "ok"
        except Exception as e:
            if attempt == retries - 1:
                # 失败时清掉半截文件，避免下次被误判为已完成
                try:
                    dest.unlink(missing_ok=True)
                except Exception:
                    pass
                return rel, f"fail: {str(e)[:60]}"
    return rel, "fail"


def list_voice_files() -> list[str]:
    """从镜像的模型 API 取音色文件清单。"""
    url = f"{MIRROR}/api/models/{REPO}"
    try:
        with urllib.request.urlopen(url, timeout=30) as r:
            data = json.loads(r.read())
        return [
            f["rfilename"]
            for f in data.get("siblings", [])
            if f["rfilename"].startswith("voices/") and f["rfilename"].endswith(".pt")
        ]
    except Exception as e:
        print(f"取音色清单失败：{e}")
        print("退回到内置清单（100 个中文音色）")
        zf = ["zf_001", "zf_002", "zf_003", "zf_004", "zf_005", "zf_006", "zf_007", "zf_008",
              "zf_017", "zf_018", "zf_019", "zf_021", "zf_022", "zf_023", "zf_024", "zf_026",
              "zf_027", "zf_028", "zf_032", "zf_036", "zf_038", "zf_039", "zf_040", "zf_042",
              "zf_043", "zf_044", "zf_046", "zf_047", "zf_048", "zf_049", "zf_051", "zf_059",
              "zf_060", "zf_067", "zf_070", "zf_071", "zf_072", "zf_073", "zf_074", "zf_075",
              "zf_076", "zf_077", "zf_078", "zf_079", "zf_083", "zf_084", "zf_085", "zf_086",
              "zf_087", "zf_088", "zf_090", "zf_092", "zf_093", "zf_094", "zf_099"]
        zm = ["zm_009", "zm_010", "zm_011", "zm_012", "zm_013", "zm_014", "zm_015", "zm_016",
              "zm_020", "zm_025", "zm_029", "zm_030", "zm_031", "zm_033", "zm_034", "zm_035",
              "zm_037", "zm_041", "zm_045", "zm_050", "zm_052", "zm_053", "zm_054", "zm_055",
              "zm_056", "zm_057", "zm_058", "zm_061", "zm_062", "zm_063", "zm_064", "zm_065",
              "zm_066", "zm_068", "zm_069", "zm_080", "zm_081", "zm_082", "zm_089", "zm_091",
              "zm_095", "zm_096", "zm_097", "zm_098", "zm_100"]
        return [f"voices/{v}.pt" for v in zf + zm]


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    print("=" * 58)
    print("  Kokoro 中文模型下载（hf-mirror）")
    print("=" * 58)

    # 1. 模型权重
    pth = OUT / "kokoro-v1_1-zh.pth"
    if pth.exists() and pth.stat().st_size == EXPECTED_PTH_SIZE:
        print(f"[skip] 模型权重已存在（{pth.stat().st_size // 1024 // 1024}MB）")
    else:
        if pth.exists():
            print(f"[warn] 权重大小不符（{pth.stat().st_size}），重新下载")
            pth.unlink()
        print("[1/3] 下载模型权重 327MB …")
        rel, st = _download("kokoro-v1_1-zh.pth", pth)
        if st.startswith("fail"):
            print(f"  失败：{st}")
            return 1
        if pth.stat().st_size != EXPECTED_PTH_SIZE:
            print(f"  警告：大小 {pth.stat().st_size} 与预期 {EXPECTED_PTH_SIZE} 不符，建议删除后重下")
        print(f"  完成 {pth.stat().st_size // 1024 // 1024}MB")

    # 2. config
    print("[2/3] 下载 config.json …")
    _rel, st = _download("config.json", OUT / "config.json")
    if st.startswith("fail"):
        print(f"  失败：{st}")
        return 1
    print("  完成")

    # 3. 音色
    files = list_voice_files()
    print(f"[3/3] 下载音色 {len(files)} 个 …")
    results: list[tuple[str, str]] = []
    with cf.ThreadPoolExecutor(8) as ex:
        futs = [ex.submit(_download, rel, VOICES / rel.split("/")[-1]) for rel in files]
        for i, f in enumerate(cf.as_completed(futs), 1):
            results.append(f.result())
            if i % 20 == 0:
                print(f"  {i}/{len(files)} …")

    ok = sum(1 for _, s in results if s in ("ok", "skip"))
    bad = [(r, s) for r, s in results if s.startswith("fail")]
    print(f"\n音色：成功 {ok} / {len(files)}")
    if bad:
        print("失败清单：")
        for r, s in bad[:10]:
            print(f"  {r}: {s}")
        return 1

    total = sum(f.stat().st_size for f in OUT.rglob("*") if f.is_file())
    print(f"总计 {total // 1024 // 1024}MB → {OUT}")
    print("\n下一步：./.venv/Scripts/python.exe server.py")
    return 0


if __name__ == "__main__":
    sys.exit(main())