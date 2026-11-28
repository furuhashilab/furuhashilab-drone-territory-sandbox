// FlightRecord: 飛行ログを変換した共通形式（② PR #17 と同じ項目名）
export type FlightRecord = {
  source: "gpx" | "dji";
  parse_level: "summary" | "full";
  started_at: string;         // UTC RFC3339
  ended_at: string;           // UTC RFC3339
  duration_sec: number;
  distance_m: number;
  max_height_m: number | null; // 離陸地点からの相対高度
  aircraft_name: string | null;
  aircraft_id: string | null;  // ブラウザ解析では常に null（鍵をブラウザに置けないため）
  file_sha256: string;         // 入力ファイル全体の SHA-256（hex、小文字）
  track: TrackPoint[];
  warnings: string[];
};

export type TrackPoint = {
  t: number;       // 飛行開始からの経過秒
  lat: number;
  lon: number;
  alt_rel: number; // 離陸地点からの相対高度（m）
};
