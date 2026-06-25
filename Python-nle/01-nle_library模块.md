---
title: nle_library模块开发笔记
date: 2025-06-01
tags: [Python, PyQt5, 物联网, 网关, RFID, ModbusTCP, 电机]
category: Python-nle
---

## 一、获取\控制网关\网关数据(需要在连接方式里启动mqttserver，端口随便填，写到下面代码里)

```Python
import json#为了解析网关回传数据
import sys
import time
from PyQt5.QtCore import QTimer
from nle_library.common.DataObserver import DataObserver
from nle_library .databus.DataBusFactory import DataBusFactory
from nle_library.databus.SocketDataBus import SocketDataBus
from nle_library.device.RfidConnector import RfidConnector
from nle_library.device.GenericConnector import GenericConnector
from nle_library.device.RFID import RFID
from nle_library.device.CenterGateway import CenterGateway
from gateui import Ui_MainWindow
from PyQt5.QtWidgets import *


class Log(Ui_MainWindow,QMainWindow):
        def __init__(self):
            super().__init__()
            self.setupUi(self)
            self.gateway=DataBusFactory.newSocketDataBus("172.20.6.16",5700)
            self.genericConnector = GenericConnector(self.gateway)
            self.api_tag_red="sanselv"
            self.api_tag_tui="sansehuang"
            
        def gettemp (self):
             self.genericConnector.sendGatewaySearch("m_temp", self.conncetReslut)#请求传感数据
            opem=self.genericConnector.sendGatewayControl("sanselv", None, 0, self.conncetReslut, 3.0)#五个参数一个也不能少，位置一个也不能调换
              self.genericConnector.sendGatewayControl("sansehuang", None,1, self.conncetReslut, 3.0)#0关1开
            self.genericConnector.sendGatewayControl("sansehong", None,1, self.conncetReslut, 3.0)#0关1开
        def  conncetReslut(self,data,status):
           shuju=json.loads(data.decode('UTF-8').replace('\\r', ''))["datas"]["api_tag"]#将中心网关响应的json数据里传感器数据的value提取出来
            shuju1=str(shuju)
           print(status)
           print("cg")


if __name__=='__main__':
    ap=QApplication(sys.argv)
    my=Log()
    my.show()
    sys.exit(ap.exec())
    #如果报错信息提示：软件中止连接，把网关里的RFID连接器停止掉

```

## RFID读取（如果报错信息提示：软件中止连接，把网关里的RFID连接器停止掉）

```Python
import json
import sys
import threading
import time

from PyQt5.QtCore import QTimer
from nle_library.common.DataObserver import DataObserver
from nle_library .databus.DataBusFactory import DataBusFactory
from nle_library.databus.SocketDataBus import SocketDataBus
from nle_library.device.RfidConnector import RfidConnector
from nle_library.device.GenericConnector import GenericConnector
from nle_library.device.RFID import RFID
from nle_library.device.CenterGateway import CenterGateway
from gateui import Ui_MainWindow
from PyQt5.QtWidgets import *


class Log(Ui_MainWindow,QMainWindow):
        def __init__(self):
            super().__init__()
            self.setupUi(self)
            self.databus=DataBusFactory.newSocketDataBus("172.20.6.15",6001)
            self.con=GenericConnector(self.databus,self.connectResult)#22,23行是连接网络设备的固定格式，不要变，但是后面的self.connectResult是可加可不加的
            self.rfid=RFID()#实例化RFID方法，可以使用decodeReadSingleEpc方法解码读出UHF卡片的值
            self.timer = QTimer()
            self.timer.timeout.connect(self.getrfid)
            self.timer.start(500)#每0.5秒读取一次

        def getrfid(self):#获取的参数
                self.con.readSingleEpc(self.readSingleEpcCallback, timeout=2)
                time.sleep(0.5)


        def connectResult(self, isSuccess):
            print("isSuccess=", isSuccess)

        def readSingleEpcCallback(self, data, isTimeout):#三个参数缺一不可，第二个data是主要的，后面那个是验证连没连上的，打酱油的
            print("isTimeout=", isTimeout)
            if self.rfid.isReadSingleEpcFrame(data):#解码读取Epc，如果不这样的话会输出HEX格式的码，不利于后续开发，if语句加不加都行
                print(f"EPC:{self.rfid.decodeReadSingleEpcFrame(data)}")


if __name__=='__main__':
    ap=QApplication(sys.argv)
    my=Log()
    my.show()
    sys.exit(ap.exec())
    
    ——————————分————————割——————————线
import time
from nle_library.databus.DataBusFactory import DataBusFactory
from nle_library.device.GenericConnector import GenericConnector
from nle_library.device.RFID import RFID
class log():
    def __init__(self):
        super().__init__()
        self.data=DataBusFactory.newSocketDataBus("172.20.5.15",6001)
        self.gen=GenericConnector(self.data)
        self.rf=RFID()
    def getRf(self):
        self.gen.readSingleEpc(self.readSingleEpcCallback,timeout=2)
        time.sleep(0.5)
    def readSingleEpcCallback(self,data,istimeout):
        print(istimeout)
        self.rf.isReadSingleEpcFrame(data)
        num=self.rf.decodeReadSingleEpcFrame(data)
        data1=num[0]
        print(data1)
#不到二十行代码公式，很简单
```

