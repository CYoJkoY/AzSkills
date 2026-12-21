# Brotato Wiki 人工上传清单

`brotato-wiki` 插件不会通过 API 上传文件，也不会改写 `File:` 页面。需要
图片时，插件只生成一份清单，由人类在 Wiki 浏览器中手动上传。

## 生成清单

```powershell
pwsh plugins/brotato-wiki/scripts/wiki.ps1 plan-upload `
    -Files .\icons\Rusty_Antenna.png,.\icons\Flail.png `
    -Name Rusty_Antenna.png,Flail.png `
    -Output docs\manual-upload-weapons.md `
    -Purpose "武器图标" `
    -Source "游戏文件，CC BY-SA 4.0" `
    -Note "上传前先用 file-info 确认无同名文件"
```

- `-Files`：本地图片（png、jpg、gif、webp、svg 等）。
- `-Name`：可选，每个文件一个目标 `File:` 名。
- `-Output`：必须位于 `docs/` 目录内；已有清单需 `-Force` 覆盖。
- `-Purpose`：图片用在哪个页面。
- `-Source`：来源与许可。
- `-Note` 或 `-DescriptionPath`：其他需要上传者知道的信息。

此清单只写入本地 `docs/` 文件，不会修改 Wiki。

## 清单格式

生成的 Markdown 表格（可追加“人工完成”列或勾选框）：

| # | 本地文件 | 目标 File: 名 | 页面用途 | 来源/许可 | 备注 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | Rusty_Antenna.png | Rusty_Antenna.png | 武器图标 | 游戏文件，CC BY-SA 4.0 | 先查同名 |

## 人工上传步骤

1. 对照清单确认每个本地文件存在、目标名正确、来源与许可清楚。
2. 用 `pwsh plugins/brotato-wiki/scripts/wiki.ps1 file-info <名称>` 检查是否
   已有同名文件；有则先决定是换名还是由人类在页面上替换。
3. 在浏览器登录 Wiki，打开
   <https://brotato.wiki.spellsandguns.com/Special:Upload>，逐个选择文件、
   填写摘要和许可后上传。
4. 上传完成后再次运行 `file-info`，核对文件名、sha1 与大小。
5. 在清单上勾掉已完成的行，保留记录。

不要尝试用 API、脚本或浏览器自动化批量上传；传输层会直接拒绝
`action=upload`。
