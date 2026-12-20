---
title: Lora开发学习笔记
date: 2025-08-28
tags: [STM32, Lora, 嵌入式, OLED, 传感器, 按键, 串口]
category: Lora-STM32
---

下面的示例以 Keil 5 中的配套板卡工程为基础。每段带 `main` 的代码对应一个独立练习，选一段放入工程，不要把多个 `main` 拼在一起。示例使用 C99，输出小数时请确认工程的 `snprintf` 支持浮点格式。

板卡的驱动和字库不随笔记提供。把代码移到其他工程时，先核对头文件、引脚、按键事件和 OLED 字库索引。若工程已有初始化函数，请合并相应步骤，避免重复定义。

第一次读这些程序，可以先找 `main` 中的 `Init()` 和 `while (1)`。前者只在启动时执行一次，后者一直重复。比如点亮 LED 只需写一次电平，想看到光照变化则要在循环里重新采样。

## 一、点亮LED灯泡任务

用 `#include "board.h"` 引入板级定义。示例板上的 LED 低电平点亮，高电平熄灭。

先看 `Init()` 里的两步。`BoardInitMcu()` 初始化微控制器，`BoardInitPeriph()` 初始化板上外设。回到 `main` 后，`GpioWrite(&Led1, 0)` 把 LED1 对应的引脚拉低。后面的循环不再改这个引脚，所以 LED1 应该常亮。

```C
#include <stdint.h>
#include "board.h"
#include "stm32l1xx_hal.h"
#include "led_light.h"

static void Init(void)
{
    BoardInitMcu();
    BoardInitPeriph();
}

int main(void)
{
    Init();
    GpioWrite(&Led1, 0);  // 点亮 LED1
    while (1) {
        // 单次写入后保持电平。如需闪烁，在此处加入延时和电平翻转。
    }
}
```

确认常亮后，试着只把 `GpioWrite` 的第二个参数改成 `1`。如果两次现象相同，先核对 `Led1` 指向的引脚和板上的灯号，再检查板级初始化是否配置了这个输出。

- **翻转电平**可用 `GpioToggle(&Led1);`。在循环里每次先执行 `HAL_Delay(500);` 再翻转，就能让亮、灭各维持约半秒。把翻转语句放在循环外只会切换一次。
- **交替闪烁**可查看 `led_light.c` 中的 `blinkPerHelfSecond()`，按配套例程每 10 ms 调用一次。请核对工程中的实际函数名。
- **呼吸灯**可查看 `setBreathLedArg(100, 50)` 的亮度分级和刷新次数设置。调用 `startLedBreath()` 后需要循环执行 `breathLed()`。文末另有软件模拟亮度渐变的练习。

## 二、按键事件的读取：

这段代码按 `hal_key.c` 锁存按键事件的方式编写。驱动发现一次按下就记下一个标志，即使已经松手，主循环仍能读到“按过”。未清除前连续按多次也可能只留下一个标志。若驱动直接返回引脚电平，请改用消抖后的按下沿，避免长按时重复触发。

按 Key2 时，`isKey2Pressed()` 读到标志，`resetKey2()` 清掉本次事件，随后程序写低电平点亮 LED1。松开 Key2 不会灭灯，按 Key3 才会写高电平。清除按键标志和改变灯的状态是两个独立操作。

```C
#include <stdint.h>
#include "board.h"
#include "stm32l1xx_hal.h"
#include "hal_key.h"
#include "tim-board.h"
#include "timer_handles.h"
#include "led_light.h"

static void Init(void)
{
    BoardInitMcu();
    BoardInitPeriph();
    keys_init();
    setTimer2Callback(Time2Handler);
    Tim2McuInit(1);
}

int main(void)
{
    Init();
    while (1) {
        if (isKey2Pressed()) {
            resetKey2();
            GpioWrite(&Led1, 0);
        }
        if (isKey3Pressed()) {
            resetKey3();
            GpioWrite(&Led1, 1);
        }
    }
}
```

如果 LED1 一直不受控制，可以在 `resetKey2()` 和 `resetKey3()` 两处分别打断点。按键后都进不去，先检查 `keys_init()`、定时器回调和启动语句是否执行。每次循环都进同一分支，则要检查标志是否清除、调用是否写了括号。`if (isKey2Pressed)` 判断的是函数地址。

这两个 `if` 会依次执行。如果同一轮同时读到两个事件，程序先点亮再熄灭，最后 LED1 是灭的。

