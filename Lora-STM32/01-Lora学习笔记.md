---
title: Lora开发学习笔记
date: 2025-08-28
tags: [STM32, Lora, 嵌入式, OLED, 传感器, 按键, 串口]
category: Lora-STM32
---

## 一、点亮LED灯泡任务

首先导入相关头文件，#Include  导入自己的定义的头文件时是英文状态下的双引号，导入标准库文件使用<>,打开Keil5，在main.c文件里编辑：头文件：

```C
#include "oled_light.h"//led控制头文件
#include “board.h”//硬件开发板核心配置文件
void Init()
{
BoardInitMcu(); //初始化微控制核心
BoardInitPeriph();//初始化外设
}
main(void)
{
  Init();//初始化函数
  while(1)
  {
    GpioWrite(&Led1,0);//低电平0点亮LED灯，高电平熄灭LED灯
  }
}//OK那么你就可以点亮Led灯了
2.翻转电平,就是翻转LED灯的状态，如果是高电平不亮就翻转为低电平亮，以此类推
  GpioToggle(Led1);
3.交替闪烁：
由led_light.c定义了关于交替闪烁的方法：
即使用 blinkPerHelfSecond()方法，可以通过每10ms调用一次blinkPerHelfSecond()函数，实现了每0.5s交替闪烁的效果
3.呼吸灯：
同上文件中定义了关于呼吸灯的方法，首先使用 setBreathLedArg()初始化，其第一个参数为亮度的分级，建议为100，第二个为亮度等级变化的调用次数，推荐为50，随后使用startLedBreath()开启呼吸灯，然后只需要在主程序内一直调用breathLed()函数。switchLed1Breath函数可以与startLedBreath()用法相似，可以单独开启某个呼吸灯的呼吸标志位。
```

## 二、按键事件的读取：

阅读hal_key.c。我们可以得知，文件已经为我们初始化了相关引脚，并完成了配置工作。我们使用这个库主要是使用在库中的isKey_Pressed()和resetKey_()函数实现对按键的读取，isKey_Pressed()是在按键被按下后，对应的is_key_down标志位的值发生改变，因此我们读取该标志位的值即可。resetKey_()是将其对应的标志位的值重置，这常用在我们已经做完按键的反馈的事件之后进行，以便接受下一次的按键事件。因此，如果我们长时间没有处理按键的事件，标志位反应的仅仅是按过，而并非按下多少次。

```C
//首先导入相关初始化文件
#include "stm32l1xx_hal.h"
#include "hal_key.h"
//然后在初始化函数中添加keys_init(void)
int main()
{
  Init();
 while(1)
 {
   if(isKey2Pressed())
   {
     GpioWrite(&Led1,0);
   }
   if(isKey3Pressed())
   {
     GpioWrite(&Led1,1);
   }
 }
}
//以上代码的含义是，不断检测Key2和Key3的状态，若Key2被按下，则Led1低电平亮起，若Key3被按下则Led1高电平熄灭，尤其要注意的是，isKey2Pressed()，必须带括号，若不带keil5不会报错，实际运行无法检测按键状态！如果程序写的没问题却Led灯不亮，可以找一根线一头接Gnd一头接到Led灯脚检测灯珠的好坏
```

## 三、对某些端口的初始化

1.由于程序设计开发具有的不确定性，我们常常需要初始化某些特定的引脚，并读取引脚电平状态或向引脚输出高低电平，我们先找到Board.c文件阅读，可以看到对LED灯泡的端口的初始化，本次我们主要使用GpioInit(),该方法共有五个参数，我们依次展开来看。

参数一：Gpio_t *obj：在使用时需要先创建一个Gpio_t类型的变量，并在初始化时传入，方便我们后面去对其操作

参数二：PinNames pin：此处我们填写需要操作的端口，例如PB_2。

参数三：PinModes mode：此处我们可以填常见的两种，即PIN_INPUT(输入模式)，PIN_OUTPUT(输出模式)，而PIN_ALTERNATE_FCT与PIN_ANALOGIC暂时不需要我们关注。

参数四：PinConfigs config：此处我们一般写PIN_PUSH_PULL(推挽)即可。

参数五：PinTypes type：此处我们根据需要选择PIN_NO_PULL，PIN_PULL_UP，PIN_PULL_DOWN即可。

参数六：填0即可。

