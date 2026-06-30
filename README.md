# Metro Coordinate Tool

一个全本地运行的地铁线路图坐标提取工具。它可以上传线路图，识别站点圆心和 OCR 站名文字框，人工校准后导出坐标 JSON，并支持把坐标写回不同业务模板。

![应用截图](screenshots/home-desktop.png)

## Features

- 本地图片上传、缩放、拖拽和坐标编辑。
- OpenCV 自动识别普通白心站点和线路起终点实心圆。
- PaddleOCR 本地识别中文站名文字框。
- 点位级绑定模式：每个点可单独配置 `center` 或 `free`。
- 支持 `Backspace` / `Delete` 删除当前选中点。
- 支持导入、导出当前编辑状态。
- 支持统一模板导入：预览对象、配置字段路径、替换预览、下载结果。
- 支持通用坐标 JSON、智慧客服 stationlist、运营公众号 GetStationList 类数据结构。

## Tech Stack

- Frontend: React, Vite, Canvas
- Backend: Flask, OpenCV, PaddleOCR
- Runtime: Node.js 20+, Python 3.10+

## Local-Only Privacy

这个项目默认只在本机运行：

- 浏览器只把图片发送到 `127.0.0.1` 的 Flask 接口。
- OCR 和点位识别都在本机执行。
- 坐标导出文件由浏览器直接下载。
- 首次 OCR 可能由 PaddleOCR 下载模型并缓存到本机。

更多说明见 [PRIVACY.md](PRIVACY.md)。

## Installation

```bash
git clone git@github.com:hyb13579/metro-coordinate-tool.git
cd metro-coordinate-tool
npm run setup
```

如果已经安装过依赖，可以跳过 `setup`，直接启动。

## Development

```bash
npm run dev
```

打开：

```text
http://127.0.0.1:5177/
```

`npm run dev` 会同时启动：

- Flask backend: `http://127.0.0.1:5057`
- Vite frontend: `http://127.0.0.1:5177`

## Production Build

```bash
npm run build
npm run backend
```

构建后，Flask 会从 `dist/` 提供前端静态文件。

## Optional Environment Variables

复制 `.env.example` 后按需设置，默认保持本地访问即可。

```bash
HOST=127.0.0.1
PORT=5057
FLASK_DEBUG=0
```

不要把 `HOST` 暴露到公网，除非你已经增加了鉴权、上传限制和生产安全配置。

## Basic Workflow

1. 点击 `上传图片`，选择线路图。
2. 点击 `自动识别点位`，生成候选站点。
3. 点击 `识别站名`，用 PaddleOCR 生成文字框。
4. 选中站点，在右侧配置 `居中绑定` 或 `自由点位`。
5. 点击 `匹配 OCR`，把 OCR 站名绑定到点位。
6. 拖动圆点调整 `ShowX / ShowY`，拖动十字调整 `MapX / MapY`。
7. 使用 `导入模板` 或 `统一导入模板` 生成业务模板坐标文件。
8. 使用 `导出 JSON` 保存当前编辑结果。

## Coordinate Fields

导出的站点结构：

```json
{
  "Id": 1,
  "Name": "站名",
  "Code": "0101",
  "MapX": 543,
  "MapY": 1699,
  "ShowX": 626,
  "ShowY": 1701,
  "BindMode": "center"
}
```

字段含义：

- `MapX / MapY`: 站名显示位置或 OCR 文字中心。
- `ShowX / ShowY`: 线路上的站点圆心。
- `BindMode`: 当前点的 OCR 绑定模式，`center` 为居中绑定，`free` 为自由点位。

## Template Import

`导入 JSON` 和 `导入模板` 的用途不同：

- `导入 JSON`: 载入当前编辑器状态，替换当前站点列表。
- `导入模板`: 用当前坐标替换模板中的 `MapX / MapY / ShowX / ShowY`，并保留模板其它字段。
- `统一导入模板`: 自动识别模板类型，并允许手动配置字段路径。

统一导入支持路径示例：

```text
MapX
MapY
fpoint[0]
ppoint[1]
Location
meta.point.x
```

点击 `替换` 前会校验：

- 路径不能为空。
- 路径不能重复。
- 路径必须存在于导入对象中。

校验通过后会弹出预览窗口，确认后再下载文件。

## Supported Template Types

### Generic JSON

包含 `MapX / MapY / ShowX / ShowY` 字段的对象或对象数组。

### Customer Service stationlist

支持类似 `var stationlist = [...]`、JSON 数组，或包含 `stationlist` 的 JSON 对象。

默认转换：

- `fpoint`: 由 `MapX / MapY` 转换，代表站名/OCR 文字位置。
- `ppoint`: 由 `ShowX / ShowY` 转换，代表线路上的站点圆心。

### Official Account GetStationList

支持数组，或包含 `Data` / `data` 数组的接口 JSON。

默认转换：

- `Location`: 由 `ShowX / ShowY` 转换为 `lon, lat` 字符串。

## Matching Rules

模板替换时会按以下顺序匹配站点：

1. `Code` / `StationId` 等编号字段。
2. 标准化后的 `Name` 精确匹配。
3. 对普通 JSON 模板，尝试部分站名匹配。
4. 对缺少名称和编号的通用坐标对象，按顺序兜底。

站名匹配会兼容末尾 `站` 字，例如模板里的 `兴庄路站` 可以匹配编辑器里的 `兴庄路`。如果出现多个候选，会在右侧提示歧义。

## Scripts

```bash
npm run setup      # install Python and Node dependencies
npm run dev        # run Flask backend and Vite frontend
npm run backend    # run Flask backend only
npm run frontend   # run Vite frontend only
npm run build      # build frontend
npm run preview    # preview frontend build
```

## Repository Hygiene

Before pushing to GitHub, avoid committing:

- `.venv/`
- `node_modules/`
- `dist/`
- `.env`
- PaddleOCR model caches
- Private map images or generated business data
- Internal IP addresses, credentials, or absolute local filesystem paths

The provided `.gitignore` excludes the common local and generated files.

## License

MIT. See [LICENSE](LICENSE).