```Python
import sys
import time
from PyQt5.QtCore import QTimer
from PyQt5.QtGui import QIcon
from nle_library.device.RFID import RFID
from nle_library.device.GenericConnector import GenericConnector
from nle_library.databus.DataBusFactory import DataBusFactory
from nle_library.device.CenterGateway import CenterGateway
from PyQt5.QtWidgets import *
from serial import *
from ui import Ui_MainWindow
class window(Ui_MainWindow,QMainWindow):
    def __init__(self):
        super().__init__()
        self.setupUi(self)


        self.sercty=DataBusFactory.newSocketDataBus("172.20.4.15",6001)
        self.rfct=DataBusFactory.newSocketDataBus("172.20.4.16",57500)
        self.Cen=GenericConnector(self.rfct,self.connect)
        self.rfctt=GenericConnector(self.sercty)
        self.rf=RFID()
        self.timer=QTimer()
        self.timer.timeout.connect(self.getrf)
        self.timer.start(500)#定时每500ms调用getrf方法读取超高频卡片的值

        self.api_tui_open="tuigan1"
        self.api_tui_close="tuigan2"
        self.api_red="pinshanhong"
import sys
import time
from PyQt5.QtCore import QTimer
from PyQt5.QtGui import QIcon
from nle_library.device.RFID import RFID
from nle_library.device.GenericConnector import GenericConnector
from nle_library.databus.DataBusFactory import DataBusFactory
from nle_library.device.CenterGateway import CenterGateway
from PyQt5.QtWidgets import *
from serial import *
from ui import Ui_MainWindow
class man(Ui_MainWindow,QMainWindow):
    def __init__(self):
        super().__init__()
        self.setupUi(self)


        self.sercty=DataBusFactory.newSocketDataBus("172.20.4.15",6001)
        self.rfct=DataBusFactory.newSocketDataBus("172.20.4.16",57500)
        self.Cen=GenericConnector(self.rfct,self.connect)
        self.rfctt=GenericConnector(self.sercty)
        self.rf=RFID()
        self.timer=QTimer()
        self.timer.timeout.connect(self.getrf)
        self.timer.start(500)#定时每500ms调用getrf方法读取超高频卡片的值

        self.api_tui_open="tuigan1"
        self.api_tui_close="tuigan2"
        self.api_red="pinshanhong"
        self.Cen.sendGatewayControl(self.api_tui_open,None,1,self.huitiao,3.0)#第一个参数是设备标识符，第二个回调函数，现在是“发后不管”模式，第三个是命令0开1关，RGB之类的填写数值就OK了，第四个是设备响应后的回调函数，第五个参数是超时设置
        self.Cen.sendGatewayControl(self.api_tui_close,None,0,self.huitiao,3.0)
        self.Cen.sendGatewayControl(self.api_red, None, 0, self.huitiao, 3.0)
    def connect(self,issucess):
        print(issucess)#弃之报错，添之无味
    def huitiao(self,data,status):
        print(data)
        print(status)
    def getrf(self):
        self.rfctt.readSingleEpc(self.panduan,timeout=2)
    def panduan(self,data,istimeout):
        print(istimeout)
        num=self.rf.decodeReadSingleEpcFrame(data)
        print(num)#将获取到的卡片编码以解码的方式输出
        if (num[0]=="e28068940000402244b36c8b"):#这也是固定的，返回值是一个数组，数组首位必定是卡片码，可以进行判断
            self.label.setText("欢迎您进入小区")
            self.Cen.sendGatewayControl(self.api_tui_open,None,0,self.huitiao,3.0)
            time.sleep(0.5)
            self.Cen.sendGatewayControl(self.api_tui_close,None,1,self.huitiao,3.0)
            self.Cen.sendGatewayControl(self.api_red, None, 0, self.huitiao, 3.0)
            time.sleep(12)
            self.Cen.sendGatewayControl(self.api_tui_close, None, 0, self.huitiao, 3.0)
            time.sleep(0.5)
            self.Cen.sendGatewayControl(self.api_tui_open,None,1,self.huitiao,3.0)
            self.label.setText("请刷卡验证身份")
        else :
            self.label.setText("!非本小区用户")
            self.Cen.sendGatewayControl(self.api_red, None, 1, self.huitiao, 3.0)

if __name__=='__main__':
    ap=QApplication(sys.argv)
    ap.setWindowIcon(QIcon("D:\qt_project\yanzheng\icon.png"))
    my=man()
    my.show()
    sys.exit(ap.exec())




     self.Cen.sendGatewayControl(self.api_tui_open,None,1,self.huitiao,3.0)
        self.Cen.sendGatewayControl(self.api_tui_close,None,0,self.huitiao,3.0)
        self.Cen.sendGatewayControl(self.api_red, None, 0, self.huitiao, 3.0)
    def connect(self,issucess):
        print(issucess)#弃之报错，添之无味
    def huitiao(self,data,status):
        print(data)
        print(status)
    def getrf(self):
        self.rfctt.readSingleEpc(self.panduan,timeout=2)
    def panduan(self,data,istimeout):
        print(istimeout)
        num=self.rf.decodeReadSingleEpcFrame(data)
        print(num)#将获取到的卡片编码以解码的方式输出
        if (num[0]=="e28068940000402244b36c8b"):#这也是固定的，返回值是一个数组，数组首位必定是卡片码，可以进行判断
            self.label.setText("欢迎您进入小区")
            self.Cen.sendGatewayControl(self.api_tui_open,None,0,self.huitiao,3.0)
            time.sleep(0.5)
            self.Cen.sendGatewayControl(self.api_tui_close,None,1,self.huitiao,3.0)
            self.Cen.sendGatewayControl(self.api_red, None, 0, self.huitiao, 3.0)
            time.sleep(12)
            self.Cen.sendGatewayControl(self.api_tui_close, None, 0, self.huitiao, 3.0)
            time.sleep(0.5)
            self.Cen.sendGatewayControl(self.api_tui_open,None,1,self.huitiao,3.0)
            self.label.setText("请刷卡验证身份")
        else :
            self.label.setText("!非本小区用户")
            self.Cen.sendGatewayControl(self.api_red, None, 1, self.huitiao, 3.0)

if __name__=='__main__':
    ap=QApplication(sys.argv)
    ap.setWindowIcon(QIcon("D:\qt_project\yanzheng\icon.png"))
    my=man()
    my.show()
    sys.exit(ap.exec())




     
```