## 三、对某些端口的初始化

以读取 PB2 为例。这里将它设为上拉输入，读到低电平就点亮 LED1。实验时请先确认 PB2 未被继电器等其他外设占用。

`GpioInit` 在这个例程中接收六个参数，依次为 GPIO 对象地址、引脚、模式、输出类型、上下拉和初始值。输入使用 `PIN_INPUT`，输出使用 `PIN_OUTPUT`。上下拉可按电路选用 `PIN_NO_PULL`、`PIN_PULL_UP` 或 `PIN_PULL_DOWN`。

这里 `device` 代表 PB2。初始化和读取都传 `&device`，写入时换成 `&Led1`。最后一个参数虽然填了 `0`，但 PB2 处在输入模式，程序要靠 `GpioRead` 得知引脚的实际电平。

```C
#include <stdint.h>
#include "board.h"
#include "stm32l1xx_hal.h"
#include "led_light.h"

static void Init(void)
{
    BoardInitMcu();
    BoardInitPeriph();
}

int main(void)
{
    Gpio_t device;
    Init();
    GpioInit(&device, PB_2, PIN_INPUT, PIN_PUSH_PULL, PIN_PULL_UP, 0);
    while (1) {
        GpioWrite(&Led1, GpioRead(&device) == 0 ? 0 : 1);
    }
}
```

读 `条件 ? 值一 : 值二` 时，条件成立就取值一，否则取值二。这里 PB2 为低电平时写 `0` 点亮 LED1，为高电平时写 `1` 熄灭 LED1。上拉输入在没有外部电路拉低时通常读到高电平。和上一节比较，输入一变，下一轮循环就会更新灯的状态。

## 四、光照温湿度数据获取：

三合一模块的光照信号走 ADC。`ADCS_Init()` 只需初始化一次，每次取新读数都要先执行 `AdcScanChannel()`，再调用 `AdcReadCh0()` 读取通道 0 的电压。光照换算系数对应笔记中的模块。

温湿度通过数字接口读取。先用 `hal_temHumInit()` 初始化，再把两个 `float` 变量的地址传给 `call_sht11`。函数通过第一个地址写回温度 `temp`，通过第二个地址写回湿度 `hum`。调换这两个参数会把两项读数放错位置。

```C
#include <stdint.h>
#include "board.h"
#include "stm32l1xx_hal.h"
#include "adc_reader.h"
#include "sht1x.h"
#include "sht3x.h"

static void Init(void)
{
    BoardInitMcu();
    BoardInitPeriph();
    ADCS_Init();
    hal_temHumInit();
}

float temp, hum, light;

int main(void)
{
    Init();
    while (1) {
        AdcScanChannel();
        light = 2.5f * AdcReadCh0() * 100.0f;
        call_sht11(&temp, &hum);
        HAL_Delay(1000);
    }
}
```

这段代码没有显示或串口输出。可以在 `HAL_Delay(1000)` 处打断点，在 Keil 的 Watch 窗口中加入 `light`、`temp` 和 `hum`。放行到下次断点时，三个变量都已重新采集过一次。每轮还包括采样时间，实际间隔会比延时本身长。

试着遮挡光照传感器，再对比两次的 `light`。按本例公式，若通道电压为 0.50 V，算出的照度就是 `2.5 × 0.50 × 100 = 125` lx。若光照始终不变，先确认每轮都执行了扫描，再看通道电压是否变化。若只有温湿度异常，就从数字接口的初始化和参数顺序查起。

## 任务五、将得到的数据显示在OLED屏幕上

先调用 `OLED_Init()` 和 `OLED_Display_On()`。`OLED_Clear()` 清屏，`OLED_ShowString` 显示字符串，`OLED_ShowCHinese` 按索引显示字库里的汉字。还可以在 `hal_oled.c` 查找 `OLED_Clear_Page`、`OLED_DrawPoint`、`OLED_DrawBMP` 和 `OLED_Display_Off` 的实现。

新大陆 LoRa V1.1 示例的屏幕为 128×64 像素，横坐标为 0 到 127，纵向按每 8 像素一页分成 8 页。一个 16×16 汉字占两页，整行排版可从页 0、2、4、6 开始，横坐标最多取 112。`OLED_ShowCHinese(0, 2, 4)` 在横坐标 0、第 2 页开始显示字库中索引为 4 的字。

![OLED 字模设置](images/image.png)

