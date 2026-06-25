---
title: TPLINK摄像头SDK开发
date: 2025-06-01
tags: [Python, TPLINK, 摄像头, SDK, IPC, 云台]
category: Python-nle
---

**IPCDevice**是什么：
是一个摄像头设备。
能做什么：getModel() 获取摄像头型号
getVideoPort () 获取视频播放端口号
supportMotor() 检查是否支持云台控制
**IPCDeviceContext**是什么：
设备操作控制器
能做什么：
initDev( ip ,port ) 连接设备(IP＋端口)
**TPPlayer** 是什么：
视频播放控制器
能做什么：
startRealPlay(设备) :开启实时预览
snashot  (文件路径):截图保存
startRecord(文件路径)：开始录像
stop() ：停止录像
**设备上下文概念：**
它代表了对特定物联网设备的逻辑连接和状态管理
是一个抽象句柄，封装了：
1.物理设备的网络连接信息（IP+端口）
2.设备认证状态（用户名+密码）
3.设备能力集（支持的云台控制/视频格式）
4.内部资源指针（视频流管道，会话ID等）
**能力集：**
能力集是描述设备功能特性的和支持的操作集合核心概念，相当于摄像头告诉你我能做什么，描述了对设备的支持的：
1.硬件功能（云台、变焦等）
2.视频/音频参数（分辨率，编码格式）
3.协议支持（网络协议、API接口）
4.安全特性（加密方式、认证机制）


```Python
import sys
from datetime import datetime
from PyQt5.QtCore import QThread
from PyQt5.QtWidgets import QApplication, QMainWindow
from tplink.sdk.TPOpenNative import TPOpenNative, SDKPlayerCallbackContext
from ui import Ui_MainWindow

x = 0
y = x
ctx = SDKPlayerCallbackContext()  #实例化SDKPlayer回调函数
#↓ 子线程初始化IPC并开启预览
class InitIPC(QThread):
    def __init__(self,deviceContext):
        super().__init__()
        self.deviceContext=deviceContext# 获取设备上下文
    def run(self):
        global  x,y
        TPOpenNative.SDKAppReqStart(None,0,1)
        TPOpenNative.SDKInitDevice(self.deviceContext,"172.20.4.13",80)# 初始化连接设备，第一个是参数传入设备上下文，第二个参数是设备IP地址，第三个是http端口号
        #登录回调函数
        def loginCallbak(a,status,b,c):
            if status.mError>=0:
                #获取设备能力集回调函数
                def getConnectCallBcak(a,status,b,c):
                    if status.mError>=0:
                        #获取视频播放端口回调函数
                        def getVideoPort (a,status,c,d):
                            global SystemStatus
                            #能力集获取成功操作摄像头
                            if status.mError>=0:
                                #回正摄像头
                               #参数1：设备上下文，参数2：回调函数（做完这个动作下一个要做的事情），参数3：请求ID，参数4：水平坐标，参数5：垂直坐标，参数6：通道ID（-1代表摄像头本身，大于这个数就代表透传给对应的NVR通道）
                              TPOpenNative.SDKReqMotorMoveTo(self.deviceContext,None,0,x,y,-1)

                        #获取设备播放端口
                        TPOpenNative.SDKReqGetVideoPort(self.deviceContext,getVideoPort,0)

                TPOpenNative.SDKReqConnectDev(self.deviceContext,getConnectCallBcak,0)

        #登录鉴权
        TPOpenNative.SDKReqLogin(self.deviceContext,loginCallbak,0,'admin','sh12345678')

def ctrlIPC(deviceContext,xcoord,ycoord):
    """控制摄像头的云台移动"""
    global  x, y
    x=xcoord
    y=ycoord
    TPOpenNative.SDKReqMotorMoveTo(deviceContext,None,0,x,y,-1)

class log(Ui_MainWindow,QMainWindow):
    def  __init__(self):
        super().__init__()
        self.setupUi(self)
        self.deviceContext = TPOpenNative.SDKCreateDevice()#获取设备上下文
        self.tpPlayer = TPOpenNative.SDKCreatePlayer(ctx)#获取播放器上下文
        self.winID=int (self.label.winId())
        self.ipcThread =InitIPC(self.deviceContext)  #实例初始化IPC子线程
        self.bind() #绑定视图
        self.ipcThread.start()
    def bind(self):
        #绑定视图，按键连接到函数
        global x,y 
        self.openvideo.clicked.connect(self.startIPC)
        self.closevideo.clicked.connect(self.stopIPC)
        #上即x坐标加10，以此类推
        self.hight.clicked.connect(lambda:ctrlIPC(self.deviceContext,x,y+10))
        self.down.clicked.connect(lambda:ctrlIPC(self.deviceContext,x,y-10))
        self.left.clicked.connect(lambda:ctrlIPC(self.deviceContext,x+10,y))
        self.right.clicked.connect(lambda:ctrlIPC(self.deviceContext,x-10,y))
        self.Reset.clicked.connect(self.reset)
        self.openvideo_2.clicked.connect(self.snapshot)
        # self.startmake.cliked.connect(lambda:self.strat(0))录屏函数被我注释掉了，可以用这个
        # self.remove.cliked.connect(lambda:self.start(0))
    def  reset(self):
        x1=0
        y1=x1
        TPOpenNative.SDKReqMotorMoveTo(self.deviceContext,None,0,x1,y1,-1)
    def snapshot(self):#截图函数
        fliepath="截图{}.jpg".format(datetime.now().strftime("%Y%m%d%H%M%S"))
        if TPOpenNative.SDKPlayerSnapshot(self.tpPlayer,fliepath)>= 0 :
            print(f"截图成功，文件路径：{fliepath}")
        else:
            print("截图失败")
    def start(self,mod:int):
        fliePath = "TPMakeVideo{}.mp4".format(datetime.now().strftime("%Y%m%d%H%M%S"))
        if mod==0:
            if TPOpenNative.SDKPlayerStartRecord(self.tpPlayer,fliePath)>=0:
                print(f"开始录制，文件路径：{fliePath}")
            else:
                print("录制失败")
        else:
            if TPOpenNative.SDKplayerStopRecord(self.tpPlayer)  >= 0:
                print(f"结束录制，文件路径{fliePath}")
            else:
                print("录制失败")
    def startIPC(self):
        if self.tpPlayer is None:
            self.tpPlayer = TPOpenNative.SDKCreatePlayer(ctx)#获取播放器上下文
        TPOpenNative.SDKPlayerStartPreview(self.tpPlayer,self.deviceContext,-1,1,self.winID)#开启预览 
    def stopIPC(self):
        TPOpenNative.SDKPlayerStopPreview(self.tpPlayer) # 关闭预览
        TPOpenNative.SDKDeletePlayer(self.tpPlayer)
        self.tpPlayer =  None #清空player上下文
        self.label.clear()#清除lable内容   


if __name__ =='__main__':
    ap=QApplication(sys.argv)
    my=log()
    my.show()
    sys.exit(ap.exec())
```

self.winID=int (self.label.winId())：这行代码是​**​实现视频嵌入显示的关键技术​**​，用于获取Qt控件在操作系统中的底层窗口标识符。也就是说把视频的画面渲染到这个组件上