```C
Gpio_t Device;
int main(void)
{
  Init();
  GpioInit(&Device,PB_2,PIN_INPUT,PIN_PUSH_PULL,PIN_PULL_UP,0);
while( 1 )
    {
				if(GpioRead(&Device)==0)
					GpioWrite(&Led1,0);
				else
					GpioWrite(&Led1,1);
    }

}
```

## 四、光照温湿度数据获取：

温湿度的获取可以直接通过协议进行获取，而光照需要通过ADC（模数转换）获取，即模拟信号转换为数字信号，即可获取光照值

```C
/*
ADCS_Init()是初始化ADC的函数，进行基础配置。
AdcScanChannel()被调用时，会获取数据存到本地变量中。
AdcReadCh0()从存储的数据中，读取通道0的值。还有一个通道2的不常用就不说了
我们使用的是温湿度光照三合一模块，例程中也提供了hal_temHum.c文件来帮助我们与该模块通信获取数据。
hal_temHumInit()函数是初始化函数，初始化相应配置。
call_sht11()函数是获取数据的方法，其有两个参数，需要传入两个float类型变量的地址，分别代表温度和湿度。
*/
#include <string.h>//标准字符输出库
#include "board.h"//开发板硬件抽象层
#include "hal_key.h"//按键初始化
#include "tim-board.h"//定时器硬件抽象层
#include "timer_handles.h"//定时器中断回调管理
#include "led_light.h"//LED灯初始化
#include "adc_reader.h"//ADC驱动文件
#include <math.h>          //标准数学运算库
#include <stdio.h>         //标准输出库 
#include "stm32l1xx_hal.h" // stm32HAL库（硬件外设驱动GPIO、时钟等）
#include "sht1x.h"         // 温湿度传感驱动
#include "sht3x.h"
 
 
 
void Init() {
    BoardInitMcu();//MCU初始化
    BoardInitPeriph();//外设初始化，LED、按键、传感器等
    keys_init();//按键初始化
    setTimer2Callback(Time2Handler);
    Tim2McuInit(1);//定时器初始化，设置定时中断1ms中断一次
}
 
 
float temp=0,hum=0,light=0;//定义传感器数据
int main( void )
{
    Init();//初始化函数
	ADCS_Init();//初始化ADC
	hal_temHumInit();//初始化温湿度模块
    while( 1 )
    {
				HAL_Delay(1000);//延时1000ms
				AdcScanChannel();//启动ADC对指定通道进行扫描采样
				light=((5.0/2.0)*AdcReadCh0())*100.0;//获取光照并通过公式计算
				call_sht11(&temp,&hum);//通过数字接口获取已处理的温湿度，跳过模数转换步骤
    }
}
```

## 任务五、将得到的数据显示在OLED屏幕上

在hal_oled.c文件中定义了一系列关于OLED屏幕的函数供我们使用

```C
void OLED_Display_On(void);//开启OLED屏幕显示函数，这个是需要oled显示时必须开启的
void OLED_Display_Off(void);//关闭OLED屏幕显示
void OLED_Init();//屏幕初始化
void OLED_Clear_Page();//清空单页（行）文字
void OLED_Clear();//清空屏幕，屏幕跟没点亮的一样
void OLED_ShowString(uint8_t x,uint8_t y,uint8_t *p);//显示字符串
void OLED_DrawPoint(uint8_t x,uint8_t y,uint8_t t);//屏幕画点
void OLED_ShowCHinese(uint8_t x,uint8_t y,uint8_t no);//显示汉字
void OLED_DrawBMP(unsigned x,unsigned y,unsigned char width,unsigned char hight,unsigned char BMP[] );//显示图片
```

新大陆loraV1.1的屏幕尺寸是128x64，内部将其分为了8行4页，即0、2、4、6，因此uint8_t y的参数为0~7，**且一个高16的字符需要两行。**在显示汉字的函数中，字库来源于oledfont.c中的HZK数组，我们也可以用取模软件覆盖掉，取模方式一定是列行式！！！！（字符模式）

![image.png](images/image.png)

关于取模的一点拾遗（很重要！！！）：

