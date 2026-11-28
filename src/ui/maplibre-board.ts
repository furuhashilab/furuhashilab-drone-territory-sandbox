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
import type { Feature, Polygon, FeatureCollection } from "geojson";
import type { Board, CellKey } from "../boards/types";
import { roomCells } from "../boards/types";
import type { GameState, Team } from "../game/engine";
import { neighbors, calcCellCost } from "../game/engine";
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
  // 部屋名の HTML オーバーレイ（MapLibre のフォントに依存せず確実に表示するため）
  private roomLabelEls: Map<string, HTMLElement> = new Map();
  private dark: boolean;
  private selectedKey: CellKey | null = null;
  private onEmptyClick?: () => void;

  constructor(
    private board: Board,
    private teams: Team[],
    private rules: Rules,
    private onCellClick: ClickHandler,
    onEmptyClick?: () => void,
  ) {
    this.onEmptyClick = onEmptyClick;
    this.container = document.createElement("div");
    this.container.style.cssText = "width:100%;height:100%;position:relative;";

    this.dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const tileStyle = this.dark ? TILE_STYLE_DARK : TILE_STYLE_LIGHT;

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

    // 出典表示（畳んだ状態を初期に・テーマに合わせた色は CSS で指定）
    this.map.addControl(new AttributionControl({
      compact: true,
      customAttribution: "B棟外形 © <a href='https://www.openstreetmap.org/way/361859629' target='_blank'>OpenStreetMap contributors</a>",
    }), "bottom-right");

    // タイル読み込み失敗時は無地スタイルに切り替えてから GeoJSON レイヤーを追加
    this.map.once("error", () => {
      this.map.setStyle(emptyStyle(this.dark));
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
    // 余白を 12px にして盤面をできるだけ大きく収める（以前は 32px だった）
    const landscape = W >= H, pad = 12;
    const bearing = landscape ? azimuth - 90 : azimuth - 180;
    const mpp = landscape
      ? Math.max(L / (W - pad * 2), S / (H - pad * 2))
      : Math.max(S / (W - pad * 2), L / (H - pad * 2));
    const center = this.toLngLat(this.board.totalCols / 2, this.board.totalRows / 2);
    const zoom = Math.log2(40075016.686 * Math.cos(center[1] * Math.PI / 180) / (512 * mpp));
    this.map.jumpTo({ center, zoom: Math.min(zoom, 22), bearing });
    // fitFloor 後に部屋名ラベルの位置を更新
    this.updateRoomLabelPositions();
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

    // 部屋の境界線用 GeoJSON フィーチャー
    const roomFeatures: Feature<Polygon>[] = board.rooms.map((room) => ({
      type: "Feature",
      properties: { id: room.id },
      geometry: {
        type: "Polygon",
        coordinates: [[
          this.toLngLat(room.col,            room.row),
          this.toLngLat(room.col + room.cols, room.row),
          this.toLngLat(room.col + room.cols, room.row + room.rows),
          this.toLngLat(room.col,            room.row + room.rows),
          this.toLngLat(room.col,            room.row),
        ]] as [number, number][][],
      },
    }));

    // 基地セル用 GeoJSON フィーチャー（二重枠のため別ソース）
    const baseFeatures: Feature<Polygon>[] = [];
    for (const [teamId, keys] of Object.entries(board.bases)) {
      const team = teams.find((t) => t.id === teamId);
      const color = team?.color ?? "#888";
      for (const key of keys) {
        const [r, c] = key.split(",").map(Number);
        baseFeatures.push({
          type: "Feature",
          properties: { teamId, color },
          geometry: { type: "Polygon", coordinates: [this.cellPolygon(c, r)] as [number, number][][]},
        });
      }
    }

    // 背景地図をセルの下で適度に間引くための全球カバー GeoJSON
    // fill レイヤーとしてタイル層の上・セル層の下に挿入することで、
    // 暗い画面での太い破線が盤面に重ならないようにする
    const worldCover: Feature<Polygon> = {
      type: "Feature",
      properties: {},
      geometry: {
        type: "Polygon",
        coordinates: [[[-180, -85.051], [180, -85.051], [180, 85.051], [-180, 85.051], [-180, -85.051]]],
      },
    };

    this.map.addSource("cells", {
      type: "geojson",
      data: { type: "FeatureCollection", features: cellFeatures },
      promoteId: "key",
    });

    this.map.addSource("rooms", {
      type: "geojson",
      data: { type: "FeatureCollection", features: roomFeatures } as FeatureCollection,
    });

    this.map.addSource("bases", {
      type: "geojson",
      data: { type: "FeatureCollection", features: baseFeatures } as FeatureCollection,
    });

    this.map.addSource("world-dim", {
      type: "geojson",
      data: worldCover,
    });

    // 背景地図をセルの下で適度に間引く（タイル層の上・セル層の下に fill として挿入）
    this.map.addLayer({
      id: "tile-dim",
      type: "fill",
      source: "world-dim",
      paint: {
        "fill-color": this.dark ? "#0B0F14" : "#F5F4F0",
        "fill-opacity": this.dark ? 0.65 : 0.45,
      },
    });

    // 部屋の境界線（マスより太い線）
    this.map.addLayer({
      id: "rooms-line",
      type: "line",
      source: "rooms",
      paint: {
        "line-color": this.dark ? "rgba(242,245,248,0.35)" : "rgba(44,44,42,0.45)",
        "line-width": 2,
      },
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
          ["any", ...teams.map((t) => ["==", ["feature-state", "owner"], t.id] as ExpressionSpecification)], 0.8,
          ["boolean", ["feature-state", "claimable"], false], 0.4,
          0.15,
        ] as ExpressionSpecification,
      },
    });

    // セルの枠線（マスの細い線）
    this.map.addLayer({
      id: "cells-line",
      type: "line",
      source: "cells",
      paint: {
        "line-color": this.dark ? "rgba(242,245,248,0.15)" : "rgba(44,44,42,0.2)",
        "line-width": 0.5,
      },
    });

    // 基地の外枠（チームカラーの太い枠）
    this.map.addLayer({
      id: "bases-outer",
      type: "line",
      source: "bases",
      paint: {
        "line-color": ["get", "color"] as ExpressionSpecification,
        "line-width": 3,
        "line-opacity": 0.9,
      },
    });

    // 基地の内枠（白の細い線で二重枠を表現）
    this.map.addLayer({
      id: "bases-inner",
      type: "line",
      source: "bases",
      paint: {
        "line-color": this.dark ? "rgba(242,245,248,0.8)" : "rgba(255,255,255,0.9)",
        "line-width": 1.5,
        "line-gap-width": 1.5,
      },
    });

    // 取れるマスのパルス（fill-opacity を周期的に更新して明滅させる）
    this.map.addLayer({
      id: "cells-claimable",
      type: "fill",
      source: "cells",
      paint: {
        "fill-color": (["coalesce", ["feature-state", "claimableColor"], "rgba(0,0,0,0)"] as ExpressionSpecification),
        "fill-opacity": ["case", ["boolean", ["feature-state", "claimable"], false], 0.35, 0],
      },
    });

    // 選んだマスの白い枠（ui-design.md 4.3）
    this.map.addLayer({
      id: "cells-selected",
      type: "line",
      source: "cells",
      paint: {
        "line-color": "rgba(255,255,255,1)",
        "line-width": 2.5,
        "line-opacity": ["case", ["boolean", ["feature-state", "selected"], false], 1, 0],
      },
    });

    // セルクリック
    this.map.on("click", "cells-fill", (e: { features?: Array<{ properties?: { key?: CellKey } }> }) => {
      const key = e.features?.[0]?.properties?.key;
      if (key) this.onCellClick(key);
    });
    // 地図の何もない所を押したときにシートを閉じる（ui-design.md 4.3）
    this.map.on("click", (e) => {
      const features = this.map.queryRenderedFeatures(e.point, { layers: ["cells-fill"] });
      if (features.length === 0) this.onEmptyClick?.();
    });
    this.map.on("mouseenter", "cells-fill", () => { this.map.getCanvas().style.cursor = "pointer"; });
    this.map.on("mouseleave", "cells-fill", () => { this.map.getCanvas().style.cursor = ""; });

    this.fitFloor();
    this.addRoomLabels();
    // 地図を動かすたびにラベル位置を更新
    this.map.on("move", () => this.updateRoomLabelPositions());

    this.ready = true;
    if (this.pendingState) {
      this.update(this.pendingState.state, this.pendingState.myTeamId);
      this.pendingState = null;
    }
    this.startPulse();
  }

  // 部屋名を HTML オーバーレイとして追加（MapLibre のグリフに依存しない方式）
  private addRoomLabels(): void {
    for (const room of this.board.rooms) {
      const el = document.createElement("div");
      el.className = "room-label";
      el.textContent = room.label;
      this.container.appendChild(el);
      this.roomLabelEls.set(room.id, el);
    }
    this.updateRoomLabelPositions();
  }

  private updateRoomLabelPositions(): void {
    for (const room of this.board.rooms) {
      const el = this.roomLabelEls.get(room.id);
      if (!el) continue;
      const lngLat = this.toLngLat(room.col + room.cols / 2, room.row + room.rows / 2);
      const point = this.map.project(lngLat);
      el.style.left = `${point.x}px`;
      el.style.top = `${point.y}px`;
    }
  }

  // 選んだマスを白い枠でハイライトする（ui-design.md 4.3）
  selectCell(key: CellKey | null): void {
    if (!this.ready) return;
    if (this.selectedKey) {
      this.map.setFeatureState({ source: "cells", id: this.selectedKey }, { selected: false });
    }
    this.selectedKey = key;
    if (key) {
      this.map.setFeatureState({ source: "cells", id: key }, { selected: true });
    }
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

        // 自チームの陣地に隣接しているか（rules.adjacency で 4 or 8 方向）
        const hasAdj = neighbors(board, key, rules.adjacency)
          .some((k) => state.cells[k]?.owner === myTeamId);

        const claimable =
          !isBase &&
          owner !== myTeamId &&
          hasAdj &&
          (state.points[myTeamId] ?? 0) >= calcCellCost(owner, rules);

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
    this.roomLabelEls.forEach((el) => el.remove());
    this.roomLabelEls.clear();
    this.selectedKey = null;
    this.map.remove();
  }
}
