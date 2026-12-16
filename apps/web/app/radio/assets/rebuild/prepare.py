#!/usr/bin/env python3
"""Build a pinned CC0, mono signed PCM16-LE one-shot bank. No network at runtime."""
import argparse
import concurrent.futures
import hashlib
import json
import math
import os
from pathlib import Path
import re
import struct
import subprocess
from urllib.parse import quote

ROOT = Path(__file__).resolve().parent
SOURCES = ROOT / "source"
RAW = SOURCES / "selected"
OUT = ROOT / "pack"
RATE = 16000
SOURCESPEC = {
    "piano": {
        "repo": "sfzinstruments/Osiris_Piano",
        "commit": "18c6afccb60cff458edbf7c394571783e074e1e9",
        "creator": "Karoryfer Samples and Versilian Studios",
        "title": "Osiris Piano",
        "creatorUrl": "https://shop.karoryfer.com/pages/free-osiris-piano",
        "licensePath": "LICENSE",
    },
    "bass": {
        "repo": "sfzinstruments/karoryfer.sneakybass",
        "commit": "cc1a67e5c913678b85eaad1a3b5cb180d3be3e2d",
        "creator": "Karoryfer Samples",
        "title": "Sneakybass",
        "creatorUrl": "https://shop.karoryfer.com/pages/free-sneakybass",
        "licensePath": "LICENSE",
    },
    "brush": {
        "repo": "sfzinstruments/karoryfer.swirly-drums",
        "commit": "c40dafe0011cb2e54c0c220ff0fa308a11fc60f5",
        "creator": "Karoryfer Samples",
        "title": "Swirly Drums",
        "creatorUrl": "https://shop.karoryfer.com/pages/free-swirly-drums",
        "licensePath": "license",
    },
}
LICENSE_HASH = "a2010f343487d3f7618affe54f789f5487602331c0a8d03f49e9a7c547cf0499"
# Root keys come from upstream SFZ pitch_keycenter, not the filename's octave.
PIANO = ((48,"C2",1.01),(53,"F2",1.02),(57,"A2",1.03),(62,"D3",1.04),(67,"G3",1.04),(72,"C4",1.02),(77,"F4",0.98))
# Sneakybass SFZ uses keyboard mapping one octave higher than its recorded physical pitches.
BASS = ((36,"c3"),(39,"eb3"),(42,"gb3"),(45,"a3"),(48,"c4"),(51,"eb4"))
BRUSH = (
    ("sweep", "snare_stir/stir_dl2_rr{}.wav", "snare_stir_on_notes", 43, 0.46, 74),
    ("tap", "snare_main/snare_hit_vl3_rr{}_top.wav", "snare_main_top", 27, 0.22, 106),
    ("rim", "snare_edge/snare_edge_vl3_rr{}_top.wav", "snare_edge_top", 33, 0.20, 118),
    ("hat", "hat_foot/hh_foot_vl2_rr{}.wav", "hat_foot", 49, 0.18, 180),
)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def upstream(source, pathname):
    info = SOURCESPEC[source]
    return "https://github.com/" + info["repo"] + "/blob/" + info["commit"] + "/" + quote(pathname)


def git(source, *args):
    dirname = "brushes" if source == "brush" else source
    return subprocess.check_output(["git", "-C", str(SOURCES / dirname), *args])


def mapping(source, pathname, cache):
    name = source + "." + pathname.rsplit("/", 1)[-1]
    if name not in cache:
        cache[name] = git(source, "show", SOURCESPEC[source]["commit"] + ":" + pathname).decode()
    return cache[name]


def specs():
    items = []
    def add(source, art, id_, midi, vel, rr, pathname, mapname, cap, highpass_hz):
        items.append(dict(instrument=source, articulation=art, id=id_, midi=midi, velocity=vel,
                          rr=rr, path=pathname, mapping=mapname, capSeconds=cap, hpHz=highpass_hz))
    for midi, note, cap in PIANO:
        for layer, velocity in ((1,48),(2,80)):
            add("piano", "sustain", f"piano-{midi}-v{layer}", midi, velocity, 1,
                f"UC-Sus/A/Piano_UC-Sus_MicA_{note}_vl{layer}.flac",
                f"Programs/modules/mappings/uc_sus_mica_vl{layer}_map.sfz", cap, 36)
    for midi, note in BASS:
        for rr in (1, 2):
            add("bass", "pluck", f"bass-{midi}-r{rr}", midi, 60, rr,
                f"Samples/pluck/sneakybass_{note}_pluck_rr{rr}.wav",
                "Programs/modules/maps/sneakybass_pluck_map.sfz", 0.725, 24)
    for art, path, mapname, velocity, cap, hp in BRUSH:
        for rr in (1,2):
            add("brush", art, f"brush-{art}-r{rr}", None, velocity, rr,
                f"Samples/{path.format(rr)}", f"Programs/mappings/{mapname}.sfz", cap, hp)
    return items


