// 値チェック（② worker/internal/flightrecord の Validate と同じ条件・同じ文言）
// 超えてもエラーにはせず、warnings に追加する
const MAX_DURATION_SEC = 3600;
const MAX_AVG_SPEED_MPS = 25;
const MAX_HEIGHT_M = 150;

export function validate(
  durationSec: number,
  distanceM: number,
  maxHeightM: number | null,
): string[] {
  const w: string[] = [];
  if (durationSec <= 0) {
    w.push(`duration_sec が 0 以下です（${durationSec.toFixed(1)} 秒）`);
  } else if (durationSec > MAX_DURATION_SEC) {
    w.push(`duration_sec が ${MAX_DURATION_SEC} 秒を超えています（${durationSec.toFixed(1)} 秒）`);
  }
  if (durationSec > 0 && distanceM / durationSec > MAX_AVG_SPEED_MPS) {
    w.push(`平均速度が ${MAX_AVG_SPEED_MPS} m/s を超えています（${(distanceM / durationSec).toFixed(2)} m/s）`);
  }
  if (maxHeightM != null && maxHeightM > MAX_HEIGHT_M) {
    w.push(`max_height_m が ${MAX_HEIGHT_M} m を超えています（${maxHeightM.toFixed(1)} m）`);
  }
  return w;
}
