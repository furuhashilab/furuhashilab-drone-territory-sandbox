// MapLibre GL JS を使った盤面ビュー（ui-design.md 4.1）
// toLngLat・fitFloor の計算は poc/maplibre-game/index.html と同じ方式
// タイル読み込み失敗時は無地背景でも GeoJSON レイヤー（マス形状）が表示される
import {
  Map as MapLibreMap,
  AttributionControl,
  type StyleSpecification,
  type ExpressionSpecification,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { Feature, Polygon } from "geojson";
import type { Board, CellKey } from "../boards/types";
import { roomCells } from "../boards/types";
import type { GameState, Team } from "../game/engine";
import type { Rules } from "../game/rules";

// タイルスタイル（OpenFreeMap Positron – APIキー不要）
// 外形データ出典: © OpenStreetMap contributors / ODbL
// 地図タイル: © OpenFreeMap contributors
const TILE_STYLE_LIGHT = "https://tiles.openfreemap.org/styles/positron";
const TILE_STYLE_DARK = "https://tiles.openfreemap.org/styles/dark";

// タイルなし時のフォールバックスタイル（マスの GeoJSON だけ表示）
function emptyStyle(dark: boolean): StyleSpecification {
  return {
    version: 8,
    sources: {},
    layers: [{ id: "background", type: "background", paint: { "background-color": dark ? "#0B0F14" : "#F5F4F0" } }],
  };
}

type ClickHandler = (key: CellKey) => void;

export class MaplibreBoard {
  private container: HTMLDivElement;
  private map: MapLibreMap;
  private ready = false;
  private pendingState: { state: GameState; myTeamId: string } | null = null;
  private pulseFrame = 0;
  private pulseUp = true;

  constructor(
    private board: Board,
    private teams: Team[],
    private rules: Rules,
    private onCellClick: ClickHandler,
  ) {
    this.container = document.createElement("div");
    this.container.style.cssText = "width:100%;height:100%;";

    const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const tileStyle = dark ? TILE_STYLE_DARK : TILE_STYLE_LIGHT;

    this.map = new MapLibreMap({
      container: this.container,
      style: tileStyle,
      center: this.toLngLat(board.totalCols / 2, board.totalRows / 2),
      zoom: 19,
      maxZoom: 22,
      pitchWithRotate: false,
      dragRotate: false,
      attributionControl: false,
    });
    this.map.touchZoomRotate.disableRotation();

    // 出典表示（タイルの attribution + 外形データの出典）
    this.map.addControl(new AttributionControl({
      compact: true,
      customAttribution: "B棟外形 © <a href='https://www.openstreetmap.org/way/361859629' target='_blank'>OpenStreetMap contributors</a>",
    }), "bottom-right");

    // タイル読み込み失敗時は無地スタイルに切り替えてから GeoJSON レイヤーを追加
    this.map.once("error", () => {
      this.map.setStyle(emptyStyle(dark));
      this.map.once("style.load", () => this.onStyleLoad());
    });

    this.map.once("style.load", () => this.onStyleLoad());

    // 画面の向きが変わったとき fitFloor を再実行
    window.addEventListener("resize", () => this.fitFloor());
  }

  get element(): HTMLDivElement {
    return this.container;
  }

  // グリッド座標 (col, row) → [lng, lat]
  // poc/maplibre-game/index.html toLngLat と同じ計算（バイリニア補間）
  private toLngLat(c: number, r: number): [number, number] {
    const { totalCols: W, totalRows: H, footprint: { north: [nx, ny], east: [ex, ey], west: [wx, wy] } } = this.board;
    const u = c / W, v = r / H;
    return [nx + u * (ex - nx) + v * (wx - nx), ny + u * (ey - ny) + v * (wy - ny)];
  }

  // グリッドセル (col, row, 1×1) の GeoJSON Polygon 座標
  private cellPolygon(c: number, r: number): [number, number][] {
    return [
      this.toLngLat(c,     r),
      this.toLngLat(c + 1, r),
      this.toLngLat(c + 1, r + 1),
      this.toLngLat(c,     r + 1),
      this.toLngLat(c,     r),
    ];
  }

  // 建物の長辺が画面の長い方向に揃うように回転してフロア全体を表示する
  // poc/maplibre-game/index.html fitFloor と同じ方式
  private fitFloor(): void {
    const { footprint: { north, east, west } } = this.board;
    const toM = (a: [number, number], b: [number, number]): [number, number] => {
      const k = 111320 * Math.cos(a[1] * Math.PI / 180);
      return [(b[0] - a[0]) * k, (b[1] - a[1]) * 111320];
    };
    const long = toM(north, east), short = toM(north, west);
    const L = Math.hypot(...long), S = Math.hypot(...short);
    const azimuth = (Math.atan2(long[0], long[1]) * 180 / Math.PI + 360) % 360;
    const { clientWidth: W, clientHeight: H } = this.map.getContainer();
    const landscape = W >= H, pad = 32;
    const bearing = landscape ? azimuth - 90 : azimuth - 180;
    const mpp = landscape
      ? Math.max(L / (W - pad * 2), S / (H - pad * 2))
      : Math.max(S / (W - pad * 2), L / (H - pad * 2));
    const center = this.toLngLat(this.board.totalCols / 2, this.board.totalRows / 2);
    const zoom = Math.log2(40075016.686 * Math.cos(center[1] * Math.PI / 180) / (512 * mpp));
    this.map.jumpTo({ center, zoom: Math.min(zoom - 0.3, 22), bearing });
  }

  private onStyleLoad(): void {
    const { board, teams } = this;
    const bases = Object.values(board.bases).flat();

    // セルの GeoJSON フィーチャー
    const cellFeatures: Feature<Polygon>[] = [];
    let featureId = 0;
    for (const room of board.rooms) {
      for (const key of roomCells(board, room.id)) {
        const [r, c] = key.split(",").map(Number);
        cellFeatures.push({
          type: "Feature",
          id: featureId++,
          properties: { key, isBase: bases.includes(key) },
          geometry: { type: "Polygon", coordinates: [this.cellPolygon(c, r)] as [number, number][][]},
        });
      }
    }

    this.map.addSource("cells", {
      type: "geojson",
      data: { type: "FeatureCollection", features: cellFeatures },
      promoteId: "key",
    });

    // セルの塗り
    this.map.addLayer({
      id: "cells-fill",
      type: "fill",
      source: "cells",
      paint: {
        "fill-color": ([
          "match", ["feature-state", "owner"],
          ...teams.flatMap((t) => [t.id, t.color]),
          "rgba(44,44,42,0.06)",
        ] as ExpressionSpecification),
        "fill-opacity": [
          "case",
          ["boolean", ["feature-state", "isBase"], false], 0.9,
          ["any", ...teams.map((t) => ["==", ["feature-state", "owner"], t.id] as ExpressionSpecification)], 0.75,
          ["boolean", ["feature-state", "claimable"], false], 0.4,
          0.15,
        ] as ExpressionSpecification,
      },
    });

    // セルの枠線
    this.map.addLayer({
      id: "cells-line",
      type: "line",
      source: "cells",
      paint: { "line-color": "rgba(44,44,42,0.3)", "line-width": 0.5 },
    });

    // 取れるマスのパルス（fill-opacity を周期的に更新して明滅させる）
    this.map.addLayer({
      id: "cells-claimable",
      type: "fill",
      source: "cells",
      paint: {
        // claimableColor が未設定のときは透明色にフォールバック
        "fill-color": (["coalesce", ["feature-state", "claimableColor"], "rgba(0,0,0,0)"] as ExpressionSpecification),
        "fill-opacity": ["case", ["boolean", ["feature-state", "claimable"], false], 0.35, 0],
      },
    });

    // セルクリック
    this.map.on("click", "cells-fill", (e: { features?: Array<{ properties?: { key?: CellKey } }> }) => {
      const key = e.features?.[0]?.properties?.key;
      if (key) this.onCellClick(key);
    });
    this.map.on("mouseenter", "cells-fill", () => { this.map.getCanvas().style.cursor = "pointer"; });
    this.map.on("mouseleave", "cells-fill", () => { this.map.getCanvas().style.cursor = ""; });

    this.fitFloor();
    this.ready = true;
    if (this.pendingState) {
      this.update(this.pendingState.state, this.pendingState.myTeamId);
      this.pendingState = null;
    }
    this.startPulse();
  }

  update(state: GameState, myTeamId: string): void {
    if (!this.ready) {
      this.pendingState = { state, myTeamId };
      return;
    }
    const { board, teams, rules } = this;
    const bases = Object.values(board.bases).flat();
    const myTeam = teams.find((t) => t.id === myTeamId);
    const claimableColor = myTeam?.color ?? "#378ADD";

    for (const room of board.rooms) {
      for (const key of roomCells(board, room.id)) {
        const cell = state.cells[key];
        const owner = cell?.owner ?? null;
        const isBase = bases.includes(key);

        // 自チームの陣地に隣接しているか（adjacency=4）
        const [r, c] = key.split(",").map(Number);
        const adj = ([[-1,0],[1,0],[0,-1],[0,1]] as [number,number][])
          .map(([dr, dc]) => `${r+dr},${c+dc}`)
          .some((k) => state.cells[k]?.owner === myTeamId);

        const claimable =
          !isBase &&
          owner !== myTeamId &&
          adj &&
          (state.points[myTeamId] ?? 0) >= (owner === null ? rules.costNeutral : rules.costSteal);

        this.map.setFeatureState(
          { source: "cells", id: key },
          { owner, isBase, claimable, claimableColor },
        );
      }
    }
  }

  private startPulse(): void {
    const tick = () => {
      if (!this.ready || !this.map.getLayer("cells-claimable")) return;
      const opacity = this.pulseUp ? 0.55 : 0.25;
      this.pulseUp = !this.pulseUp;
      // fill-opacity を周期的に切り替えてパルスを表現する
      this.map.setPaintProperty("cells-claimable", "fill-opacity", ([
        "case", ["boolean", ["feature-state", "claimable"], false], opacity, 0,
      ] as ExpressionSpecification));
      this.pulseFrame = window.setTimeout(tick, 800) as unknown as number;
    };
    // 最初のティックは次フレームで開始（レイヤーが確実に追加された後）
    this.pulseFrame = window.setTimeout(tick, 50) as unknown as number;
  }

  destroy(): void {
    window.clearTimeout(this.pulseFrame);
    window.removeEventListener("resize", () => this.fitFloor());
    this.map.remove();
  }
}
