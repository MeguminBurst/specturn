# SpecTurn

[下载 v0.1.0](https://github.com/MeguminBurst/specturn/releases/tag/v0.1.0)　·　下载单个 HTML 后可在本地浏览器离线打开。源码与预构建版本包含在 ZIP 文件中。

![SpecTurn 运行界面](docs/preview.jpg)

Review directional changes between OpenAPI contracts and gate risky releases.

把基线和候选版本的 OpenAPI JSON 分别拖到顶部两个版本卡片。按级别或接口筛选，逐项查看旧值、新值和迁移建议。点击双箭头可反向审查。示例是一套虚构的音乐目录 API。

## 在 CI 阻止不兼容变更

```sh
node dist/specturn.mjs examples/base.json examples/next.json --check
node dist/specturn.mjs examples/base.json examples/next.json --strict --json
```

示例的 7 个接口产生 6 项阻断、2 项待确认和 2 项提示。两个命令都应返回 2。去掉门禁参数后成功比较返回 0。输入或解析错误返回 1。`--check` 遇到不兼容返回 2，`--strict` 同时拦截待确认。默认输出 Markdown，`--json` 保留原值与新值。

## 为什么同一个类型变化会有相反结论

旧客户端发出的请求仍应被新服务接受。新服务返回的响应仍应满足旧客户端的假设。请求中的枚举从三种缩到两种会拒绝历史调用。响应中的枚举从三种缩到两种通常仍能解析。代码位置见 `src/core.ts` 中的 `schema` 与 `body`。

- 比较 path、HTTP 方法、两级参数覆盖、请求体、响应状态码、媒体类型与常见 JSON 属性。数组递归检查。用已访问的对象对打断递归引用。
- 仅支持 OpenAPI 3.0 / 3.1 JSON 的常用子集。仅解析文件内指针。组合 schema、外部引用等进入人工复核，未变化的复杂组合也可能触发复核。
- 不做规范合法性验证或全量 JSON Schema 等价判定。未建模的约束、响应头、回调、服务器地址、参数序列化、复杂读写方向与鉴权组件变动可能漏报。报告只作辅助审查。请使用可信输入并在分享报告前检查内容。浏览器单文件上限 8 MB。

[OpenAPI 3.0.3 规范](https://spec.openapis.org/oas/v3.0.3.html)

## 开发与测试

双击 `dist/SpecTurn.html` 即可离线体验。开发环境使用 Node.js 24.14+ 和本机 Chromium 系浏览器。若安装路径非常规，可指定 `CHROME_PATH`。

```sh
npm ci
npm run verify
npm run format:check
```

`verify` 顺序执行严格类型检查、打包、核心测试和浏览器测试。浏览器测试会将桌面与手机截图写入 `artifacts/`。提交前运行 `npm run fmt`。仓库内附 GitHub Actions 配置。开发依赖只用于构建与测试。

## 许可

MIT · 0.1.0 · MeguminBurst
