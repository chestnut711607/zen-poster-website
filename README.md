# 海报设计小魔方 · 学堂版

本分支 `codex/poster-schools` 可单独托管为静态网站。旧版 Streamlit 和 React + FastAPI 服务分别保留在 main 和 codex/mvp-poster-core。此分支中保留了原版模板和渲染代码，用于重新生成静态资源和对照测试。

在 web 目录使用 Node 22 运行以下命令。

    npm ci
    npm run build

仅将 web/dist 作为静态网站发布。无需启动 Python API 或运行 Docker。普通部署直接使用已提交的图库和字形资源。若需重新生成，请参考 [学堂版说明](web/README.md)，生成工具的原仓库路径参数可使用上级目录 `..`。
