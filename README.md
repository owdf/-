# 新大陆知识库

物联网竞赛开发知识库，覆盖 STM32 Lora、CC2530 Zigbee、Python 物联网平台三大方向。

## 📂 目录结构

```
新大陆知识/
├── README.md                  # 本文件
├── Lora-STM32/                # STM32 Lora 开发
│   ├── 01-Lora学习笔记.md      # 主线笔记：LED → 按键 → 传感器 → OLED → 串口 → Lora通信
│   ├── 02-案例讲解.md           # 竞赛真题案例（山东/广西省赛题）
│   ├── 03-采样公式.md           # 传感器公式 & GPIO 速查
│   └── images/                 # 笔记图片
├── CC2530-Zigbee/             # CC2530 Zigbee 开发
│   └── CC2530开发笔记.md        # 按键/串口/BasicRf通信/省赛真题
└── Python-nle/                # Python 物联网平台开发
    ├── 01-nle_library模块.md    # 网关控制/RFID/ModbusTCP/电机/会员系统
    ├── 02-TPLINK摄像头.md       # TPLINK IPC SDK 云台控制/预览/录像
    ├── 03-云平台开发教程.md      # 新大陆云平台 API 通讯
    └── images/                 # 笔记图片
```

## 📋 笔记索引

### Lora-STM32（STM32L1xx 系列）

| 文件 | 内容摘要 | 关键词 |
|------|---------|--------|
| [01-Lora学习笔记](Lora-STM32/01-Lora学习笔记.md) | 从点亮 LED 开始，逐步讲解按键检测、GPIO 初始化、ADC 光敏/温湿度采集、OLED 显示（含取模）、串口通信、Lora 收发、呼吸灯、双击检测 | LED, 按键, ADC, OLED, 串口, Lora, PWM |
| [02-案例讲解](Lora-STM32/02-案例讲解.md) | 2024 山东省赛 Lora 真题：远程控制 LED、多传感器数据发送与接收、OLED"动图"实现、按键切换数据类型发送 | 竞赛, Lora通信, OLED动图, memcpy |
| [03-采样公式](Lora-STM32/03-采样公式.md) | 光照/温湿度/空气质量/可燃气体传感器公式，继电器/火焰/人体红外 GPIO 操作速查，阻塞式呼吸灯模板 | 公式, GPIO, 继电器 |

### CC2530-Zigbee

| 文件 | 内容摘要 | 关键词 |
|------|---------|--------|
| [CC2530开发笔记](CC2530-Zigbee/CC2530开发笔记.md) | CC2530 基础 GPIO、串口递增发送、单击/双击/长按检测、BasicRf 点对点通信、Zigbee 远程控制 LED/呼吸灯、2022山东/2023广西省赛真题 | CC2530, Zigbee, BasicRf, 串口, 竞赛 |

### Python-nle（物联网平台开发）

| 文件 | 内容摘要 | 关键词 |
|------|---------|--------|
| [01-nle_library模块](Python-nle/01-nle_library模块.md) | 网关数据获取与控制、RFID 超高频读写、ModbusTCP IO 控制、电机速度控制、会员消费系统（临沂市赛）、PyCharm 环境配置 | 网关, RFID, ModbusTCP, PyQt5, 竞赛 |
| [02-TPLINK摄像头](Python-nle/02-TPLINK摄像头.md) | TPLINK IPC SDK：设备初始化、登录鉴权、能力集获取、实时预览、云台控制、截图/录像、Qt 视频嵌入 | TPLINK, IPC, 摄像头, SDK, 云台 |
| [03-云平台开发教程](Python-nle/03-云平台开发教程.md) | 新大陆云平台 API 通讯：使用 Python Requests 对接云平台、获取传感器数据、设备控制 | 云平台, API, Requests |

## 🔗 快速链接

- **传感器公式** → [03-采样公式](Lora-STM32/03-采样公式.md)
- **Lora 通信模板** → [01-Lora学习笔记 · 任务七](Lora-STM32/01-Lora学习笔记.md)
- **Zigbee 通信模板** → [CC2530开发笔记 · BasicRf](CC2530-Zigbee/CC2530开发笔记.md)
- **RFID 读卡** → [01-nle_library模块 · RFID](Python-nle/01-nle_library模块.md)
- **摄像头控制** → [02-TPLINK摄像头](Python-nle/02-TPLINK摄像头.md)
- **竞赛环境搭建** → [01-nle_library模块 · 末尾](Python-nle/01-nle_library模块.md)
- **云平台对接** → [03-云平台开发教程](Python-nle/03-云平台开发教程.md)

## 🏷️ 按标签浏览

- **STM32 / Lora** → `Lora-STM32/`
- **CC2530 / Zigbee** → `CC2530-Zigbee/`
- **Python / PyQt5** → `Python-nle/`
- **竞赛真题** → `02-案例讲解`, `CC2530开发笔记`
- **公式 & 参考** → `03-采样公式`
- **环境配置** → `01-nle_library模块`（末尾）, `03-云平台开发教程`

---

> 最后更新：2025-06-03 · 由 Claude Code 整理
