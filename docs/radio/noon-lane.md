# Noon Lane: rebuilding the recording set

Use the original files from [the manifest](recordings.json), **not** a
transcode of a derivative. Check each original against `sourceSha256`. The
keys below correspond to three takes each, in suffix order 1, 2, 3. Trim is
from the head of the original before applying gain and filtering.

| ID prefix  | Trim (ms) | Gain (dB)  |
| ---------- | --------- | ---------- |
| guitar_D3  | 22, 5, 16 | −5, −4, −5 |
| guitar_E3  | 4, 5, 4   | −5, −4, −5 |
| guitar_G3  | 24, 3, 9  | −6, −4, −5 |
| guitar_B3  | 4, 6, 0   | −5, −4, −4 |
| guitar_Cs4 | 0, 8, 4   | −3, −5, −3 |
| guitar_E4  | 0, 0, 0   | −3, −3, −4 |
| guitar_G4  | 2, 0, 0   | −4, −3, −3 |
| rim        | 0, 0, 0   | 14, 7, 3   |
| shaker_D   | 0, 20, 15 | 5, 3, −1   |
| shaker_U   | 0, 0, 0   | 11, 8, 12  |

Encode with FFmpeg 7.1.6 (Debian 13, libvorbis). Example for
`guitar_D3_1`, retaining both channels. The quadratic fade damps the sustained
tail of the amplified string; there is no delayed copy or added reverb.

```sh
ffmpeg -i D3_s3_soft_01.flac -map_metadata -1 -fflags +bitexact -flags:a +bitexact \
  -ac 2 -ar 44100 \
  -af 'atrim=start=0.022:duration=1.60,asetpts=PTS-STARTPTS,volume=-5dB,highpass=f=70,afade=t=in:d=0.005,afade=t=out:st=0.12:d=1.48:curve=qua' \
  -c:a libvorbis -q:a 4 guitar_D3_1.ogg
```

For percussion, use `-ac 1` and replace `-q:a 4` with `-b:a 72k`.
Keep the filters through volume (with the specified trim, duration and
gain), then substitute these filters for highpass and both fades:

- Shaker: duration 0.36 s; `highpass=f=310,afade=t=in:d=0.004,afade=t=out:st=0.21:d=0.15`.
- Rim: duration 0.30 s; `highpass=f=150,afade=t=in:d=0.002,afade=t=out:st=0.15:d=0.15`.

Compare SHA-256 against the derivative hash in the manifest before using
the corresponding immutable filename from the [bank](../../apps/web/app/radio/bank.ts).
Use a new name and update both the manifest and bank if any bytes change.
The original recordings and the two earlier charts are unchanged.
