---
title: Lora开发学习笔记
date: 2025-08-28
tags: [STM32, Lora, 嵌入式, OLED, 传感器, 按键, 串口]
category: Lora-STM32
---

下面的示例以 Keil 5 中的配套板卡工程为基础。每段带 `main` 的代码对应一个独立练习，选一段放入工程，不要把多个 `main` 拼在一起。示例使用 C99，输出小数时请确认工程的 `snprintf` 支持浮点格式。

板卡的驱动和字库不随笔记提供。把代码移到其他工程时，先核对头文件、引脚、按键事件和 OLED 字库索引。若工程已有初始化函数，请合并相应步骤，避免重复定义。

## 一、点亮LED灯泡任务

用 `#include "board.h"` 引入板级定义。示例板上的 LED 低电平点亮，高电平熄灭。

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

- **翻转电平**可用 `GpioToggle(&Led1);`。在循环里每次先执行 `HAL_Delay(500);` 再翻转，就能让亮、灭各维持约半秒。
- **交替闪烁**可查看 `led_light.c` 中的 `blinkPerHelfSecond()`，按配套例程每 10 ms 调用一次。请核对工程中的实际函数名。
- **呼吸灯**可查看 `setBreathLedArg(100, 50)` 的亮度分级和刷新次数设置。调用 `startLedBreath()` 后需要循环执行 `breathLed()`。文末另有软件模拟亮度渐变的练习。

## 二、按键事件的读取：

这段代码按 `hal_key.c` 锁存按键事件的方式编写。`isKey2Pressed()` 读取的是“按过”标志，处理后要调用 `resetKey2()`。未清除前连续按多次也可能只留下一个标志。若驱动直接返回引脚电平，请改用消抖后的按下沿，避免长按时重复触发。

Key2 点亮 LED1，Key3 熄灭 LED1。调用函数时必须写括号，`if (isKey2Pressed)` 判断的是函数地址。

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

## 三、对某些端口的初始化

以读取 PB2 为例。这里将它设为上拉输入，读到低电平就点亮 LED1。实验时请先确认 PB2 未被继电器等其他外设占用。

`GpioInit` 在这个例程中接收六个参数，依次为 GPIO 对象地址、引脚、模式、输出类型、上下拉和初始值。输入使用 `PIN_INPUT`，输出使用 `PIN_OUTPUT`。上下拉可按电路选用 `PIN_NO_PULL`、`PIN_PULL_UP` 或 `PIN_PULL_DOWN`。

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

## 四、光照温湿度数据获取：

三合一模块的光照信号走 ADC。`ADCS_Init()` 只需初始化一次，每次取新读数都要先执行 `AdcScanChannel()`，再调用 `AdcReadCh0()` 读取通道 0 的电压。光照换算系数对应笔记中的模块。

温湿度通过数字接口读取。先用 `hal_temHumInit()` 初始化，再把两个 `float` 变量的地址传给 `call_sht11`。在调试器中可观察三个采样变量。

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

## 任务五、将得到的数据显示在OLED屏幕上

先调用 `OLED_Init()` 和 `OLED_Display_On()`。`OLED_Clear()` 清屏，`OLED_ShowString` 显示字符串，`OLED_ShowCHinese` 按索引显示字库里的汉字。还可以在 `hal_oled.c` 查找 `OLED_Clear_Page`、`OLED_DrawPoint`、`OLED_DrawBMP` 和 `OLED_Display_Off` 的实现。

新大陆 LoRa V1.1 示例的屏幕为 128×64 像素，横坐标为 0 到 127，纵向按每 8 像素一页分成 8 页。一个 16×16 汉字占两页，整行排版可从页 0、2、4、6 开始，横坐标最多取 112。`OLED_ShowCHinese(0, 2, 4)` 在横坐标 0、第 2 页开始显示字库中索引为 4 的字。

![OLED 字模设置](images/image.png)

汉字字模来自 `oledfont.c` 中的 `HZK` 数组。用取模工具时，文字选字符模式，图片先另存为 BMP，再选图形模式。示例使用列行式，阴阳码和扫描方向要与驱动的读取方式匹配。若源文件中的中文注释乱码，先检查 Keil 的文件编码设置。

![Keil 文件编码设置](images/image-1.png)

下例在第 0 页显示湿度，第 2 页显示署名，从第 4 页开始画一颗 32×32 的五角星。单色图像需要 `32 × 32 ÷ 8 = 128` 字节。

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

## 七、Lora通信

这组收发程序通过 LoRa 传输光照文本，例如 `125.00`。两端都使用 `NS_RadioInit(433000000, 10, 1000, 1000)`，四个参数依次表示载波频率（Hz）、功率（dBm）、接收超时（ms）和发送超时（ms）。载波频率统一为 **433 MHz**。

### 发送端

`SX1276Send` 只发送格式化后的数字字符，不发送结尾的 `\0`。按屏幕还可容纳的 12 个半角字符限制发送长度，格式为非负十进制数，保留两位小数。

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

## 练习二、双击点亮 LED2

本例假定按键驱动已消抖，按一次只产生一个事件。第一次按 Key2 时记下时间，第二次在 300 ms 内到达就翻转一次 LED2，并立即清除计数。超时后下一次按键重新计为第一次。初始熄灭，所以连续两组双击会先亮后灭。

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

[案例讲解](02-案例讲解.md) · [采样公式](03-采样公式.md)
