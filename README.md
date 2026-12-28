# 海报设计小魔方

本分支 `codex/mvp-poster-core` 是 React + FastAPI 版。部署时选择仓库根目录的 `Dockerfile`，网页、图库、预览和高清导出都由同一个服务提供。原有 Streamlit 入口 `main.py` 仍可单独使用，但它显示的是旧界面。

## 部署新版

在支持 Docker 的平台上选择此分支，项目根目录设为 `.`，使用镜像自带的启动命令。服务读取平台的 `PORT`，默认 8000，健康检查路径为 `/api/health`。请将整个站点部署在域名根路径。

本机也可以运行以下命令。

```sh
git clone --branch codex/mvp-poster-core --single-branch https://github.com/chestnut711607/zen-poster-website.git
cd zen-poster-website
docker build -t zen-poster .
docker run --rm -p 127.0.0.1:8000:8000 zen-poster
```

浏览器打开 [海报设计小魔方](http://localhost:8000/)。镜像构建时安装前端和后端依赖，检查 7 个中文字体。若仓库中只有 Git LFS 指针，构建脚本会从本仓库的固定版本下载并核验大小和 SHA-256。更新字体时请同步修改 `prepare_fonts.py` 中的版本。

## 运行条件

- 建议从单实例、单进程、2 GB 内存开始。高清照片解码会占用较多内存，服务限制同时处理的图片数。
- 上传支持 JPG、PNG、WebP，单张最多 32 MB、5000 万像素。上传文件保存在实例的临时目录，后续上传时会清理超过 24 小时的文件。实例更换后可能需要重新上传。多实例部署需要先配置共享存储或会话粘性。
- 当前版本没有登录限制。仅供内部使用时，在部署平台配置访问控制。

## 本地构建与验证

使用 Python 3.12、Node.js 22.12 或更高的 22.x 版本，在仓库根目录执行。

```sh
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements-api.txt pytest
python prepare_fonts.py
npm --prefix web ci
npm --prefix web run lint
npm --prefix web run build
python -m pytest -q
python -m uvicorn api_server:app --host 127.0.0.1 --port 8000
```

服务启动后在另一个终端运行 `.venv/bin/python tests/smoke_deploy.py http://127.0.0.1:8000`，验证首页、静态资源、图库、Logo 上传、居中和 1080 × 1920 PNG 导出。开发时也可改用 `bash start_react.sh`，访问 [本地开发页面](http://localhost:7100/)。