汉字字模来自 `oledfont.c` 中的 `HZK` 数组。用取模工具时，文字选字符模式，图片先另存为 BMP，再选图形模式。示例使用列行式，阴阳码和扫描方向要与驱动的读取方式匹配。若源文件中的中文注释乱码，检查 Keil 的文件编码设置。下图选中的是 `Chinese GB2312 (Simplified)`，应按源文件实际编码选择。这个设置影响编辑器里的文字，屏幕上的汉字还要看字库和取模方向。

![Keil 文件编码设置](images/image-1.png)

下例在第 0 页显示湿度，第 2 页显示署名，从第 4 页开始画一颗 32×32 的五角星。单色图像需要 `32 × 32 ÷ 8 = 128` 字节。

先跳过 `bmp` 数组，从 `main` 读起。每轮程序读取温湿度、清屏，再依次画汉字、数值、署名和图案。虽然 `call_sht11` 写回两个值，这次只显示 `hum`。若湿度为 64.75，格式串 `"%.2f %%RH"` 中的 `%.2f` 保留两位小数，`%%` 输出一个百分号，最终文字为 `64.75 %RH`。

```C
#include <stdint.h>
#include <stdio.h>
#include "board.h"
#include "stm32l1xx_hal.h"
#include "led_light.h"
#include "sht1x.h"
#include "sht3x.h"
#include "hal_oled.h"

static void Init(void)
{
    BoardInitMcu();
    BoardInitPeriph();
    hal_temHumInit();
    OLED_Init();
    OLED_Display_On();
}

static unsigned char bmp[] = {
    0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x80,0x70,
    0x0C,0x70,0x80,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,
    0x00,0x00,0x20,0x60,0x60,0xA0,0x20,0x20,0x20,0x20,0x20,0x20,0x20,0x18,0x07,0x00,
    0x00,0x00,0x03,0x1C,0x20,0x20,0x20,0x20,0x20,0x20,0x20,0xA0,0x60,0x60,0x20,0x00,
    0x00,0x00,0x00,0x00,0x00,0x00,0x01,0x02,0x04,0x84,0x78,0x00,0x00,0x00,0x00,0x00,
    0x00,0x00,0x00,0x00,0x00,0x00,0x78,0x84,0x04,0x02,0x01,0x00,0x00,0x00,0x00,0x00,
    0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x40,0x78,0x27,0x10,0x08,0x08,0x04,0x02,0x02,
    0x01,0x02,0x02,0x04,0x08,0x08,0x10,0x27,0x78,0x40,0x00,0x00,0x00,0x00,0x00,0x00
};

int main(void)
{
    float temp, hum;
    uint8_t data[24];
    Init();
    while (1) {
        call_sht11(&temp, &hum);
        OLED_Clear();
        OLED_ShowCHinese(0, 0, 24);
        OLED_ShowCHinese(16, 0, 23);
        int n = snprintf((char *)data, sizeof data, "%.2f %%RH", hum);
        if (n > 0 && n <= 12) {
            OLED_ShowString(32, 0, data);
        }
        OLED_ShowString(0, 2, (uint8_t *)"EastDebug");
        OLED_DrawBMP(0, 4, 32, 32, bmp);
        HAL_Delay(1000);
    }
}
```

**为什么数值从横坐标 32 开始？** 前两个汉字各占 16 像素，剩下 96 像素。按每个半角字符宽 8 像素计算，还能放 12 个字符，因此代码检查 `n <= 12`。五角星高 32 像素，从第 4 页画到第 7 页，刚好用完屏幕下半部分。

如果能看到 `EastDebug` 和五角星，只有汉字不对，先看字库的 24、23 号字模。如果汉字正常但数字缺失，先查看 `hum`、`data` 和 `n`，确认浮点格式化成功且字符数没有超限。

## 任务六、串口通信

`USART1_Init(9600)` 设置波特率，串口助手也选 9600。`USART1_Sendstr` 的第二个参数是实际发送的字节数。下面用 `snprintf` 将光照浮点值格式化为文本，只发送有效字符和换行符。接收数据时请按工程中 `USART1_ReadRxBuffer` 的声明传参，检查实际收到的长度。