***需要注意的是***，打包时要用命令pyinstaller -w -D xxxx.py（第一个隐藏控制台，第二个是打包完还有文件夹） 关于网关的打包需要用到serial模块
如    

![image.png](images/image.png)

```Python
import sys
from PyQt5.QtCore import QTimer
from nle_library.device.GenericConnector import GenericConnector
from nle_library.databus.DataBusFactory import DataBusFactory
from nle_library.device.ModbusTcpDev import ModbusTcpDev
from ui import Ui_mainWindow
from PyQt5.QtWidgets import *


class admin(Ui_mainWindow,QMainWindow):
    def __init__(self):
        super().__init__()
        self.setupUi(self)

        self.iot1=DataBusFactory.newSocketDataBus("172.20.4.21",502)
        self.iot2=DataBusFactory.newSocketDataBus("172.20.4.22",502)
        self.iott1=GenericConnector(self.iot1)
        self.iott2=GenericConnector(self.iot2)

        self.time=QTimer()
        self.time.timeout.connect(self.getai)
        self.time.start(1000)

        self.mod=ModbusTcpDev()
        self.mod2=ModbusTcpDev()

        self.iott2.sendTCPSetDoVlue(1, 2, False, None, 0.5)#参数1从机地址，参数2对应DO口的端口号，参数3对应输出True开，False关，参数4回调函数，参数5超时时间
        self.iott2.sendTCPSetDoVlue(1, 1, True, None, 0.5)
        self.iott2.sendTCPSetDoVlue(1, 6, False, None, 0.5)

    def getai(self):
        def callback(data,status):
            print(status)
            di_frame = self.mod.getTCPIOTDigitalInput(data)
            print(di_frame)
            if (di_frame[1]==True):
                self.iott2.sendTCPSetDoVlue(1, 2, True, None, 0.5)
                print("行程开关被触发")
                self.label.setText("垃圾运输中，请注意安全")
                self.iott2.sendTCPSetDoVlue(1, 1, False, None, 0.5)
                self.iott1.sendTCPSetDoVlue(1, 6, True, None, 0.5)
                if (di_frame[2]==True):
                    print("限位开关被触发")
                    self.iott1.sendTCPSetDoVlue(1,2, True, None, 0.5)
                    self.iott1.sendTCPSetDoVlue(1,6, False, None, 0.5)
        self.iott2.sendTCPReadDI(1, callback)


if __name__=='__main__':
    ap=QApplication(sys.argv)
    my=admin()
    my.show()
    sys.exit(ap.exec())
   #它的本质上是此方法通过 Modbus TCP 协议向指定设备发送 单线圈写入指令（功能码 0x05），控制继电器的通断状态。其底层实现封装请求帧
```

