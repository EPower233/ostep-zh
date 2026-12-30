# 操作系统导论（OSTEP）

[在线阅读](https://epower233.github.io/ostep-zh/) · [中文目录](https://epower233.github.io/ostep-zh/zh/) · [English contents](https://epower233.github.io/ostep-zh/en/) · [EPower 的计算机书架](https://github.com/EPower233/EPower-Books)

Remzi H. Arpaci-Dusseau、Andrea C. Arpaci-Dusseau 著。*Operating Systems: Three Easy Pieces* 从[虚拟化](https://epower233.github.io/ostep-zh/zh/virtualization/part-virtualization/)、[并发](https://epower233.github.io/ostep-zh/zh/concurrency/part-concurrency/)和[持久性](https://epower233.github.io/ostep-zh/zh/persistence/part-persistence/)三个主题讲解操作系统。

## 中英文版章号

中文版收录第 1–50 章。英文 1.10 版另有[第 44 章 闪存 SSD](https://epower233.github.io/ostep-zh/en/persistence/file-ssd/)、[第 52–57 章 安全](https://epower233.github.io/ostep-zh/en/security/dialogue-security/)和[附录 D 监视器](https://epower233.github.io/ostep-zh/en/appendices/threads-monitors/)。两版沿用各自的编号。

| 中文版 | 英文 1.10 版 |
| --- | --- |
| [第 44 章 数据完整性和保护](https://epower233.github.io/ostep-zh/zh/persistence/file-integrity/)至第 50 章 | [第 45 章](https://epower233.github.io/ostep-zh/en/persistence/file-integrity/)至第 51 章 |
| [附录 D 关于实验室的对话](https://epower233.github.io/ostep-zh/zh/appendices/dialogue-labs/)至附录 G | [附录 E](https://epower233.github.io/ostep-zh/en/appendices/dialogue-labs/)至附录 H |

## 原书与练习

作者在[前言](https://epower233.github.io/ostep-zh/zh/intro/preface/)中说明，免费在线章节仍受版权保护，并请读者直接从作者网站获取章节。

[中文原版](https://pages.cs.wisc.edu/~remzi/OSTEP/Chinese/) · [英文原版](https://pages.cs.wisc.edu/~remzi/OSTEP/) · [官方作业与模拟器](https://github.com/remzi-arpacidusseau/ostep-homework)

## 阅读与检索

有两种语言的章节可选“中文”“English”或“中英对照”。对照时，宽屏左右并排，窄屏上下排列，两种语言随页面一起滚动。

按 `Ctrl+K`、`⌘K` 或 `/` 搜索全书。打开 **Aa** 可调字号、行距和纸色，也可打开“单页与打印版”。用“书签与笔记”标记段落，回到首页可继续阅读。进度、书签和笔记保存在当前浏览器。

## 本地预览

在仓库根目录使用 Node.js 22，以下命令适用于 Bash。

```sh
npm ci
export PAGES_BASE_PATH=/ostep-zh/
npm run build
npm run preview
```

打开终端显示的预览地址。若从网站根路径提供内容，将 `PAGES_BASE_PATH` 设为 `/`。
