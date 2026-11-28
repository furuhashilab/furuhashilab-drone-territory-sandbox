// MapLibre GL JS を使った盤面ビュー（ui-design.md 4.1）
// 自前のスタイルで初期化し setStyle を一切使わない。
// GeoJSON ソース／レイヤーをスタイルに最初から含めることで、
// タイルの読み込みが失敗しても盤面が消えない。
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

// 国土地理院 淡色地図タイル（測量法に基づく使用）
// タイル仕様: https://maps.gsi.go.jp/development/ichiran.html
const GSI_PALE_URL = "https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png";
const GSI_ATTRIBUTION = '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank">国土地理院</a>';
// B棟9階の建物外形の出典（OpenStreetMap から取得したデータ）
const BOARD_ATTRIBUTION = 'B棟外形 © <a href="https://www.openstreetmap.org/way/361859629" target="_blank">OpenStreetMap contributors</a>';

// 全球をカバーするポリゴン（背景地図の調光レイヤー用）
const WORLD_COVER: Feature<Polygon> = {
  type: "Feature",
  properties: {},
  geometry: {
    type: "Polygon",
    coordinates: [[[-180, -85.051], [180, -85.051], [180, 85.051], [-180, 85.051], [-180, -85.051]]],
  },
};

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

    // フィーチャーを先に構築してスタイルに直接埋め込む
    const { cellFeatures, roomFeatures, baseFeatures } = this.buildFeatures();
    const style = this.buildStyle(cellFeatures, roomFeatures, baseFeatures);

    this.map = new MapLibreMap({
      container: this.container,
      style,
      center: this.toLngLat(board.totalCols / 2, board.totalRows / 2),
      zoom: 19,
      maxZoom: 22,
      pitchWithRotate: false,
      dragRotate: false,
      attributionControl: false,
    });
    this.map.touchZoomRotate.disableRotation();

    // 出典表示（畳んだ状態を初期に・国土地理院は GSI ソースの attribution から自動追加される）
    this.map.addControl(new AttributionControl({
      compact: true,
      customAttribution: BOARD_ATTRIBUTION,
    }), "bottom-right");

    // タイルの個別エラーは無視する。
    // ソース／レイヤーはスタイルに最初から含まれているため、
    // タイルが失敗しても盤面が消えることはない。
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

  // 盤面の GeoJSON フィーチャーを構築する
  private buildFeatures(): {
    cellFeatures: Feature<Polygon>[];
    roomFeatures: Feature<Polygon>[];
    baseFeatures: Feature<Polygon>[];
  } {
    const { board, teams } = this;
    const bases = Object.values(board.bases).flat();

    const cellFeatures: Feature<Polygon>[] = [];
    for (const room of board.rooms) {
      for (const key of roomCells(board, room.id)) {
        const [r, c] = key.split(",").map(Number);
        cellFeatures.push({
          type: "Feature",
          properties: { key, isBase: bases.includes(key) },
          geometry: { type: "Polygon", coordinates: [this.cellPolygon(c, r)] as [number, number][][] },
        });
      }
    }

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

    const baseFeatures: Feature<Polygon>[] = [];
    for (const [teamId, keys] of Object.entries(board.bases)) {
      const team = teams.find((t) => t.id === teamId);
      const color = team?.color ?? "#888";
      for (const key of keys) {
        const [r, c] = key.split(",").map(Number);
        baseFeatures.push({
          type: "Feature",
          properties: { teamId, color },
          geometry: { type: "Polygon", coordinates: [this.cellPolygon(c, r)] as [number, number][][] },
        });
      }
    }

    return { cellFeatures, roomFeatures, baseFeatures };
  }

  // 自前の MapLibre スタイルを構築する。
  // 盤面の全ソース／レイヤーをここに含める。
  // 明るい画面: 国土地理院の淡色地図を背景に薄く敷く。
  // 暗い画面: 背景色のみ（GSI はライト系タイルしかないため）。
  private buildStyle(
    cellFeatures: Feature<Polygon>[],
    roomFeatures: Feature<Polygon>[],
    baseFeatures: Feature<Polygon>[],
  ): StyleSpecification {
    const { dark, teams } = this;
    const bgColor = dark ? "#0B0F14" : "#F5F4F0";

    // 明るい画面のみ GSI タイルと調光レイヤーを追加
    const bgSources: StyleSpecification["sources"] = dark ? {} : {
      "gsi-pale": {
        type: "raster",
        tiles: [GSI_PALE_URL],
        tileSize: 256,
        maxzoom: 18,
        attribution: GSI_ATTRIBUTION,
      },
      "world-dim": {
        type: "geojson",
        data: WORLD_COVER,
      },
    };

    const bgLayers: StyleSpecification["layers"] = dark ? [] : [
      {
        id: "gsi-pale",
        type: "raster",
        source: "gsi-pale",
        paint: { "raster-opacity": 0.9 },
      },
      {
        id: "tile-dim",
        type: "fill",
        source: "world-dim",
        paint: {
          "fill-color": bgColor,
          "fill-opacity": 0.45,
        },
      },
    ];

    const sources: StyleSpecification["sources"] = {
      ...bgSources,
      cells: {
        type: "geojson",
        data: { type: "FeatureCollection", features: cellFeatures } as FeatureCollection,
        promoteId: "key",
      },
      rooms: {
        type: "geojson",
        data: { type: "FeatureCollection", features: roomFeatures } as FeatureCollection,
      },
      bases: {
        type: "geojson",
        data: { type: "FeatureCollection", features: baseFeatures } as FeatureCollection,
      },
    };

    const boardLayers: StyleSpecification["layers"] = [
      {
        id: "rooms-line",
        type: "line",
        source: "rooms",
        paint: {
          "line-color": dark ? "rgba(242,245,248,0.35)" : "rgba(44,44,42,0.45)",
          "line-width": 2,
        },
      },
      {
        id: "cells-fill",
        type: "fill",
        source: "cells",
        paint: {
          "fill-color": ([
            "match", ["feature-state", "owner"],
            ...teams.flatMap((t) => [t.id, t.color]),
            "rgba(44,44,42,0.06)",
          ] as ExpressionSpecification),
          "fill-opacity": ([
            "case",
            ["boolean", ["feature-state", "isBase"], false], 0.9,
            ["any", ...teams.map((t) => ["==", ["feature-state", "owner"], t.id] as ExpressionSpecification)], 0.8,
            ["boolean", ["feature-state", "claimable"], false], 0.4,
            0.15,
          ] as ExpressionSpecification),
        },
      },
      {
        id: "cells-line",
        type: "line",
        source: "cells",
        paint: {
          "line-color": dark ? "rgba(242,245,248,0.15)" : "rgba(44,44,42,0.2)",
          "line-width": 0.5,
        },
      },
      {
        id: "bases-outer",
        type: "line",
        source: "bases",
        paint: {
          "line-color": ["get", "color"] as ExpressionSpecification,
          "line-width": 3,
          "line-opacity": 0.9,
        },
      },
      {
        id: "bases-inner",
        type: "line",
        source: "bases",
        paint: {
          "line-color": dark ? "rgba(242,245,248,0.8)" : "rgba(255,255,255,0.9)",
          "line-width": 1.5,
          "line-gap-width": 1.5,
        },
      },
      {
        id: "cells-claimable",
        type: "fill",
        source: "cells",
        paint: {
          "fill-color": (["coalesce", ["feature-state", "claimableColor"], "rgba(0,0,0,0)"] as ExpressionSpecification),
          "fill-opacity": ["case", ["boolean", ["feature-state", "claimable"], false], 0.35, 0],
        },
      },
      {
        id: "cells-selected",
        type: "line",
        source: "cells",
        paint: {
          "line-color": "rgba(255,255,255,1)",
          "line-width": 2.5,
          "line-opacity": ["case", ["boolean", ["feature-state", "selected"], false], 1, 0],
        },
      },
    ];

    return {
      version: 8,
      sources,
      layers: [
        { id: "background", type: "background", paint: { "background-color": bgColor } },
        ...bgLayers,
        ...boardLayers,
      ],
    };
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
    this.updateRoomLabelPositions();
  }

  // ソース／レイヤーはスタイルに最初から含まれているため、
  // style.load 後はクリックハンドラと表示調整だけを行う
  private onStyleLoad(): void {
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