```Python
import sys
import time

from PyQt5.QtCore import QTimer
from nle_library.device.GenericConnector import GenericConnector
from nle_library.databus.DataBusFactory import DataBusFactory
from nle_library.device.ModbusTcpDev import ModbusTcpDev
from ui import Ui_mainWindow
from PyQt5.QtWidgets import *



class admin(Ui_mainWindow,QMainWindow):
    def __init__(self):
        super().__init__()
        self.setupUi(self)

        self.iot1=DataBusFactory.newSocketDataBus("172.20.4.21",502)
        self.iot2=DataBusFactory.newSocketDataBus("172.20.4.22",502)
        self.iott1=GenericConnector(self.iot1)
        self.iott2=GenericConnector(self.iot2)

        self.time=QTimer()
        self.aikou=[0,4]#Ai口通道编号，0，2,4只有这三个参数
        self.time.timeout.connect(self.read)#无明参数传入
        self.time.start(1000)

        self.mod2=ModbusTcpDev()#实例化ModbusTcpDev方法，必须加括号
    def read(self):
      self.readAI(self.aikou)#调用读取方法
    def readAI_CallBack(self,data,status):
      print(status)#打印响应状态，其实没什么用
      val=self.mod2.getTCPIOTAnalogInput(data)#解析数据
      #根据通道计算物理量，通过标准IOT采样公式
      """
      光照：1.25*val-5000
      温度：4.375*val/1000-27.5
      湿度：6.25*val/1000-25
      """
      #根据通道遍历数据，这个方法绝对不能省略
      if i==0:
          print(f"温度：{4.375 *val /1000  -27.5}")
      elif i==4:
          print(f"湿度：{6.25  * val /1000-27}")
       #↓生成索引 0, 1, 2，用于遍历 code中的每个通道编号
      for i in range(len(code)):#↓第二个参数 code[i]即目标寄存器地址
          self.iott1.sendTCPgetIOTVirtData(1, code[i], readAI_callBack)  # 发送读取IOT AI口数据报文
           time.sleep(1)  # 稍作延时.
            
#启动函数略

```

电机控制系统（基于CenterGatewayControl）

