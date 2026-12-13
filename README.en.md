<h1 align="center">AdVoid</h1>

<p align="center"><strong>Ad blocking for Chrome</strong></p>

<p align="center">
  <a href="./README.md"><img src="https://img.shields.io/badge/%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87-%E5%88%87%E6%8D%A2-0969da?style=for-the-badge" alt="Switch to Simplified Chinese"></a>
  <a href="./README.en.md"><img src="https://img.shields.io/badge/English-Current-238636?style=for-the-badge" alt="English (current)"></a>
</p>

<p align="center">
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-2ea043?style=flat-square" alt="MIT License"></a>
  <img src="https://img.shields.io/badge/Platform-Chrome%20121%2B-3776ab?style=flat-square" alt="Chrome 121+">
  <a href="https://github.com/NineteenReincarnation/AdVoid/stargazers"><img src="https://img.shields.io/github/stars/NineteenReincarnation/AdVoid?style=flat-square&color=e3b341" alt="GitHub Stars"></a>
</p>

---

AdVoid blocks ad and tracking requests and hides pop-ups, sponsored posts, and empty ad slots. If an ad slips through, open the extension menu, choose **点选屏蔽** and click the ad. AdVoid saves the rule for your next visit.

## Installation

1. Download `AdVoid-1.3.0.zip` from [Releases](https://github.com/NineteenReincarnation/AdVoid/releases/latest). Extract it to a folder you plan to keep.
2. Open `chrome://extensions/` in Chrome and turn on **Developer mode**.
3. Click **Load unpacked** and select the `extension` folder containing `manifest.json`.
4. Refresh any tabs you already had open. Pin AdVoid to the toolbar for quick access to site settings.

AdVoid requires Chrome 121 or later on desktop. You can also load the `extension` folder from a clone of this repository without a build step. The extension interface is in Simplified Chinese.

## Everyday use

- To dismiss an overlay for one visit, choose **本站选项 → 临时移除元素**. Reload the page to bring it back.
- If a page fails to load or a checkout button stops working, turn off **本站防护** and refresh. To undo a saved rule, delete its line under **个人规则** and save.
- Open **增强工具** to remove tracking parameters from links, stop autoplay, or hide YouTube videos by keyword. You can enter time ranges to skip on YouTube and Bilibili.
- When the YouTube player signals an ad, AdVoid tries to mute, speed up, or skip it. Player changes and ads embedded in a video stream can limit what it detects.

## Privacy

Filtering runs locally without an account. AdVoid periodically updates the bundled filter lists. Chrome settings sync, additional HaGeZi lists, and SponsorBlock lookups are off by default.

If you enable community segment lookups, SponsorBlock receives your IP address and the first four hexadecimal characters of a hash of the video ID. This may help the service infer which video you are watching.

[User guide (Chinese)](./GUIDE.md) · [Feature coverage and limitations (Chinese)](./FEATURES.md)

## License

AdVoid's original code is available under the [MIT License](./LICENSE). The bundled filter lists and optional data sources have their own terms. See the [third-party notices](./extension/NOTICE.txt).
