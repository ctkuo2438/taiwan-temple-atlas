# 臺灣廟宇巡禮圖鑑（Taiwan Temple Atlas）

互動式全台灣廟宇探索網站：主頁提供台灣 22 縣市互動地圖，滑鼠懸停浮起並點擊進入該縣市 368 鄉鎮市區地圖，再點選各「區 / 鄉 / 鎮」瀏覽廟宇小卡（主祀神祇、歷史簡介、詳細地址、一鍵開啟 Google Maps）。

## Tech Stack

- **前端**：React 19 + TypeScript + Vite 6 + Tailwind CSS v4
- **互動向量地圖**：D3-geo (`geoMercator`) + TopoJSON (`taiwan-atlas` 國土測繪中心行政區界)
- **資料爬蟲**：Python 3（純標準函式庫，免安裝額外套件）

## 資料統計與來源

- **基礎寺廟清單**：內政部全國宗教資訊系統公開資料（via `kiang/religion`），已篩選保留傳統廟宇（道教、佛教、民間信仰等）共 **11,675 間**，涵蓋全台 22 縣市、368 鄉鎮市區。
- **歷史沿革補齊**：透過 Wikidata SPARQL + 中文維基百科 API (`zh-tw`) 批次爬取並經座標與名稱精準比對，已自動配對 **1,395 間** 廟宇的詳細歷史簡介。
- **地圖導航**：每張小卡支援一鍵在 Google Maps 開啟地點頁面，以及座標直接導航。

## 快速啟動

```bash
# 1. 安裝前端依賴
npm install

# 2. 啟動開發伺服器
npm run dev
```

開啟終端機顯示的 `http://localhost:5173` 即可使用。

## 更新或擴充爬蟲資料

爬蟲與資料合併腳本皆支援快取續跑：

```bash
# 重新抓取全台灣 22 縣市原始資料與地圖 TopoJSON
npm run crawl:base

# 爬取 / 續跑維基百科台灣廟宇歷史沿革（快取於 scraper/raw/wiki_temples.json）
npm run crawl:wiki

# 合併所有資料並產出前端靜態分區 JSON（public/data/）
npm run data:build
```

若您有額外整理或從其他網站（如中研院 CRGIS、地方宮廟官網）取得的歷史資料，可存入 `scraper/raw/custom_history.json`（格式：`{ "寺廟編號": { "history": "...", "source": "crgis" } }`），再執行 `npm run data:build` 即可優先套用。

## 建置正式版（可部署至 Vercel / GitHub Pages）

```bash
npm run build
npm run preview
```