```C
#include <stdint.h>
#include <stdio.h>
#include "board.h"
#include "stm32l1xx_hal.h"
#include "adc_reader.h"
// 如 board.h 没有声明 USART1_Init 和 USART1_Sendstr，请补充本工程的串口头文件。

static void Init(void)
{
    BoardInitMcu();
    BoardInitPeriph();
    ADCS_Init();
    USART1_Init(9600);
}

int main(void)
{
    uint8_t data[32];
    Init();
    while (1) {
        AdcScanChannel();
        float light = 2.5f * AdcReadCh0() * 100.0f;
        int n = snprintf((char *)data, sizeof data, "Light: %.2f lx\r\n", light);
        if (n > 0 && (size_t)n < sizeof data) {
            USART1_Sendstr(data, (uint16_t)n);
        }
        HAL_Delay(1000);
    }
}
```

用第四节采样时假设的 0.50 V 举例，串口助手按文本显示时应看到 `Light: 125.00 lx`，下一次读数另起一行。末尾的 `\r\n` 占两个字节，整行共 18 字节。

`data[32]` 表示最多能存 32 字节。`snprintf` 返回完整文本需要的字节数 `n`，不含字符串结尾的 `\0`。要留出这个结束符的位置，所以只有 `0 < n < 32` 时才发送。如果调试器里 `data` 内容正确而串口助手里是乱码，先核对串口号和波特率。若看到一串十六进制数，检查助手的显示模式。

## 七、Lora通信

这组收发程序通过 LoRa 传输光照文本，例如 `125.00`。两端都使用 `NS_RadioInit(433000000, 10, 1000, 1000)`，四个参数依次表示载波频率（Hz）、功率（dBm）、接收超时（ms）和发送超时（ms）。载波频率统一为 **433 MHz**。

给两块板分别烧录下面的发送端和接收端程序。先让接收端进入循环，再启动发送端。可以对照同一笔光照读数在两端的 `data` 和 `n`，判断问题发生在采样、传输还是显示环节。

### 发送端

`SX1276Send` 只发送格式化后的数字字符，不发送结尾的 `\0`。按屏幕还可容纳的 12 个半角字符限制发送长度，格式为非负十进制数，保留两位小数。

例如光照值为 125 时，`snprintf` 得到 `125.00`，`n` 为 6。最短的合法文本是 `0.00`，有 4 个字符。如果发送函数始终没有执行，在长度判断处看 `n` 和首字符，负号或超长文本都会被拦下。

```C
#include <stdint.h>
#include <stdio.h>
#include "board.h"
#include "stm32l1xx_hal.h"
#include "adc_reader.h"
#include "NS_Radio.h"

static void Init(void)
{
    BoardInitMcu();
    BoardInitPeriph();
    ADCS_Init();
    NS_RadioInit(433000000, 10, 1000, 1000);
}

int main(void)
{
    static uint8_t data[32];
    Init();
    while (1) {
        AdcScanChannel();
        float light = 2.5f * AdcReadCh0() * 100.0f;
        int n = snprintf((char *)data, sizeof data, "%.2f", light);
        if (n >= 4 && n <= 12 && data[0] != '-') {
            SX1276Send(data, (uint8_t)n);
        }
        HAL_Delay(1000);
    }
}
```

### 接收端

`ReadRadioRxBuffer` 先把收到的内容写入缓冲区，再返回字节数。下例按单帧至多 255 字节预留空间。这个接口没有容量参数，移植时应先核对驱动最大写入长度。只对长度和数字格式都正确的文本包补 `\0`，然后交给 OLED。发送的是文本，接收端无须把字符的字节重新解释为 `float`。

```C
#include <stdint.h>
#include "board.h"
#include "stm32l1xx_hal.h"
#include "led_light.h"
#include "hal_oled.h"
#include "NS_Radio.h"

static void Init(void)
{
    BoardInitMcu();
    BoardInitPeriph();
    OLED_Init();
    OLED_Display_On();
    NS_RadioInit(433000000, 10, 1000, 1000);
}

int main(void)
{
    static uint8_t data[256];
    Init();
    while (1) {
        uint16_t n = ReadRadioRxBuffer(data);
        if (n < 4 || n > 12 || data[n - 3] != '.') {
            continue;
        }
        int valid = 1;
        for (uint16_t i = 0; i < n; ++i) {
            if (i != n - 3 && (data[i] < '0' || data[i] > '9')) {
                valid = 0;
                break;
            }
        }
        if (!valid) {
            continue;
        }
        data[n] = '\0';
        OLED_Clear();
        OLED_ShowCHinese(0, 0, 29);
        OLED_ShowCHinese(16, 0, 30);
        OLED_ShowString(32, 0, data);
    }
}
```

