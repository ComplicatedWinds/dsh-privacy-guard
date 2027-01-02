# 信息安全中心 · Security Guard (0.0.10)

[![npm 最新版本](https://img.shields.io/npm/v/dsh-privacy-guard?style=flat-square&logo=npm&logoColor=white&color=CB3837)](https://www.npmjs.com/package/dsh-privacy-guard) [![GitHub 星标数](https://img.shields.io/github/stars/ComplicatedWinds/dsh-privacy-guard?style=flat-square&logo=github&label=Stars&color=4264A6)](https://github.com/ComplicatedWinds/dsh-privacy-guard) [![最近提交](https://img.shields.io/github/last-commit/ComplicatedWinds/dsh-privacy-guard?style=flat-square&color=16816D)](https://github.com/ComplicatedWinds/dsh-privacy-guard/commits/master/)

> 本插件适用于 DeepSeek Harness，采用 AI 辅助开发。

信息安全中心可以在 Agent 调用指定工具前**请求确认或拒绝执行**，也可以在本地工具返回的文本中隐藏计算机名、用户名和用户目录。你可以为所有会话统一设置，也可以只限制当前工作区。

## 快速上手

1. 打开「插件 → 已安装 → 信息安全中心 → 设置」，在「工作配置」中选择「当前工作区设置」。
2. 想让 Agent 修改文件前先征得同意，可在「工具执行权限」中将「文件写入与删除」设为「询问」。
3. 点击「应用配置」并确认。下次调用受限工具时，批准仅对当次调用有效。要撤销本层设置，选择「继承」后重新应用。

### 侧栏盾牌

点击左侧栏的盾牌，可以用虚构文档演练权限，也可以手动替换粘贴文本中的敏感内容。例如，将「用户文档」的「枚举」设为「允许」、「读取」设为「询问」，即可试用单次读取审批。

**演练草稿只保存在当前浏览器。** 如需启用其中支持的限制，请在「工作配置」中选择「从已保存的演练复制限制」，核对后点击「应用配置」。

## 本地安装与打包

1. 打开「插件 → 添加插件」，在「包名」框中粘贴本地 `.tgz` 安装包的完整路径，无需解压。
2. 点击「安装」，完成后选择「立即启用」。

如果只有源码，在仓库根目录依次运行 `npm ci` 和 `npm pack` 即可生成安装包。

## 在线安装

打开「插件 → 添加插件」，在「包名」框中粘贴以下任一项。

- **npm 包名**　`dsh-privacy-guard`
- **GitHub 地址**　`https://github.com/ComplicatedWinds/dsh-privacy-guard.git`

点击「安装」，完成后选择「立即启用」。如果 npm 上还没有你需要的版本，可使用本地安装包。

## 功能与设置

| 功能 | 用法 |
| --- | --- |
| 工具执行权限 | 对文件枚举、读取、写入、命令和程序执行设置「询问」或「拒绝」。展开「查看工具对应关系」可核对具体工具。 |
| 工具结果掩盖 | 添加计算机名、用户名或用户目录，填写虚构值并勾选掩盖。默认关闭，开启后按需读取对应的本机信息进行匹配。 |
| 模拟参数与时钟 | 填写虚构参数，或选择时区和起始时间。Agent 可通过 `privacy_guard_read` 读取模拟值，系统时间保持不变。请勿填写密钥。 |

「Agent 全局」适用于所有工作区。工作区可以覆盖同名模拟值，也可以收紧全局权限。全局启用的掩盖和禁令仍然生效。

**保护范围**　文件规则按工具名生效。命令和程序仍可能自行读写文件，需要单独设置。身份掩盖只处理支持的本地工具返回的文本，不修改源文件或历史记录。插件不提供目录隔离或网络外发拦截。

更多说明见 [资源表单与设置说明](docs/resource-forms.md) 和 [执行边界与验收用例](docs/enforcement.md)。

## 作者与反馈

作者 `bihongcue876` · [GitHub 仓库](https://github.com/ComplicatedWinds/dsh-privacy-guard) · [反馈问题](https://github.com/ComplicatedWinds/dsh-privacy-guard/issues)
