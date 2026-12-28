# 海报设计小魔方 · 学堂版

以 zen-poster-website 的 codex/mvp-poster-core（3a8895f）为基础。Node 22 下运行 npm ci 和 npm run build，发布 dist 目录。无需数据库或 Python 服务。开发时使用 npm run dev。

## 数据与使用

网站公开提供内置模板、图库和排版资源。使用者的照片、Logo、二维码和文案在当前浏览器内存中处理，刷新或关闭页面会丢失编辑进度。使用者须自行下载成品。导出为 1080 × 1920 PNG。支持 JPG、PNG、WebP，单张最大 32 MB、5000 万像素。建议手机端使用清晰且适度压缩的图片。

## 更新素材与验证

静态资源在 public/posters。以原仓库根目录为参数，使用安装了原项目 requirements-api.txt 及 fonttools 的 Python 3.12 环境运行以下命令。原仓库需要先拉取 Git LFS 字体。

    python tools/export_assets.py ../zen-poster-mvp
    mkdir -p qa-reference
    python tools/references.py ../zen-poster-mvp
    npm run dev

打开本机开发服务的 /check.html，查看所有模板与原 Pillow 文字层的对照结果。测试页和对照原图不随 dist 上线。修改文案后，常用字由原字体的位图绘制，扩展字按需读取，未覆盖字符使用设备字体。图集包含 42 张经缩放压缩的内置背景，原图保留在源项目。模板、字形与相应的 JSON 应整体更新。

此站点与旧 Streamlit 站点和 Docker 分支独立发布，更新其中一项不会改变其他站点。