def info_for(item, cache):
    source, pathname = item["instrument"], item["path"]
    txt = mapping(source, item["mapping"], cache)
    suffix = "/" + pathname.replace("\\", "/")
    matches = [
        region for region in txt.replace("\\", "/").split("<region>")
        if any(line.startswith("sample=") and line.endswith(suffix) for line in region.splitlines())
    ]
    if not matches:
        raise ValueError(f"{pathname} not present in pinned SFZ mapping")
    if item["midi"] is not None:
        sfz_root = item["midi"] + (12 if source == "bass" else 0)
        regions = [r for r in matches if f"pitch_keycenter={sfz_root}" in r.splitlines()
                   or ("pitch_keycenter=" not in r and {f"lokey={sfz_root}", f"hikey={sfz_root}"}.issubset(r.splitlines()))]
        if not regions:
            raise ValueError(f"{pathname} mislabeled root MIDI")
        region = regions[-1]
        cents = int(re.search(r"tune=(-?\d+)", region)[1]) if re.search(r"tune=(-?\d+)", region) else 0
    else:
        sfz_root = None
        cents = 0
    expression = SOURCESPEC[source]["commit"] + ":" + pathname
    git_blob = git(source, "rev-parse", expression).decode().strip()
    return {**item, "sfzMidiRoot": sfz_root, "tuneCents": cents, "sourceGitBlob": git_blob}


def fetch(item):
    source = item["instrument"]
    file = RAW / (item["sourceGitBlob"] + "-" + item["path"].rsplit("/", 1)[-1])
    if not file.exists():
        data = git(source, "show", SOURCESPEC[source]["commit"] + ":" + item["path"])
        file.write_bytes(data)
    else:
        data = file.read_bytes()
    if not data.startswith((b"fLaC", b"RIFF")):
        raise ValueError(f"{item['path']} is not audio (possible LFS pointer)")
    git_blob = hashlib.sha1(f"blob {len(data)}\0".encode()+data).hexdigest()
    if git_blob != item["sourceGitBlob"]:
        raise ValueError(f"{item['path']} does not match pinned Git blob")
    return file


