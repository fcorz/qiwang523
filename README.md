# 七王五二三

双人 H5 扑克牌游戏，支持本地人机练习和好友房。详见[规则](docs/游戏规则.md)、[实施计划](docs/实施计划.md)与[测试记录](docs/测试记录.md)。

一副 54 张牌，每人起手 5 张。用单张、对子和炸弹争夺桌上的 5、10、K。抽完牌后进入闷牌，双方扣下相同张数的牌，倒数后同时翻开。打完最后一手，100 分中得分较高的一方获胜。

<p align="center">
  <img src="docs/preview/stack.jpg" width="30%" alt="明牌压牌">
  <img src="docs/preview/burst.jpg" width="30%" alt="炸弹特效">
  <img src="docs/preview/countdown.jpg" width="30%" alt="闷牌倒数">
</p>

## 启动

使用 Node.js 22.12 以上版本。在当前目录安装并启动。

```sh
npm ci
npm run dev
```

默认地址为 http://127.0.0.1:8523 。这里的 dev 命令会构建前端、服务端并运行，修改源码后需重新构建。已构建过可直接运行 npm start。

同一局域网的两台设备试玩时，将 HOST 设为这台电脑当前的 Wi-Fi 地址。将示例中的 IP 替换成这台电脑在局域网中的地址。

```sh
HOST=192.168.1.100 PORT=8524 npm start
```

两端都打开 http://192.168.1.100:8524/ ，选择「好友对战」。建房时可填写 4 位数字或字母作为房间号，留空则随机分配。已占用的号码不能重复创建。另一方输入房间号，或打开带有 `?room=0023` 等参数的邀请链接，核对号码后点「加入房间」。双方都点击「准备好了」即开局。复制功能不可用时可手动复制弹窗中的完整链接。独立启动的服务之间不共享房间，localhost 链接只能在本机使用。

- 「人机练习」在网页加载后可以断网继续。未完成的进度、昵称、声音和最近 50 条战绩保存在同一浏览器中。清除站点数据会删除这些记录。
- 好友房两人使用不同设备或独立浏览器配置。刷新、重连时使用原来的浏览器和站点。断线后暂停，满 120 秒仍未回座，对方可以结束未完成的对局。双方均离线约 15 分钟后房间回收。
- 服务端内存保存房间。重启服务会结束现有房间。局域网 HTTP 仅供可信网络内测试。公网部署需配置 HTTPS 和同源 /ws 的 WebSocket 升级转发，保留原始 Host。当前房间号是邀请凭据，请只发给对手。

## 牌桌互动

在好友房或人机对局中，点对手头像上的礼盒就可以免费送咖啡、西瓜、苹果、玫瑰、鸡蛋或番茄。点昵称、分数或自己的牌桌头像仍可查看牌局记录。每次赠送间隔 2 秒，收到后可在 3 秒内回赠或反击。小亭也会回礼。

礼物面板里可以单独关闭互动音效或屏蔽收到的礼物。音效音量跟随出牌音效。礼物不改变牌局、分数或出牌顺序，重连时不会补播。

## 声音

首次操作后播放背景音乐。点右上角的喇叭可以分别调整音乐和音效，试听「不要、要不起、大你、炸弹、赢了」。普通话报牌默认开启，可独立关闭。

- 自己能管却放弃时播「不要」，不能管时播「要不起」。对手过牌统一播「不要」，不透露对方手牌。
- 明牌领出单张和对子只放落牌声，管上时播「大你」。各类炸弹优先播「炸弹」，录音自带爆炸声。闷牌全程不报牌，翻开后可听到非语音音效。
- 只有整局获胜才会播放「赢了」。关闭报牌仍可播放结算音乐，关闭出牌音效则同时静音。

开场曲、四句报牌和胜利音乐由项目维护者提供，分别保存在 `src/audio/opening.mp3`、`src/audio/voice/` 和 `src/audio/win.mp3`，随页面加载。音频素材的许可独立于上游代码，其他项目使用前请确认授权。

## 开发与测试

```sh
npm test
npm run build
# 以下命令需要先启动服务和安装 Playwright Chromium
npx playwright install chromium
npm run test:browser
node tests/practice.mjs
node tests/audio.mjs
node tests/showdown.mjs
node tests/bomb.mjs
node tests/gifts.mjs
```

用 BASE_URL 环境变量切换浏览器测试目标。截图输出在 test-results。服务健康检查为 /healthz。

可选容器构建与本机运行命令如下。实例只需要一个 Node 进程，无外部数据库。

```sh
docker build -t qiwang523 .
docker run --rm -p 127.0.0.1:8523:8523 qiwang523
```

## 代码与来源

- [DeskPark 基线](https://github.com/solitern/DeskPark/tree/f194993c8cc8d33b587d3807f6d2faed1543a53e)用于开发时比对，独立双人版无需下载上游目录即可构建。保留了[上游 MIT 声明](public/DeskPark-LICENSE.txt)及[前端依赖声明](public/third-party-notices.txt)。
- src/core 取自闲亭的牌组、规则接口、随机数和 Table 运行器。src/rules.ts 定义双人状态、座位视图与收分，src/ai.ts 只使用可见信息，src/game.ts 连接两种模式。
- src/components、src/styles、src/lib/sound.ts 复用和调整闲亭的矢量牌、滑选手牌、桌布、按钮及声音。src/Board.tsx 和 src/main.tsx 负责双人牌桌与大厅。
- server/server.ts、server/net.ts 和 src/protocol.ts 沿用闲亭部分网络与清理逻辑。server/rooms.ts 专用于双人好友房，关闭空位补电脑和掉线代打。src/lib/online.ts 处理前端重连。