以 `125.00` 为例，6 个字节的下标从 0 到 5。小数点位于 `n - 3`，即下标 3，后面恰好有两位数字。接收端先检查长度，再查小数点和其余字符，最后在 `data[6]` 写入 `\0`。串口例子中带单位和换行的整行文本不能直接发给这个接收端。

如果屏幕一直保留旧值，观察 `ReadRadioRxBuffer` 返回后的 `n`。一直为 0 时，确认发送端确实调用了 `SX1276Send`，再对照两端无线参数。若 `n` 大于 0，就看是否在长度、格式检查处执行了 `continue`。这些分支都在清屏之前，收到不合要求的包不会擦掉上一次读数。

## 练习一、软件模拟呼吸灯

把一个周期分成 1500 份，LED1 在低电平时点亮。Key2 开始渐变，Key3 暂停在当前亮度。暂停时仍要输出相同占空比的脉冲。软件循环的实际周期与主频、编译优化和其他任务有关。

```C
#include <stdint.h>
#include "board.h"
#include "stm32l1xx_hal.h"
#include "hal_key.h"
#include "tim-board.h"
#include "timer_handles.h"
#include "led_light.h"

static void Init(void)
{
    BoardInitMcu();
    BoardInitPeriph();
    keys_init();
    setTimer2Callback(Time2Handler);
    Tim2McuInit(1);
}

static void breath(int running)
{
    static int duty = 0;
    static int step = 1;

    for (int i = 0; i < 1500; ++i) {
        GpioWrite(&Led1, i < duty ? 0 : 1);
    }
    if (running) {
        duty += step;
        if (duty == 1500 || duty == 0) {
            step = -step;
        }
    }
}

int main(void)
{
    int running = 0;
    Init();
    while (1) {
        if (isKey2Pressed()) {
            resetKey2();
            running = 1;
        }
        if (isKey3Pressed()) {
            resetKey3();
            running = 0;
        }
        breath(running);
    }
}
```

一次 `breath(running)` 只输出一个周期。`duty` 决定这个周期里有多少次写低电平。例如 `duty = 750` 时，前 750 次写低电平，后 750 次写高电平，点亮的时间约占一半。`duty` 到达 1500 或 0 时，程序将 `step` 的正负号反过来，让亮度从渐亮转为渐暗，或从渐暗转为渐亮。

`duty` 和 `step` 用 `static` 保存上次调用后的值。开始时 `running = 0` 且 `duty = 0`，所以要先按 Key2。渐亮时按 Key3，再按 Key2，观察是否从暂停的位置继续变化。如果把 `breath` 整个放进 `if (running)`，暂停时就只会保留最后一次写入的电平。

## 练习二、双击点亮 LED2

本例假定按键驱动已消抖，按一次只产生一个事件。第一次按 Key2 时用 `first` 记下时间，并把 `waiting` 置为 1，表示正在等第二次。如果 300 ms 内再次按下，就翻转一次 LED2 并把 `waiting` 清零。初始熄灭，所以连续两组双击会先亮后灭。

```C
#include <stdint.h>
#include "board.h"
#include "stm32l1xx_hal.h"
#include "hal_key.h"
#include "tim-board.h"
#include "timer_handles.h"
#include "led_light.h"

static void Init(void)
{
    BoardInitMcu();
    BoardInitPeriph();
    keys_init();
    setTimer2Callback(Time2Handler);
    Tim2McuInit(1);
}

int main(void)
{
    uint32_t first = 0;
    int waiting = 0;
    Init();
    GpioWrite(&Led2, 1);
    while (1) {
        uint32_t now = HAL_GetTick();
        if (waiting && now - first > 300U) {
            waiting = 0;
        }
        if (isKey2Pressed()) {
            resetKey2();
            if (waiting) {
                GpioToggle(&Led2);
                waiting = 0;
            } else {
                first = now;
                waiting = 1;
            }
        }
    }
}
```

假设主循环在 1000 ms 读到第一次按键。若在 1300 ms 读到第二次，两次相差恰好 300 ms，仍算双击。若到 1301 ms 才读到第二次，程序会先取消等待，再把这次按键记作新一组的第一次。

可以先单击一次，等一秒确认灯没变，再快速按两次。若只按一次就翻转，检查驱动是否产生了重复事件。若快速按两次也没反应，在不暂停程序的情况下观察按键事件，断点停留会影响对双击间隔的判断。

[案例讲解](02-案例讲解.md) · [采样公式](03-采样公式.md)
