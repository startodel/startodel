#!/usr/bin/env python3
"""Verify the shipped quiet-jazz bank, independent of upstream/cloud access."""
import gzip
import hashlib
import json
from pathlib import Path
import struct
import numpy as np

P = Path(__file__).resolve().parent / "pack"
metadata = json.loads((P/"quiet-jazz-v1.json").read_text())
provenance = json.loads((P/"quiet-jazz-provenance.json").read_text())
blob = (P/"quiet-jazz-v1.pcm").read_bytes()
sha = hashlib.sha256(blob).hexdigest()
rate = metadata["sampleRate"]
assert metadata["version"] == 1 and rate == 16000
assert sha == metadata["pcmSha256"] == provenance["packSha256"]
assert sha != "0"*64
assert len(blob) <= 800*1024 and len(gzip.compress(blob, mtime=0)) < 600*1024
assert len(metadata["samples"]) == len(provenance["samples"]) == 34
assert len({s["id"] for s in metadata["samples"]}) == 34
assert len({s["sourceSha256"] for s in provenance["samples"]}) == 34
assert {s["instrument"] for s in metadata["samples"]} == {"piano","bass","brush"}
assert {s["articulation"] for s in metadata["samples"] if s["instrument"] == "brush"} == {"sweep","tap","rim","hat"}
assert {s["license"] for s in provenance["upstreams"].values()} == {"CC0-1.0"}
license = (P/"CC0-1.0.txt").read_bytes()
assert "CC0 1.0 Universal" in license.decode()
assert {s["licenseSha256"] for s in provenance["upstreams"].values()} == {hashlib.sha256(license).hexdigest()}
lengths = []
pitch_errors = {"piano": [], "bass": []}
paired_dynamics = {}
for row, source in zip(metadata["samples"], provenance["samples"]):
    o, n = row["offset"], row["length"]
    assert row["id"] == source["id"]
    assert o == sum(lengths) and n > rate/10
    lengths.append(n)
    data = blob[2*o:2*(o+n)]
    assert hashlib.sha256(data).hexdigest() == source["clipSha256"]
    assert data[:2] == data[-2:] == b"\x00\x00"
    pcm = np.frombuffer(data,"<i2").astype("f8") / 32768
    peak = np.max(np.abs(pcm))
    rms = np.sqrt(np.mean(pcm**2))
    peak_db = 20 * np.log10(peak)
    rms_db = 20 * np.log10(rms)
    assert .001 < rms and peak < .65
    segments = np.array_split(pcm[:rate//10], 10)
    onset = next(i*10 for i, segment in enumerate(segments) if np.max(np.abs(segment)) > .08*peak)
    detune = ""
    if row["midi"] is not None:
        f0 = 440 * 2 ** ((row["midi"]-69)/12)
        useful = pcm[int(rate*.05):int(rate*.47)] if row["instrument"] == "bass" else pcm[int(rate*.05):]
        spec = np.abs(np.fft.rfft(useful*np.hanning(useful.size), n=65536))
        coords = np.fft.rfftfreq(65536, 1/rate)
        bins = np.flatnonzero((coords >= f0*0.94) & (coords <= f0*1.065))
        pick = int(bins[np.argmax(spec[bins])])
        l,r,c = np.log(np.maximum(1e-12,spec[[pick-1,pick+1,pick]]))
        frac = (l-r)/(2*(l+r-2*c))
        freq = (pick + frac) * (rate/65536)
        cents = float(1200 * np.log2(freq/f0))
        assert abs(cents) < 58 and spec[pick] > 0.12 * np.max(spec)
        pitch_errors[row["instrument"]].append(cents)
        detune = f" {freq:6.1f}Hz ({cents:+5.1f} cents)"
    if row["instrument"] == "piano":
        paired_dynamics.setdefault(row["midi"],[]).append(rms_db)
    print(f"{row['id']:16} {1000*n/rate:6.1f} ms  peak {peak_db:+6.2f} dBFS  RMS {rms_db:+6.2f} dBFS  attack {onset:2}ms{detune}")
assert 2*sum(lengths) == len(blob)
# Recorded timbral and level contrast survives the shared family gain.
assert min(hard-soft for soft,hard in paired_dynamics.values()) > 1
with (P/"quiet-jazz-v1.pcm").open('rb') as raw:
    assert struct.unpack("<h",raw.read(2)) == (0,)
print("Paired piano medium minus soft RMS:",", ".join(f"{h-s:+.2f}" for s,h in paired_dynamics.values()),"dB")
for family, arr in pitch_errors.items():
    print(f"{family} pitch estimate: median {np.median(arr):+.1f}, worst absolute {max(map(abs,arr)):.1f} cents")
print(f"{len(metadata['samples'])} clips; {len(blob)} bytes raw; {len(gzip.compress(blob,mtime=0))} bytes gz; SHA-256={sha}")
