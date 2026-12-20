# 新大陆知识库

这里整理了 7 篇新大陆物联网竞赛笔记。单片机部分讲解如何用 STM32 和 CC2530 采集与传输数据，Python 部分介绍如何连接网关、摄像头和新大陆云平台。

**第一次做 LoRa 双板通信？** 可以先在一块 STM32 板上[采集光照和温湿度](Lora-STM32/01-Lora学习笔记.md#四光照温湿度数据获取)，把读数[显示在 OLED 上](Lora-STM32/01-Lora学习笔记.md#任务五将得到的数据显示在oled屏幕上)，再试着[用 LoRa 发给另一块板](Lora-STM32/01-Lora学习笔记.md#七lora通信)。

## 按任务找笔记

| 笔记 | 可以查到什么 |
| --- | --- |
| [STM32 与 LoRa 入门](Lora-STM32/01-Lora学习笔记.md) | 从点亮 LED、读取按键开始，逐步练习 GPIO、传感器采集、OLED 取模、串口和无线收发。 |
| [LoRa 案例讲解](Lora-STM32/02-案例讲解.md) | 从 2024 年山东中职组的远程控灯案例入手，练习按键切换数据、打包多项读数和 OLED 逐帧显示。 |
| [采样公式与引脚速查](Lora-STM32/03-采样公式.md) | 光照、空气质量和可燃气体的换算公式，以及继电器、火焰传感器和人体红外传感器的引脚用法。 |
| [CC2530 开发笔记](CC2530-Zigbee/CC2530开发笔记.md) | 按键单击、双击和长按，串口输出，BasicRF 点对点通信。包含 2022 年山东省赛题和 2023 年广西中职组样题。 |
| [Python 与 nle_library](Python-nle/01-nle_library模块.md) | 网关查询与控制、RFID 读卡、Modbus TCP 输入输出、电机调速和会员消费系统。 |
| [TP-Link 摄像头](Python-nle/02-TPLINK摄像头.md) | 登录设备、获取能力集、在 PyQt5 窗口中预览视频，以及控制云台、截图和录像。 |
| [新大陆云平台](Python-nle/03-云平台开发教程.md) | 用 Requests 登录、获取令牌、读取传感器数据和[控制执行器](Python-nle/03-云平台开发教程.md#如何用命令通过云平台打开执行器)，另有 `NetWorkBusiness` 调用示例。 |

## 跟着案例读代码

### LoRa 接收端怎么区分光照、温度和湿度？

按键决定要发送哪种读数。[发送端](https://github.com/owdf/-/blob/7b24f44c6f5d9184164210d1e2976a07d4ff319b/Lora-STM32/02-案例讲解.md?plain=1#L201-L253)把对应的数据类型写入第一个字节，再用 `memcpy` 写入读数。[接收端](https://github.com/owdf/-/blob/7b24f44c6f5d9184164210d1e2976a07d4ff319b/Lora-STM32/02-案例讲解.md?plain=1#L270-L344)根据 `data[0]` 选择显示内容和单位。

> 笔记里的 LoRa 收发示例统一使用 **433 MHz**。`NS_RadioInit` 的第一个参数以 Hz 为单位，发送端和接收端都填 `433000000`。

### CC2530 如何识别另一块板发来的亮灯指令？

[BasicRF 发送端](https://github.com/owdf/-/blob/7b24f44c6f5d9184164210d1e2976a07d4ff319b/CC2530-Zigbee/CC2530开发笔记.md?plain=1#L478-L553)的 `keyscan()` 在检测到 SW1 按下时发送 `FA 01 FB`。[接收端](https://github.com/owdf/-/blob/7b24f44c6f5d9184164210d1e2976a07d4ff319b/CC2530-Zigbee/CC2530开发笔记.md?plain=1#L555-L614)的 `process()` 先检查包长、包头和包尾，再根据中间的 `01` 点亮 LED。

> 对照两端的 `main()` 时，留意无线初始化。这个例子里，接收端调用了 `ConfigRf_Init()`，发送端定义了该函数却没有调用。

### Python 读到 RFID 卡号后，界面怎么显示会员信息？

先看[如何读取并解码卡号](https://github.com/owdf/-/blob/7b24f44c6f5d9184164210d1e2976a07d4ff319b/Python-nle/01-nle_library模块.md?plain=1#L108-L127)，再打开[临沂市赛会员消费案例](https://github.com/owdf/-/blob/7b24f44c6f5d9184164210d1e2976a07d4ff319b/Python-nle/01-nle_library模块.md?plain=1#L464-L567)。在 `getrfid()` 的读卡回调里找到卡号与会员等级的对应关系，再看 `xiaofei()` 如何判断余额是否充足。

## 动手前的准备

笔记中的代码片段用于讲解思路。仓库没有附带完整的单片机工程、Python 界面文件或设备 SDK。

- 做**单片机实验**时，先准备配套工程和驱动，核对引脚、传感器型号和通信参数，补齐示例省略的初始化代码。
- 做 **Python 实验**时，可参考[竞赛环境配置](https://github.com/owdf/-/blob/7b24f44c6f5d9184164210d1e2976a07d4ff319b/Python-nle/01-nle_library模块.md?plain=1#L569-L577)。按示例的导入语句准备 `nle_library`、PyQt5 或摄像头 SDK 等依赖，补齐界面模块，并填写自己的设备地址、端口和标识符。

<details>
<summary>在 Windows 上查看知识图谱（可选）</summary>

阅读笔记无需安装插件。要在本地查看[知识图谱](.understand-anything/knowledge-graph.json)，先安装 Claude Code 的 Understand Anything 插件，并确保本机能通过 `npx` 运行 Vite。

双击仓库根目录的 [launch.bat](launch.bat)，它会调用 [launch.ps1](launch.ps1) 查找插件中的仪表盘并启动本地预览。

</details>
