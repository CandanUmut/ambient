#!/usr/bin/env bash
# Hearth media pipeline: raw downloads in assets-raw/ → size-budgeted web media in public/media/.
#
#   scripts/process-media.sh <scene-id> [<scene-id> …]     (or: all)
#   ONLY=video|audio scripts/process-media.sh …           (process one half)
#
# Each scene has a recipe in scripts/recipes/<scene-id>.env (committed, so the output is
# reproducible). See docs/PLAN.md §1 for the loop + "handle" layout this produces.
#
# Video  : loop L s made seamless by crossfading the tail into the head (linear, X s),
#          then the first H s of the loop appended as a handle. H.264 High, faststart,
#          1080p (CRF, capped ≈4.5 Mb/s) and 720p (capped ≈2 Mb/s). WebP poster of frame 0.
# Audio  : de-click, 30 Hz high-pass, loop L s with an equal-power (quarter-sine) crossfade,
#          handles of h s on both sides, gain to −24 LUFS with a −2 dBTP ceiling (the limiter
#          sits 1.5 dB lower because Opus/AAC overshoot sharp crackles by about that much).
#          AAC 128 kb/s (.m4a) and Opus 96 kb/s (.webm), 48 kHz stereo.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RAW="$ROOT/assets-raw"
OUT="$ROOT/public/media"
RECIPES="$ROOT/scripts/recipes"
WORK="$RAW/.work"
FF=(ffmpeg -hide_banner -loglevel error -y)

TARGET_LUFS=-24
CEILING_DBTP=-2

calc() { awk "BEGIN { printf \"%.6f\", $* }"; }
log() { printf '\033[1;33m▸ %s\033[0m\n' "$*"; }