如果自定义图像可以用画图或者ps将图片另存为十六位色图，也就是BMP，使用图像取模软件进行取模，图像取模我使用了PLC to lcd2002，模式选择图形模式，然后阴阳码看你自己选择，取模方式列行式，取模走向顺逆向随意，将点阵数据复制到keil5，具体看实现：
2025年8月28日补：OLED_ShowCHinese(uint8_t x,uint8_t y,no)，这三个参数的意思是：x代表字符离左边的距离，范围0~128，第二个y是从第几行开始，范围0~6，第三个就是hzk数组的索引标，也就是说可以这样理解：OLED_ShowCHinese（0,2,4）的意思就是我要让它显示一个数字，是在什么位置呢？距离左边距0像素的第二行，显示什么呢？第4个字
如果什么也没做发现点进去oledfont的文件注释显示乱码：
右上角扳手图标：encoding换成这个就好了


![image.png](images/image-1.png)

```C
#include <string.h>//标准字库
#include "board.h"//开发板硬件抽象层
#include "hal_key.h"//按键初始化，在本例题中没有用到可以省去
#include "timer_board.h"//定时器硬件抽象层
#include "timer_handles.h"//定时器中断回调管理
#include "led_light.h"//LED灯初始化文件
#include "adc_reader.h"//ADC转换初始化文件
#include <math.h>//标准数学库
#include <stdio.h>//标准输出库
#include "stm32l1xx_hal.h"//stm32L1HAl库
#include "sht1x.h"//温湿度传感器驱动
/* 光照、空气质量、可燃气体都是通过模拟量转数字量获取得来的，也就是ADC。温湿度的值是总线协议，因此无需转换*/
void Init()
{
  BoardInitMcu();
  BoardInitPeriph();
  keys_init();
  setTimer2Callback(Tim2Handler);
  Tim2McuInit(1);
}
unsigned char bmp[]={0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x80,0x70,
0x0C,0x70,0x80,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,
0x00,0x00,0x20,0x60,0x60,0xA0,0x20,0x20,0x20,0x20,0x20,0x20,0x20,0x18,0x07,0x00,
0x00,0x00,0x03,0x1C,0x20,0x20,0x20,0x20,0x20,0x20,0x20,0xA0,0x60,0x60,0x20,0x00,
0x00,0x00,0x00,0x00,0x00,0x00,0x01,0x02,0x04,0x84,0x78,0x00,0x00,0x00,0x00,0x00,
0x00,0x00,0x00,0x00,0x00,0x00,0x78,0x84,0x04,0x02,0x01,0x00,0x00,0x00,0x00,0x00,
0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x40,0x78,0x27,0x10,0x08,0x08,0x04,0x02,0x02,
0x01,0x02,0x02,0x04,0x08,0x08,0x10,0x27,0x78,0x40,0x00,0x00,0x00,0x00,0x00,0x00};
float temp=0,hum=0,light=0;
uint8_t data[20];
int main()
{
Init();
ADCS_Init();
hal_temHumInit();//一定记得添加这行，否则温湿度没有数据
OLED_Init();
OLED_Display_On();
while(1)
{
HAL_Delay(1000);//延时一秒
AdcScanChannel();//务必把这句扔在死循环函数，否则只读取一次光照
light=((5.0/2.0)*AdcReadCh0())*100.0;
call_sht11(&temp,&hum);
OLED_Clear();
OLED_ShowCHinese(0,0,24);
OLED_SHowCHinese(16,0,23);//一个字大小是16x16，要留出空来
memset(data,0,20);
sprintf((char *)data,"%.2f %%RH",hum);
OLED_ShowString(16*2,0,data);
OLED_ShowString(0,2,(uint8_t *)"EastDebug");//显示符号一定记得添加一个指针
OLED_DrawBMP(0,4,32,32,bmp);
}
}
```

运行后，在第一行显示湿度，第二行作者，第三行为五角星图像，如遇到乱码情况，优先检查取模，如果确认取模没问题检查代码。以上代码可以看到温湿度的获取跟光照不一样，这是因为光照使用的是模数转换，光敏电阻被光照射后电阻值变化产生信号传递，因此我们获取时需要添加公式，而温湿度和光照度是总线协议，取地址就可以得到，其他的公式见另一页采样公式

## 任务六、串口通信

关于串口通信定义在usatr1-board文件中已经详细定义，那么常用到的函数有如下几个：

```C
void USART1_Init(uint32_t bound);//初始化串口，bound为波特率
void USART1_Sendstr(uint8_t * data,uint16_t length);//发送uint8型数据数组，length为数据长度
uint16_t USART1_ReadRxBuffer();//接收来自串口的数据，并存入传入的数组内，返回接受的数据长度
```

