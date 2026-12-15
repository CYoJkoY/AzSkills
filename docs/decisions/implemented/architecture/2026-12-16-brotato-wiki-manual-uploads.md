# Agent Note: Brotato Wiki 改为人工上传文件

Status: implemented

取代：[2026-12-13-brotato-wiki-file-uploads.md](2026-12-13-brotato-wiki-file-uploads.md)

## Problem

2026-12-13 的决定让插件通过 API 上传图片（单文件、批量、分块、同名冲突
策略，并可改写 `File:` 描述页）。用户随后明确要求：文件上传之类的写操作
严格禁止通过 API 批量执行；确实需要上传时，应由插件列出清单放到 `docs/`，
再由人类自行在浏览器中手动上传。

API 上传把大文件写入、同名覆盖和描述页修改都交给自动化，权限范围远大于
本插件“搬运文本”的职责；而人类在 `Special:Upload` 页面上传时可以亲自
确认文件名、许可和用途。

## Decision

- `api_client.py` 在发送前拒绝 `action=upload`（含 `stash` 分块参数），
  `request_multipart()` 直接报错，不再编码 multipart 请求体。
- `uploads.py` 只保留只读的 `file_info`（`action=query&prop=imageinfo`）和
  清单生成 `build_upload_checklist`；删除 `upload_file`、`upload_many`、
  `resolve_name`、`validate_name`、`verify_upload`、`update_description`。
- CLI 删除 `upload`、`upload-many`、`update-file`，保留 `file-info`，新增
  `plan-upload`：把每个本地文件写成一行 Markdown 清单，`--output` 必须位于
  `docs/` 目录内，已存在时需 `--force`。
- MCP 删除 `wiki_upload_file`、`wiki_upload_files`、
  `wiki_update_file_description`，保留只读的 `wiki_file_info`，新增
  `wiki_plan_upload`。
- 清单格式与人工步骤见 [人工上传清单指南](../../../brotato-wiki-manual-upload.md)。

## Alternatives considered

- 保留单文件上传、只禁批量：用户要求的是禁止 API 上传，单文件同样绕过
  了人工确认，因此一并移除。
- 用浏览器自动化代替 API：仍然是在没有人类确认的情况下操作上传页面，
  且引入更多脆弱依赖；交给人类手动完成更简单也更安全。
- 删除 `file-info`：只读查询不写入任何内容，上传后仍需要它核对文件名、
  sha1 与大小，因此保留。

## Consequences

插件不再能创建或覆盖任何 `File:` 页面，也不再需要 multipart 编码、分块
循环和同名冲突策略。图片工作变成：`plan-upload` 生成清单 → 人类在浏览器
上传 → `file-info` 核对。`src/test-brotato-wiki.py` 覆盖“`action=upload`
与 multipart 在发出请求前被拒绝”、旧 CLI/MCP 入口不存在，以及清单生成
与参数校验。
