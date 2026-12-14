# 黄山云径 · 一日徒步沙盘

交互式三维黄山游线：从汤口乘车到云谷寺，后山上、前山下。支持旋转、缩放、九段路线漫游、景点照片与晨昏光影切换。

## GitHub Pages

这是一个完整的静态网站，无需安装依赖或构建。

在仓库的 **Settings → Pages** 中选择 **Deploy from a branch**，分支选择 **main**，目录选择 **/(root)**，点击 **Save**。

## 本地预览

在项目目录运行 `python -m http.server 8000`，然后打开 `http://localhost:8000/`。JavaScript 模块与模型数据需要通过 HTTP 加载。

## 操作

- 拖动旋转，滚轮或双指缩放；按住 Shift 拖动可平移。
- 点击景点查看实景，点击路线查看分段路况。
- 播放路线漫游，切换清晨、日间和傍晚光影。

模型与用时供游线预览，请以景区当日公告和路牌为准。图片来源与署名保留在 `photos/photos.json` 及网站照片详情中；字体说明见 `assets/noto-licenses.txt`。