```C
#include "stm32l1xx_hal.h"
#include "board.h"
#include "tim-board.h"
#include "timer_handles.h"
#include "adc_reader.h"
#include <string.h>
#include  <stdio.h>
#include "sht1x.h"
#include "sht3x.h"
void Init()
{
  BoardInitMcu();
  BoardInitPeriph();
  Keys_Init();
  setTimer2Callback(Time2Handler);
  Tim2McuInit(100);
}
uint8_t data[20];
int main()
{
  Init();
  ADCS_Init();
  hal_temHumInit();
  USART1_Init(9600);
  while(1){
    HAL_Delay(1000);
    AdcScanChannel();
    light=((5.0/2.0)*AdcReadCh0())*100.0;
    call_sht11(&temp,&hum);
    memset(data,0,20);
    sprintf((char *)data,"光照：%d",light);
    USART1_Sendstr(data,20);
    
  }
}//OK，这样我们就实现了串口发送光照数据的任务，如果想丰满功能，可以在按键检测基础上加入内容
```

## 七、Lora通信

Lora通信分为发送和接收，接收定义和初始化文件在NS_Radio.h，发送的函数是在SX1276.c中实现，多说无益，直接上教程

```C
#include "NS_Radio.h"//这个不论发送还是接收都需要导入
//....其余标准代码略
float temp=0,hum=0,light=0;
uint8_t data[30];
int main(void)
{

  Init();//重申，这个函数是初始化，必须要初始化！
  ADCS_Init();
  NS_RadioInit(433000000,10,1000,1000);//参数一是Lora载波频率单位Hz，第二个参数是功率单位dBm，SX1276芯片支持-4到20的dbm，第三个参数是接收的超时时间单位ms，第四个参数是发送的超时时间单位依旧ms
  while(1)
  {
    HAL_Delay(1000);
    AdcScanChannel();
    light=((5./2.0) *AdcReadCh0())*100.0;
    memset(data,0,20);
    sprintf((char *)data,"%.2f",light);
    SX1276Send(data,30);
  }
}
```

```C
#include "NS_Radio.h" 
//....其余标准代码略
uint8_t data[30];
int main(void){
  
  Init();
  OLED_Init();
  NS_RadioInit(433000000,10,1000,1000)//注意和发送端一致，打到同一频段上
  OLED_Display_On();
  while(1){
  
   if(RaedRadioRxBuffer(data)!=0){
   
     memset(data,0,30);
     memcpy(&light, data, sizeof(float));
     OLED_ShowCHinese();//忘了字符库哪个是光照了
     OLED_ShowCHinese();//自己去找吧
     OLED_ShowString(0,4,data);
   }
  }
}
```

呼吸灯（伪PWM）

```C
//初始化代码略
/*
首先定义两个变量，分别代表占空比和上升标志位

*/
int zkb=0,up=1;
void breath(){
  
  GpioWrite(&Led1,0);
  if (up==1){
  
    zkb++;
    if(zkb==1500)
      up=0;
    else  {
      zkb--;
      if(zkb==0)up=1;
    }
    for (int i=0;i<1500;i++){
      
      if (i>zkb)
      {
      GpioWrite(&Led1,1);
      }
    }
  }
}
```

通过函数可以看出，在主函数中循环调用该函数，当呼吸标志位为真时，则该变，否则一直维持当前亮度

```C
int main( void )
{
    Init();
    while( 1 )
    {
			breath();
			
			if(isKey2Pressed())
			{
				breathflag=1;
				resetKey2();
			}
			if(isKey3Pressed())
			{
				breathflag=0;
				resetKey3();
			}
    }
}
```

双击点亮Led2实验

```C
int count=0;//定义全局变量count用于计数
void key(){
		if(isKey2Pressed())
		{
			HAL_Delay(100);//延时用于消抖
			count++;//count由此进行自增操作
			while(isKey2Pressed());//等待松手释放
		}
}

int main(void)
{
	
	Init();
	
	while(1){
		if(count==2){
			
			GpioToggle(&Led2);//当count进行两次自增（即key2被按下两次时）进行翻转Led2操作
		}
		if(count>=4){
			HAL_Delay(10);
			GpioWrite(&Led2,1);//若count进行至少四次自增操作，则关闭Led，重置计数
			count=0;
		}
		key();
	
	}
}
```

[案例讲解](02-案例讲解.md)

[采样公式](03-采样公式.md)