```Python
import sys
from nle_library.device.GenericConnector import GenericConnector#通用连接器回调函数
from nle_library.device.CenterGateway import CenterGateway#中心网关驱动
from nle_library.databus.DataBusFactory import  DataBusFactory
from PyQt5.QtWidgets  import *
from eleui   import Ui_MainWindow
from loginui import Ui_Form
"""下面到mian皆为登录窗口的构造实现"""
#定义一个窗口类，继承自Qwidget和UI_Form(QTd里做的Qwidgetui文件转py)
class login(QWidget,Ui_Form):
    def __init__(self):
        super().__init__()#对超类的调用
        self.setupUi(self)#加载组件
        self.pushButton.clicked.connect(self.dugement)#登录按钮连接到槽函数
        self.m=mianwind()#实例化主窗口


    def log(self):
      #编辑错误信息
        relay=QMessageBox(self,"错误","请检查账户密码后重试",QMessageBox.Yes|QMessageBox.No,QMessageBox.Yes)#参数一：父组件名称，2：组件的选项，3默认选项
        if relay==QMessageBox.Yes:
            return
        if relay==QMessageBox.No:
            QMessageBox.warning(self, "错误", "请检查账户密码后重试", QMessageBox.Yes | QMessageBox.No, QMessageBox.Yes)
    def dugement(self):
        name=self.lineEdit.text()#获取lineEdit的数据
        password=self.lineEdit_2.text()
        if  name=='1'and password=='1':#比较账密是否正确，如果正确关闭当前页面显示主页面
          
            login.close(self)
            self.m.show()
        else:
            self.log()#如果不是，弹出报错弹窗

class mianwind(Ui_MainWindow,QMainWindow):
    def  __init__(self):
        super().__init__()
        self.setupUi(self)

        self.data=DataBusFactory.newSocketDataBus('172.20.8.16',5020)#网关的端口在设置连接方式——》GatewayServer——》先启动，点右上角修改，改成被动请求，端口号同步到这里
        self.gen=GenericConnector(self.data)

        self.api_sped = "dianji2"#电机的api标识符
        self.gen.sendGatewayControl("dianji2", None, 0, self.GatewayControl_callBack, 3.0)#重申，五个参数一个也不能少！否则网关无反应，Python无报错很头疼

        self.horizontalSlider.valueChanged.connect(self.setsped)#这里horizontalSlider有两个属性，当前的是实时变动的，还有一个是sliderPressed，这个意思就是当松手后发射信号，两者区别就是一个随着数值变动发射信号，一个是你松手才发射

        self.pushButton.clicked.connect(self.way)
        self.horizontalSlider.setValue(0)#初始化值为0
        self.horizontalSlider.setMaximum(100)#设置最大值，目前测出电机的速度上限是100
        self.horizontalSlider.setMinimum(0)#最小值
        self.horizontalSlider.setPageStep(1)#步长，这个一定要设，而且是整数，否则会无反应，切记，不允许浮点数传参
    def way(self):
        self.tx=self.textEdit.toPlainText()
        self.gen.sendGatewayControl("dianji1", None, f"{self.tx}", self.GatewayControl_callBack, 3.0)#这五个参数是，第一个是api标识符，第二个回调函数（现在是发后不管），第三个控制数值，第四个设备响应回调函数，哪个f"{self.tx}"这个形式一定要是这样字符串的占位符，否则无效

    def setsped(self):
        speed=self.horizontalSlider.value()
        self.label_5.setText(str(speed))
        print(speed)
        self.gen.sendGatewayControl("dianji2",None,f"{speed}",self.GatewayControl_callBack,3.0)

    def GatewayControl_callBack(self,status):
        print(status)#这样写会报警告GatewayControl_callBack() takes 1 positional argument but 3 were given，不用管，能用就行不影响
        

if __name__=='__main__':
    ap=QApplication(sys.argv)
    my=login()
    my.show()
    ap.exit(ap.exec_())
```

[TPLINK](02-TPLINK摄像头.md)

临沂市赛，要求开发会员消费系统，每个会员默认余额997，三个会员等级，支持充值消费功能，余额不足提醒充值