def decode(item, file):
    # Decode just the front of each pinned recording. This is a linear,
    # conservative downmix/resample, not a synth/compressor/normalizer per note.
    filters = [f"highpass=f={item['hpHz']}"]
    if item["tuneCents"]:
        original_rate = int(subprocess.check_output([
            "ffprobe", "-v", "error", "-select_streams", "a:0", "-show_entries",
            "stream=sample_rate", "-of", "csv=p=0", str(file),
        ]))
        tuned_rate = round(original_rate * 2 ** (item["tuneCents"] / 1200))
        filters.append(f"asetrate={tuned_rate}")
    filters.append(f"aresample={RATE}")
    pcm = subprocess.check_output([
        "ffmpeg", "-nostdin", "-v", "error", "-threads", "1", "-i", str(file), "-t", "1.5",
        "-map", "0:a:0", "-ac", "1", "-af", ",".join(filters), "-f", "f32le", "-",
    ])
    samples = [v for (v,) in struct.iter_unpack("<f", pcm)]
    n = 64
    detected = [math.sqrt(sum(v*v for v in samples[i:i+n]) / n) for i in range(0, min(len(samples), int(.35*RATE)), n)]
    peak_early = max(detected)
    min_level = max(0.00002, peak_early * (0.075 if item["articulation"] != "sweep" else 0.05))
    onset = next(i * n for i, v in enumerate(detected[:-1]) if v >= min_level and detected[i+1] >= 0.8*min_level)
    lead_in = round(0.012 * RATE)
    offset = max(0, onset - lead_in)
    samples = samples[offset:offset+round(item["capSeconds"]*RATE)]
    edge_in = round(0.003 * RATE)
    edge_out = round((0.082 if item["instrument"] == "piano" else 0.050) * RATE)
    for i in range(edge_in):
        samples[i] *= 0.5 - 0.5*math.cos(math.pi * i/(edge_in-1))
    for i in range(edge_out):
        samples[-1-i] *= 0.5 - 0.5*math.cos(math.pi * i/(edge_out-1))
    return samples, offset


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--offline", action="store_true", help="use only previously cached copies of pinned sources")
    args = parser.parse_args()
    if args.offline:
        os.environ["GIT_NO_LAZY_FETCH"] = "1"
    SOURCES.mkdir(exist_ok=True)
    RAW.mkdir(exist_ok=True)
    OUT.mkdir(exist_ok=True)
    creator_data = {}
    for kind, src in SOURCESPEC.items():
        name = "brushes" if kind == "brush" else kind
        if not (SOURCES / name / ".git").exists():
            if args.offline:
                raise RuntimeError(f"Missing pinned upstream clone: {name}")
            subprocess.run(["git","init","-q",str(SOURCES / name)], check=True)
            git(kind,"remote","add","origin",f"https://github.com/{src['repo']}.git")
            git(kind,"config","remote.origin.promisor","true")
            git(kind,"config","remote.origin.partialclonefilter","blob:none")
            git(kind,"fetch","--quiet","--depth=1","--filter=blob:none","origin",src["commit"])
        license_data = git(kind, "show", src["commit"] + ":" + src["licensePath"])
        if sha(license_data) != LICENSE_HASH:
            raise RuntimeError(f"Pinned upstream CC0 text differs for {name}")
        creator_data[kind] = {**src, "license": "CC0-1.0", "licenseUrl": upstream(kind, src["licensePath"]), "licenseSha256": LICENSE_HASH}
    (OUT / "CC0-1.0.txt").write_bytes(license_data)
    cache = {}
    tracked = [info_for(item, cache) for item in specs()]
    with concurrent.futures.ThreadPoolExecutor(max_workers=12) as pool:
        files = list(pool.map(fetch, tracked))
        decoded = list(pool.map(lambda p: decode(*p), zip(tracked, files)))
    gains = {}
    # Use one gain per instrument family; preserve the real dynamics between keys,
    # layers, brushes, and alternate takes. No per-shot levelling.
    for family, target in (("piano", .53), ("bass", .64), ("brush", .41)):
        max_peak = max(max(map(abs, array)) for (array, _), item in zip(decoded, tracked) if item["instrument"] == family)
        gains[family] = min(22.0, target / max_peak)
    index, provenance, pack, offset = [], [], bytearray(), 0
    for (x, onset), item, file in zip(decoded, tracked, files):
        gain = gains[item["instrument"]]
        # Dampen incompressible, inaudible low-bit noise without losing the attacks/tails.
        values = [4*round(v*gain*32767/4) for v in x]
        packed = struct.pack(f"<{len(values)}h", *values)
        n = len(values)
        row = {key: item[key] for key in ("id","instrument","articulation","midi","velocity","rr")}
        index.append({**row,"offset":offset,"length":n})
        provenance.append({
            **item, "sourceUrl": upstream(item["instrument"], item["path"]),
            "upstreamMappingUrl": upstream(item["instrument"], item["mapping"]),
            "sourceSha256": sha(file.read_bytes()), "clipSha256":sha(packed), "onsetTrimFrames":onset,
            "familyGain":gain, "peakDbfs":round(20*math.log10(max(map(abs,values))/32768),2),
            "rmsDbfs":round(10*math.log10(sum(v*v for v in values)/n/(32768**2)),2),
        })
        offset += n
        pack.extend(packed)
    checksum = sha(pack)
    (OUT / "quiet-jazz-v1.pcm").write_bytes(pack)
    (OUT / "quiet-jazz-v1.json").write_text(json.dumps({"version":1,"sampleRate":RATE,"pcmSha256":checksum,"samples":index}, separators=(",",":"))+"\n")
    (OUT / "quiet-jazz-provenance.json").write_text(json.dumps({
        "license": "CC0-1.0",
        "licenseDeclaration": "https://shop.karoryfer.com/pages/free-samples",
        "ffmpeg": subprocess.check_output(["ffmpeg","-version"],text=True).splitlines()[0],
        "packSha256": checksum, "pcmFormat": "signed int16 little-endian 16000Hz mono headerless",
        "quantizationStep":4,
        "upstreams": creator_data,"samples":provenance,
    }, indent=2)+"\n")
    print(f"{len(index)} one-shots, {len(pack)} bytes, SHA-256 {checksum}")


if __name__ == "__main__":
    main()
