# Agent Note: Brotato Wiki 文件上传与同名冲突处理

Status: implemented

Superseded by [2026-12-16-brotato-wiki-manual-uploads.md](2026-12-16-brotato-wiki-manual-uploads.md): API uploads are now removed.

## Problem

插件此前只能读写页面文本，无法把物品、武器、角色图标等图片上传到
`File:` 命名空间。用户要求补全“强大的图片上传能力”，并且在文件名重复时
仍然有办法继续（例如改名上传）。上传是最容易“以为成功其实没写对”的写操作：
网络中断、警告响应、同名文件都可能让本地状态与服务器不一致。

## Decision

新增 `scripts/wiki_lib/uploads.py`，并在 `api_client.py` 增加
`request_multipart()`：

- 手写 multipart 请求体，边界随机生成，字段与文件分块编码；`upload` 与
  `edit`、`login` 一样不自动重试。丢失响应时先回读文件页，而不是盲重发。
- 上传前读取站点 `maxuploadsize`（`meta=siteinfo&siprop=general`），超限
  在写入前拒绝。
- 小于等于 `--chunk-size`（默认 4 MiB）的文件一次上传；更大的文件用
  `stash=1` 分块（`offset`/`filesize`/`filekey`），最后以 `filekey` 完成。
- 同名冲突策略显式可选：`fail`（默认）、`skip`、`overwrite`、`rename`。
  `overwrite` 必须同时给出 `--summary` 与 `--ignore-warnings`；`rename`
  依次尝试 `Name (AzSkills).ext`、`Name (AzSkills 2).ext`……
- 即使预检查时名字不存在，服务器仍可能返回 `exists` 等警告（规范化或并发
  上传）。此时按策略处理：`rename` 换下一个空闲名重试，`skip` 报告已有文件，
  `fail` 停止并给出提示；`--ignore-warnings` 用警告返回的 `filekey` 重新提交。
- 上传成功后回读 `imageinfo`，比对 sha1 与大小；不一致即报错。
- `update-description` 以 `action=edit`、`assert=user`、`bot`、`maxlag`
  编辑 `File:` 页，并在保存后回读正文核对。
- 批量上传逐个执行，单个失败记入报告但不中断其余文件；命令在有失败时
  返回非零。

CLI 新增 `file-info`、`upload`、`upload-many`、`update-file`；`wiki.ps1`
转发 `-Files`、`-Name`、`-Conflict`、`-ChunkSize`、`-DescriptionPath`、
`-IgnoreWarnings`。MCP 新增只读的 `wiki_file_info` 与写入的
`wiki_upload_file`、`wiki_upload_files`、`wiki_update_file_description`，
写入工具标注为破坏性且非幂等。

## Alternatives considered

- 使用 pywikibot 等成熟框架：能力强，但为单一站点引入大量依赖与配置；
  现有客户端已经覆盖本站所需的 API，只需补 multipart。
- 同名时总是自动改名：不会覆盖数据，但用户无法主动更新旧图标；因此
  默认 `fail`，把覆盖与改名都做成显式选择。
- 上传失败后自动重试：上传不是幂等的，重试可能产生重复或半完成的文件；
  改为“报错 + 回读指引”。

## Consequences

上传是大文件的流式分块写入，比一次性上传多几次请求，但受 100 MB 限制
的站点也能处理；每次上传都多一次回读校验。`src/test-brotato-wiki.py`
覆盖 multipart 编码、四种冲突策略、警告改名的重试、显式忽略警告、分块
循环、回读不一致、批量部分失败、名称校验与 MCP 参数校验。