process_scene() {
  local id="$1" recipe="$RECIPES/$1.env"
  [[ -f "$recipe" ]] || { echo "missing recipe $recipe" >&2; exit 1; }

  # Defaults; recipes override.
  local VIDEO_SRC="" VIDEO_START=0 VIDEO_LOOP=40 VIDEO_XFADE=3 VIDEO_HANDLE=1 VIDEO_FPS=""
  local VIDEO_GRADE="null" VIDEO_CROP="" VIDEO_PRE="" VIDEO_LAYER_SRC="" VIDEO_LAYER="" VIDEO_LAYER_STARTS="0" VIDEO_STABILIZE=0 CRF_1080=21 CRF_720=22 MAXRATE_1080=4.5M
  local AUDIO_SRC="" AUDIO_START=0 AUDIO_LOOP=90 AUDIO_XFADE=4 AUDIO_HANDLE=0.5 AUDIO_FILTER="anull"
  # shellcheck disable=SC1090
  source "$recipe"

  local w="$WORK/$id" o="$OUT/$id"
  mkdir -p "$w" "$o"

  local vlen="" LF=0 HF=0 fpsn=1
  if [[ "${ONLY:-}" != "audio" ]]; then
  # ---------------------------------------------------------------- video
  local src="$RAW/$VIDEO_SRC"
  [[ -f "$src" ]] || { echo "missing $src" >&2; exit 1; }
  local fps="${VIDEO_FPS:-$(ffprobe -v error -select_streams v:0 -show_entries stream=avg_frame_rate -of csv=p=0 "$src")}"
  fpsn=$(calc "$fps")
  # Integer frame counts keep every cut frame-exact.
  local XF
  LF=$(awk "BEGIN { printf \"%d\", $VIDEO_LOOP * $fpsn + 0.5 }")
  XF=$(awk "BEGIN { printf \"%d\", $VIDEO_XFADE * $fpsn + 0.5 }")
  HF=$(awk "BEGIN { printf \"%d\", $VIDEO_HANDLE * $fpsn + 0.5 }")
  local seg_frames=$((LF + XF))
  local crop="${VIDEO_CROP:+$VIDEO_CROP,}"
  # VIDEO_PRE: filters at 10-bit on the source segment before it is cut (t = seconds from VIDEO_START),
  # e.g. a geq that flattens a slow lighting drift so the loop's two ends match.
  local xdur
  xdur=$(calc "$XF / $fpsn")

  # VIDEO_LAYER_SRC: a second clip filmed against black (e.g. falling snow), added to the picture as
  # light ("screen") after VIDEO_PRE and before the loop is cut, so both share one seam.
  # It is opened once per start time in VIDEO_LAYER_STARTS, as inputs [1:v], [2:v] …, so several
  # depths can be built from different moments without holding seconds of video in memory.
  # VIDEO_LAYER is the graph that combines them; it ends at 1920x1080, at least as long as the loop.
  local layer_in=() layer_graph="[base]null[seg];"
  if [[ -n "$VIDEO_LAYER_SRC" ]]; then
    [[ -f "$RAW/$VIDEO_LAYER_SRC" ]] || { echo "missing $RAW/$VIDEO_LAYER_SRC" >&2; exit 1; }
    local at
    for at in $VIDEO_LAYER_STARTS; do layer_in+=(-ss "$at" -i "$RAW/$VIDEO_LAYER_SRC"); done
    layer_graph="$VIDEO_LAYER,setsar=1,format=gbrp10le[layer];
    [base]format=gbrp10le[under];
    [under][layer]blend=all_mode=screen:shortest=1,format=yuv420p10le,trim=end_frame=$seg_frames,setpts=PTS-STARTPTS[seg];"
  fi

  # Optional: lock a slightly swaying camera in place (vidstab "tripod" mode, two passes).
  local stab=""
  if [[ "$VIDEO_STABILIZE" == "1" ]]; then
    log "$id: stabilizing (vidstab tripod mode)"
    (cd "$w" && ffmpeg -hide_banner -loglevel error -y -ss "$VIDEO_START" -i "$src" -an       -vf "fps=$fps,trim=end_frame=$seg_frames,vidstabdetect=tripod=1:shakiness=4:accuracy=15:result=transforms.trf"       -f null -)
    stab="vidstabtransform=input=transforms.trf:tripod=1:optzoom=0:zoom=2:interpol=bicubic,"
  fi

  log "$id: video master ($LF-frame loop @ ${fpsn} fps, ${XF}-frame crossfade, ${HF}-frame handle)"
  # S = source[start, start + L + X). Loop = S[X, L) ++ xfade(S[L, L+X) → S[0, X)). File = loop ++ S[X, X+H).
  # Blending happens at 10-bit: 8-bit xfade truncates and darkens the crossfade by ~1 level,
  # which shows as a faint step on near-static scenes such as rain on glass.
  (cd "$w" && "${FF[@]}" -ss "$VIDEO_START" -i "$src" "${layer_in[@]}" -an -filter_complex "
    [0:v]fps=$fps,${stab}${crop}scale=1920:1080:force_original_aspect_ratio=increase:flags=lanczos,crop=1920:1080,
         setsar=1,format=yuv420p10le,trim=end_frame=$seg_frames,setpts=PTS-STARTPTS${VIDEO_PRE:+,$VIDEO_PRE}[base];
    $layer_graph
    [seg]split=4[a][b][c][d];
    [a]trim=start_frame=$XF:end_frame=$LF,setpts=PTS-STARTPTS[main];
    [b]trim=start_frame=$LF:end_frame=$seg_frames,setpts=PTS-STARTPTS[tail];
    [c]trim=start_frame=0:end_frame=$XF,setpts=PTS-STARTPTS[head];
    [tail][head]xfade=transition=fade:duration=$xdur:offset=0[blend];
    [d]trim=start_frame=$XF:end_frame=$((XF + HF)),setpts=PTS-STARTPTS[handle];
    [main][blend][handle]concat=n=3:v=1:a=0,$VIDEO_GRADE,format=yuv420p[v]" \
    -map '[v]' -c:v libx264 -preset medium -crf 14 -g "$(awk "BEGIN{printf \"%d\", $fpsn*2+0.5}")" master.mp4)

  local gop
  gop=$(awk "BEGIN{printf \"%d\", $fpsn*2+0.5}")
  local x264=(-c:v libx264 -preset slow -profile:v high -pix_fmt yuv420p -g "$gop" -keyint_min "$gop"
    -sc_threshold 0 -movflags +faststart -tag:v avc1 -an -map_metadata -1)

  log "$id: encode 1080p"
  "${FF[@]}" -i "$w/master.mp4" "${x264[@]}" -level:v 4.1 -crf "$CRF_1080" -maxrate "$MAXRATE_1080" -bufsize 9M \
    "$o/video-1080.mp4"
  log "$id: encode 720p"
  "${FF[@]}" -i "$w/master.mp4" -vf "scale=1280:720:flags=lanczos" "${x264[@]}" -level:v 3.1 \
    -crf "$CRF_720" -maxrate 2M -bufsize 4M "$o/video-720.mp4"

  log "$id: poster"
  local q=80
  while :; do
    "${FF[@]}" -i "$o/video-1080.mp4" -frames:v 1 -c:v libwebp -quality "$q" -compression_level 6 "$o/poster.webp"
    local size
    size=$(stat -c %s "$o/poster.webp")
    if ((size <= 150000 || q <= 40)); then break; fi
    q=$((q - 8))
  done
  # Dense detail (e.g. foliage) won't fit at full size without blocking: use a 1280-wide poster.
  # It is only on screen for a moment before the video takes over.
  if ((size > 150000)); then
    "${FF[@]}" -i "$o/video-1080.mp4" -frames:v 1 -vf "scale=1280:-2:flags=lanczos" \
      -c:v libwebp -quality 40 -compression_level 6 "$o/poster.webp"
  fi
  fi

  if [[ "${ONLY:-}" != "video" ]]; then
  # ---------------------------------------------------------------- audio
  local asrc="$RAW/$AUDIO_SRC"
  [[ -f "$asrc" ]] || { echo "missing $asrc" >&2; exit 1; }
  local SR=48000
  local AL AX AH
  AL=$(awk "BEGIN { printf \"%d\", $AUDIO_LOOP * $SR }")
  AX=$(awk "BEGIN { printf \"%d\", $AUDIO_XFADE * $SR }")
  AH=$(awk "BEGIN { printf \"%d\", $AUDIO_HANDLE * $SR }")
  local seg=$((AL + AX))

  log "$id: audio loop (${AUDIO_LOOP}s, ${AUDIO_XFADE}s equal-power crossfade)"
  # Same layout as video: loop = S[X, L) ++ acrossfade(S[L, L+X) → S[0, X)).
  # Written as two fades and a sum: ffmpeg 6's acrossfade returns nothing when both inputs are
  # exactly as long as the overlap, which silently drops the blend.
  "${FF[@]}" -ss "$AUDIO_START" -i "$asrc" -vn -filter_complex "
    [0:a]aresample=$SR:resampler=soxr,aformat=sample_fmts=fltp:channel_layouts=stereo,
         atrim=end_sample=$seg,asetpts=PTS-STARTPTS,adeclick,highpass=f=30,$AUDIO_FILTER,asplit=3[a][b][c];
    [a]atrim=start_sample=$AX:end_sample=$AL,asetpts=PTS-STARTPTS[main];
    [b]atrim=start_sample=$AL:end_sample=$seg,asetpts=PTS-STARTPTS[tail];
    [c]atrim=start_sample=0:end_sample=$AX,asetpts=PTS-STARTPTS[head];
    [tail]afade=t=out:ns=$AX:curve=qsin[out_];
    [head]afade=t=in:ns=$AX:curve=qsin[in_];
    [out_][in_]amix=inputs=2:normalize=0[blend];
    [main][blend]concat=n=2:v=0:a=1[out]" \
    -map '[out]' -c:a pcm_f32le "$w/loop.wav"

  # Handles: last h s of the loop before it, first h s after it.
  "${FF[@]}" -i "$w/loop.wav" -filter_complex "
    [0:a]asplit=3[x][y][z];
    [x]atrim=start_sample=$((AL - AH)):end_sample=$AL,asetpts=PTS-STARTPTS[pre];
    [z]atrim=start_sample=0:end_sample=$AH,asetpts=PTS-STARTPTS[post];
    [pre][y][post]concat=n=3:v=0:a=1[out]" -map '[out]' -c:a pcm_f32le "$w/handled.wav"

  # Loudness: measure the loop itself, apply plain gain, limit only if peaks would exceed the ceiling.
  local measured gain
  measured=$(ffmpeg -hide_banner -nostats -i "$w/loop.wav" -af ebur128=peak=true -f null - 2>&1 |
    awk '/Integrated loudness:/ {f=1} f && /I:/ {print $2; exit}')
  gain=$(calc "$TARGET_LUFS - ($measured)")
  log "$id: audio measured ${measured} LUFS → gain ${gain} dB"
  "${FF[@]}" -i "$w/handled.wav" -af "volume=${gain}dB,alimiter=limit=$(calc "10^(($CEILING_DBTP - 1.5)/20)"):attack=5:release=80:level=false:latency=true" \
    -c:a pcm_f32le "$w/normalized.wav"

  "${FF[@]}" -i "$w/normalized.wav" -c:a aac -b:a 128k -ar $SR -ac 2 -movflags +faststart -map_metadata -1 "$o/audio.m4a"
  "${FF[@]}" -i "$w/normalized.wav" -c:a libopus -b:a 96k -vbr on -ar $SR -ac 2 -map_metadata -1 "$o/audio.webm"
  fi

  # ---------------------------------------------------------------- report
  vlen=$(calc "$LF / $fpsn")
  log "$id: done"
  ls -l "$o" | awk 'NR>1 { printf "    %-16s %8.2f MB\n", $9, $5/1048576 }'
  cat <<JSON
    scenes.json values for "$id":
      "video": { "loopSeconds": $vlen, "handleSeconds": $(calc "$HF / $fpsn") }
      "audio": { "loopSeconds": $AUDIO_LOOP, "handleSeconds": $AUDIO_HANDLE }
JSON
}

if [[ $# -eq 0 ]]; then
  echo "usage: $0 <scene-id>… | all" >&2
  exit 1
fi
if [[ "$1" == "all" ]]; then
  set -- $(ls "$RECIPES" | sed 's/\.env$//')
fi
for id in "$@"; do process_scene "$id"; done
