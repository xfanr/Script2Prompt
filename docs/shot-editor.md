# 分镜源码编辑与维护

一份完整文档表示一条分镜的一个版本。字段定义见 [JSON Schema](shot.schema.json)。

编辑已有源码时，保留未修改的字段和节点，包括预设计时范围 presetStart、presetEnd 及旧版兼容字段。预设范围应成对出现且不可嵌套。

## 复制与粘贴

复制按钮在没有选区时复制完整文档，有选区时复制片段。普通文字沿用系统复制。片段可直接插入光标位置，例如下面的内容会插入同一行。

```json
{"format":"script2prompt-fragment","version":4,"content":["拿起",{"type":"reference","value":"钥匙"},"。"]}
```

片段只含字符串、引用、注释或预设标记时，默认按行内内容拼接。需要多行时设置 `"layout":"lines"`。含镜头块或自定义时长的片段会保留计时边界。首帧只能粘贴到开头，且不能重复。

普通粘贴在光标处插入或替换选区。只有粘贴到空白分镜或主动点击「应用源码」才采用完整文档的时长上限。「应用源码」替换当前版本的详情，可撤销。角色、场景等素材配置不随详情源码复制。旧版 V1 至 V3 剪贴板源码可继续读入。

## 维护

修改文档结构后，在项目根目录运行以下命令更新 Schema 并验证文档读写。日常测试去掉 `--schema` 即可检查 Schema 是否同步。

```powershell
node_modules\.bin\esbuild.cmd tests/shot-document.ts --bundle --platform=node --outfile="$env:TEMP/s2p-doc-test.cjs"
node "$env:TEMP/s2p-doc-test.cjs" --schema
```