```Python
from nle_library.device.GenericConnector import GenericConnector
from nle_library.device.RFID import RFID
from nle_library.databus.DataBusFactory import DataBusFactory

from ui import Ui_MainWindow
from PyQt5.QtWidgets import *

import sys
from PyQt5.QtCore import QTimer
from PyQt5.QtGui import QIcon
class mainwind(Ui_MainWindow,QMainWindow):
    def __init__(self):
        super().__init__()
        self.setupUi(self)

        self.time=QTimer()
        self.time.timeout.connect(self.getrfid)
        self.time.start(1000)#设置每一秒调用getrfid方法读取卡号


        self.data=DataBusFactory.newSocketDataBus('172.20.4.15',6001)
        self.gen=GenericConnector(self.data)#通用连接器
        
        self.pushButton.clicked.connect(self.chongzhi)#按钮绑定事件
        self.pushButton_2.clicked.connect(self.xiaofei)

        self.rf=RFID()#实例化RFID方法，用于解码读取卡号

        self.banlance1 = 997#定义变量
        self.banlance2 = 997
        self.banlance3 = 997

    def getrfid(self):#读卡号以及对卡号处理的方法
        def  readepc(data,status):#这两个参数必须有
            self.username=self.rf.decodeReadSingleEpcFrame(data)
            self.user=self.username[0]#列表提取卡号
            print(self.user)
            if self.user!='':#防止卡号为空，也可以把！=‘’去掉
                if self.user=='e28069950000501264973aa0':
                    self.label_4.setText('刘彻')#设置lable
                    self.label_6.setText(str('997'))
                    self.label_2.setText('永久会员')
                if self.user=='e28068940000402244b3748b':
                    self.label_4.setText('田牛')
                    self.label_6.setText(str('997'))
                    self.label_2.setText('黑金会员')
                if self.user=='e28068940000402244b3508b':
                    self.label_4.setText('明杰')
                    self.label_6.setText(str('997'))
                    self.label_2.setText('白金会员')
        self.gen.readSingleEpc(readepc)#读取卡号
    def xiaofei(self):
      """这个函数是比较偷懒的，我分成两个方法"""
        if self.label_4.text()=='刘彻':#嵌套读取
            user1balance=int(self.textEdit.toPlainText() )#这个方法就是获取linetext文本内容的方法
            self.banlanceli=self.banlance1-user1balance#扣减处理
            if self.banlanceli<0:#如果扣除完金额小于0
                QMessageBox.warning(self,'提示','余额不足，请充值！',QMessageBox.Yes)
            else:
                self.banlance1=self.banlanceli
                self.label_6.setText(str(self.banlanceli))
        elif self.label_4.text()=='田牛':
            user2balance=int(self.textEdit.toPlainText())
            self.banlanceli2=self.banlance2-user2balance
            if self.banlanceli2<0:
                QMessageBox.warning(self,'提示','余额不足，请充值！',QMessageBox.Yes)
            else:
                self.banlance2=self.banlanceli2
                self.label_6.setText(str(self.banlanceli2))
        elif self.label_4.text()=='明杰':
            user1balance=int(self.textEdit.toPlainText())
            self.banlanceli3=self.banlance3-user1balance
            if self.banlanceli3<0:
                QMessageBox.warning(self,'提示','余额不足，请充值！',QMessageBox.Yes)
            else:
                self.banlance3=self.banlanceli3
                self.label_6.setText(str(self.banlanceli3))
    def chongzhi(self):#充值函数，少了一个
        if self.label_4.text() == '明杰':
            user1balance = int(self.textEdit.toPlainText())
            self.banlanceli3 = self.banlance1 + user1balance
            self.banlance1 = self.banlanceli3
            self.label_6.setText(str(self.banlanceli))
        elif self.label_4.text() == '田牛':
            user1balance = int(self.textEdit.toPlainText())
            self.banlanceli = self.banlance1 + user1balance
            self.banlance1 = self.banlanceli
            self.label_6.setText(str(self.banlanceli))





if __name__=='__main__':
    app=QApplication(sys.argv)
    my=mainwind()
    my.show()
    my.setWindowIcon(QIcon(r"D:\qt_project\sepend\256.jpg"))
    sys.exit(app.exec_())

```

竞赛环境中，配置Python环境的教程：
1.解压赛事提供的包，安装Pycham2022.1，打开Python3.6.8安装向导，记得勾选 Add Path添加Python环境到计算机，一定记得勾选！安装Pycham记得创建桌面快捷方式
2.打开Pycham，新建项目（New Porject），虚拟环境Python解释器配置为刚才安装的Python，进入虚拟环境
3.点击右上角的齿轮，点击Plugins选择插件，点击installed旁边的齿轮，选择install  plugin fromDisk（从磁盘中安装）
4.解压插件（后缀名.jar），选择插件，重启Pycham
5.进入后点击下面的terminal终端，先cd到安装依赖包的路径下，然后输入：
pip install --no-index --find-links=./ -r -xxx.txt(txt为依赖包内的文本文档)
（如果提示：无法将pip识别为xxxx..，检查环境变量）等号后面可以替换成绝对路径，当前./的意思是当前路径
6.直接在C盘找designer.exe文件，或者在sit-package\qt5-appliction下寻找

