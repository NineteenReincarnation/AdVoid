<h1 align="center">AdVoid</h1>

<p align="center"><strong>零界 · Chrome 广告拦截扩展</strong></p>

<p align="center">
  <a href="./README.md"><img src="https://img.shields.io/badge/%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87-%E5%BD%93%E5%89%8D-238636?style=for-the-badge" alt="简体中文（当前）"></a>
  <a href="./README.en.md"><img src="https://img.shields.io/badge/English-Switch-0969da?style=for-the-badge" alt="Switch to English"></a>
</p>

<p align="center">
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-2ea043?style=flat-square" alt="MIT License"></a>
  <img src="https://img.shields.io/badge/Platform-Chrome%20121%2B-3776ab?style=flat-square" alt="Chrome 121+">
  <a href="https://github.com/NineteenReincarnation/AdVoid/stargazers"><img src="https://img.shields.io/github/stars/NineteenReincarnation/AdVoid?style=flat-square&color=e3b341" alt="GitHub Stars"></a>
</p>

---

AdVoid 会拦截广告和追踪请求，清理网页上的弹窗、推广卡片和广告空位。遇到漏掉的广告，打开扩展菜单，点「点选屏蔽」，再点一下页面上的广告。下次打开这个网站，规则仍然生效。

## 安装

1. 从 [Releases](https://github.com/NineteenReincarnation/AdVoid/releases/latest) 下载 `AdVoid-1.3.0.zip`，解压到一个可以长期保留的目录。
2. 在 Chrome 地址栏输入 `chrome://extensions/`，打开「开发者模式」。
3. 点击「加载已解压的扩展程序」，选中包含 `manifest.json` 的 `extension` 文件夹。
4. 刷新安装前打开的网页。建议把 AdVoid 固定到工具栏，方便随时调整本站设置。

需要桌面版 Chrome 121 或更高版本。直接克隆仓库也能加载 `extension`，无需构建。

## 常用功能

- 只想临时隐藏一个浮层？在「本站选项」里点「临时移除元素」，刷新页面即可恢复。
- 网站打不开或结账按钮失灵时，先关闭「本站防护」再刷新。想撤销点选屏蔽，在「个人规则」里删掉对应行并保存。
- 在「增强工具」中可以清理链接追踪参数、阻止自动播放，或按关键词隐藏 YouTube 视频。B 站和 YouTube 都支持手动填写要跳过的时间段。
- YouTube 播放器出现广告时，扩展会尝试静音、加速或跳过。网站改版和视频流内嵌广告可能影响效果。

## 数据与隐私

过滤在本机执行，无需注册。扩展自带过滤表，默认定期联网更新。Chrome 设置同步、HaGeZi 域名订阅和 SponsorBlock 片段查询默认关闭。

开启社区片段查询后，SponsorBlock 能看到你的 IP 地址和视频编号哈希的前四个十六进制字符。这些信息可能帮助服务方推断你观看的视频。

[使用说明](./GUIDE.md) · [功能对照与限制](./FEATURES.md)

## 许可证

AdVoid 自有代码采用 [MIT 许可证](./LICENSE)。随包分发的过滤表和可选数据源各有许可条款，详见[第三方声明](./extension/NOTICE.txt)。
