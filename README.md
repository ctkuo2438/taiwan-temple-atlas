# 臺灣廟宇巡禮圖鑑（Taiwan Temple Atlas）

互動式全台灣廟宇探索網站：主頁提供台灣 22 縣市互動地圖，滑鼠懸停浮起並點擊進入該縣市 368 鄉鎮市區地圖，再點選各「區 / 鄉 / 鎮」瀏覽廟宇小卡（主祀神祇、歷史簡介、詳細地址、一鍵開啟 Google Maps）。

## Tech Stack

- **前端**：React 19 + TypeScript + Vite 6 + Tailwind CSS v4
- **互動向量地圖**：D3-geo (`geoMercator`) + TopoJSON (`taiwan-atlas` 國土測繪中心行政區界)
- **資料爬蟲**：Python 3（純標準函式庫，免安裝額外套件）

## 資料統計與來源

- **基礎寺廟清單**：內政部全國宗教資訊系統公開資料（via `kiang/religion`），已篩選保留傳統廟宇（道教、佛教、民間信仰等）共 **11,675 間**，涵蓋全台 22 縣市、368 鄉鎮市區。
- **歷史沿革補齊**：透過 Wikidata SPARQL + 中文維基百科 API (`zh-tw`) 批次爬取並經座標與名稱精準比對，已自動配對 **1,395 間** 廟宇的詳細歷史簡介。
- **地圖連結**：每張小卡支援一鍵在 Google Maps 開啟地點頁面。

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

## 資料來源與授權

本專案的**程式碼**以 [MIT 授權](LICENSE)釋出。**資料**（`public/data/` 與 `scraper/raw/` 內的檔案）不適用 MIT，而是依下表各來源的授權條款，轉載或再利用時請標示出處。

| 內容 | 來源 | 授權 |
|---|---|---|
| 寺廟名稱、主祀神祇、地址、電話、教別、登記別 | 內政部宗教及禮制司「[全國宗教資訊系統資料-寺廟](https://data.gov.tw/dataset/8203)」，經 [kiang/religion](https://github.com/kiang/religion) 每日自動轉檔 | [政府資料開放授權條款－第1版](https://data.gov.tw/license) |
| 歷史沿革（資料中 `historySource` 為 `wikipedia` 者） | [中文維基百科](https://zh.wikipedia.org/)各寺廟條目，每筆附原條目連結（`wikiUrl`） | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.zh-hant) |
| 縣市、鄉鎮市區界線 | 內政部「[鄉鎮市區界線(TWD97經緯度)](https://data.gov.tw/dataset/7441)」，經 [taiwan-atlas](https://github.com/dkaoster/taiwan-atlas) 轉為 TopoJSON | [政府資料開放授權條款－第1版](https://data.gov.tw/license) |

### 維基百科內容（CC BY-SA 4.0）

- 歷史沿革文字節錄自各維基百科條目，作者為該條目的維基百科貢獻者（作者名單見各條目的「檢視歷史」頁面）。
- 修改內容：只取條目導言的前一至兩段，移除臺羅、臺灣話等發音標註，並截短至約 360 字以內（見 `scraper/build_web_data.py` 的 `clean_wiki_extract`）。
- 依 CC BY-SA 4.0「相同方式分享」條款，上述維基百科衍生文字以 CC BY-SA 4.0 授權釋出。轉載時請保留原條目連結與本授權聲明。

### 其他說明

- 主祀神祇依內政部登記資料原文呈現；網站上括號中的俗稱（例如「圓通自在天尊（觀音）」）為本專案加註的說明，並非內政部登記內容。
- 地圖為了總覽呈現，未繪出外傘頂洲等潮間帶沙洲（見 `scraper/build_web_data.py` 的 `DISPLAY_EXCLUDED_SANDBARS`），不影響廟宇資料。
- 「朝天法界」為本專案自行補充的資料（`scraper/custom_temples.json`），不屬於上述任何資料集。
