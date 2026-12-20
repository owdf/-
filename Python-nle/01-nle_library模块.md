---
title: nle_library模块开发笔记
date: 2025-06-01
tags: [Python, PyQt5, 物联网, 网关, RFID, ModbusTCP, 电机]
category: Python-nle
---

这些例子使用竞赛资料里的 `nle_library` 和 PyQt5。首次使用可以先看[竞赛环境配置](#竞赛环境配置)。准备好 Qt Designer 生成的界面模块，并核对类名、控件名、设备地址、端口和标识符。各小节使用不同的实训设备，示例地址不必相同。

除明确标出的两个读卡模块外，各个窗口示例分别保存、分别运行。网关、推杆和电机示例会向设备写入数据。先核对实际接线、输出含义和设备限位，再接入执行器。

## 查询网关数据和控制三色灯

在网关的连接设置中启动与程序匹配的服务，把监听端口填进 `newSocketDataBus`。先看连接和查询回调，再试控制。下例连接成功后查询温度，点击状态栏按钮才发送三色灯指令。

`sendGatewaySearch` 与 `sendGatewayControl` 的响应可能不同，分开处理。仅当 `datas` 中存在所查标识符时才按该键取值。若实际返回的是列表或其他结构，先查看输出，再根据该版本的响应字段解析。

```python
import json
import sys

from PyQt5.QtCore import Qt, pyqtSignal
from PyQt5.QtWidgets import QApplication, QMainWindow, QPushButton
from nle_library.databus.DataBusFactory import DataBusFactory
from nle_library.device.GenericConnector import GenericConnector
from gateui import Ui_MainWindow


class GatewayWindow(QMainWindow, Ui_MainWindow):
    connected = pyqtSignal(bool)
    tag = "m_temp"

    def __init__(self):
        super().__init__()
        self.setupUi(self)
        self.lamps = QPushButton("设置三色灯", self)
        self.statusBar().addPermanentWidget(self.lamps)
        self.lamps.setEnabled(False)
        self.lamps.clicked.connect(self.set_lamps)
        self.connected.connect(self.on_connect, Qt.QueuedConnection)
        self.bus = DataBusFactory.newSocketDataBus("172.20.6.16", 5700)
        self.connector = GenericConnector(self.bus, self.connected.emit)

    def on_connect(self, success):
        self.lamps.setEnabled(success)
        if success:
            self.connector.sendGatewaySearch(self.tag, self.on_temperature)
        else:
            print("网关连接失败，请检查地址和端口")

    def on_temperature(self, data, status):
        try:
            reply = json.loads(data)  # 支持 UTF-8 字节串或字符串
        except (TypeError, ValueError) as error:
            print("网关响应无法解析", status, error)
            return
        values = reply.get("datas") if isinstance(reply, dict) else None
        if isinstance(values, dict) and self.tag in values:
            print(self.tag, values[self.tag])
        else:
            print("请核对响应结构和标识符", status, reply)

    def set_lamps(self):
        for tag, value in (("sanselv", 0), ("sansehuang", 1), ("sansehong", 1)):
            self.connector.sendGatewayControl(
                tag, None, value, self.on_control, 3.0
            )

    def on_control(self, data, status):
        print("控制响应", status, data)


if __name__ == "__main__":
    app = QApplication(sys.argv)
    window = GatewayWindow()
    window.show()
    sys.exit(app.exec_())
```

这里保留了原例中 `sendGatewayControl(tag, None, value, callback, 3.0)` 的五个实参。第三项为控制值，第四项接收响应，最后一项是超时设置。开关量的有效电平要以实际设备为准。

## RFID 读卡简例

把下面的代码保存为 `rfid_once.py`。直接运行时读一次超高频标签，后面的窗口还会复用 `decode_epc`。如果出现“软件中止连接”，先检查 IP、端口以及网关的 RFID 连接器是否占用了读卡器。需要直连时，确认无人使用后再停用对应连接器。

回调中的第二个参数在这个读卡例子里表示是否超时。先检查超时、帧类型和解码结果，再取第一个元素作为 EPC 卡号。超时、无卡或解码失败时返回 `None`。

```python
from threading import Event

from nle_library.databus.DataBusFactory import DataBusFactory
from nle_library.device.GenericConnector import GenericConnector
from nle_library.device.RFID import RFID


def decode_epc(rfid, data, is_timeout):
    if is_timeout or not data:
        return None
    try:
        if not rfid.isReadSingleEpcFrame(data):
            return None
        decoded = rfid.decodeReadSingleEpcFrame(data)
        if not isinstance(decoded, (tuple, list)) or not decoded:
            return None
        epc = decoded[0]
        if not isinstance(epc, str):
            return None
        return epc.strip().lower() or None
    except (TypeError, ValueError, IndexError):
        return None


def read_once():
    done = Event()
    rfid = RFID()

    def on_card(data, is_timeout):
        print(decode_epc(rfid, data, is_timeout) or "未读到有效卡号")
        done.set()

    bus = DataBusFactory.newSocketDataBus("172.20.5.15", 6001)
    reader = GenericConnector(bus)
    reader.readSingleEpc(on_card, timeout=2)
    if not done.wait(3):
        print("未收到读卡回调")


if __name__ == "__main__":
    read_once()
```

## 用 PyQt5 定时读卡

把这一段保存为 `rfid_qt.py`，与 `rfid_once.py` 放在同一目录。运行后每 500 毫秒尝试读卡。上一条请求还没有返回时跳过本次轮询，超时后允许重试。回调通过 Qt 信号把结果交给界面线程，避免在窗口里用 `time.sleep()` 等待。

```python
import sys

from PyQt5.QtCore import QObject, Qt, QTimer, pyqtSignal
from PyQt5.QtWidgets import QApplication, QMainWindow
from nle_library.databus.DataBusFactory import DataBusFactory
from nle_library.device.GenericConnector import GenericConnector
from nle_library.device.RFID import RFID
from rfid_once import decode_epc


class CardReader(QObject):
    result = pyqtSignal(int, object)
    card = pyqtSignal(object)

    def __init__(self, host, port, interval, parent):
        super().__init__(parent)
        self.bus = DataBusFactory.newSocketDataBus(host, port)
        self.reader = GenericConnector(self.bus)
        self.rfid = RFID()
        self.request = 0
        self.result.connect(self.finish, Qt.QueuedConnection)
        self.deadline = QTimer(self)
        self.deadline.setSingleShot(True)
        self.deadline.timeout.connect(self.expire)
        self.timer = QTimer(self)
        self.timer.timeout.connect(self.poll)
        self.timer.start(interval)

    def poll(self):
        if self.deadline.isActive():
            return
        self.request += 1
        number = self.request
        self.deadline.start(3000)

        def on_card(data, is_timeout):
            self.result.emit(number, decode_epc(self.rfid, data, is_timeout))

        self.reader.readSingleEpc(on_card, timeout=2)

    def finish(self, number, epc):
        if number == self.request and self.deadline.isActive():
            self.deadline.stop()
            self.card.emit(epc)

    def expire(self):
        self.card.emit(None)


if __name__ == "__main__":
    from gateui import Ui_MainWindow

    class ReaderWindow(QMainWindow, Ui_MainWindow):
        def __init__(self):
            super().__init__()
            self.setupUi(self)
            self.reader = CardReader("172.20.6.15", 6001, 500, self)
            self.reader.card.connect(self.show_card)

        def show_card(self, epc):
            self.statusBar().showMessage(epc or "请刷卡")

    app = QApplication(sys.argv)
    window = ReaderWindow()
    window.show()
    sys.exit(app.exec_())
```

## 刷卡联动推杆和指示灯

本例复用 `rfid_qt.py`。`ui.py` 的 `Ui_MainWindow` 中需要一个名为 `label` 的提示标签。原例在两个推杆输出之间留 500 毫秒间隔，保持 12 秒后切回初始方向。下面用定时器分步执行，避免连续刷到同一张卡时反复启动。

两路输出按原例保留 `tuigan1`、`tuigan2` 的写入顺序，不凭变量名推断实际运动方向。这里演示的是发指令的顺序，回调打印的是网关响应。定时等待无法确认推杆是否到位，接实物前需按设备要求核对互锁和限位。

```python
import sys

from PyQt5.QtCore import QTimer
from PyQt5.QtWidgets import QApplication, QMainWindow
from nle_library.databus.DataBusFactory import DataBusFactory
from nle_library.device.GenericConnector import GenericConnector
from rfid_qt import CardReader
from ui import Ui_MainWindow


class GateWindow(QMainWindow, Ui_MainWindow):
    allowed = "e28068940000402244b36c8b"

    def __init__(self):
        super().__init__()
        self.setupUi(self)
        self.bus = DataBusFactory.newSocketDataBus("172.20.4.16", 57500)
        self.gateway = GenericConnector(self.bus)
        self.reader = CardReader("172.20.4.15", 6001, 500, self)
        self.reader.card.connect(self.check_card)
        self.last_epc = None
        self.busy = False
        self.label.setText("请刷卡验证身份")

    def write(self, tag, value):
        self.gateway.sendGatewayControl(tag, None, value, self.on_control, 3.0)

    def on_control(self, data, status):
        print("控制响应", status, data)

    def check_card(self, epc):
        if self.busy or epc == self.last_epc:
            return
        self.last_epc = epc
        if not epc:
            self.label.setText("请刷卡验证身份")
            self.write("pinshanhong", 0)
        elif epc != self.allowed:
            self.label.setText("非本小区用户")
            self.write("pinshanhong", 1)
        else:
            self.busy = True
            self.label.setText("欢迎您进入小区")
            self.write("pinshanhong", 0)
            self.write("tuigan1", 0)
            QTimer.singleShot(500, self.activate_gate)

    def activate_gate(self):
        self.write("tuigan2", 1)
        QTimer.singleShot(12000, self.reverse)

    def reverse(self):
        self.write("tuigan2", 0)
        QTimer.singleShot(500, self.reset_gate)

    def reset_gate(self):
        self.write("tuigan1", 1)
        self.label.setText("请刷卡验证身份")
        self.busy = False


if __name__ == "__main__":
    app = QApplication(sys.argv)
    window = GateWindow()
    window.show()
    sys.exit(app.exec_())
```

## Modbus TCP 数字量输入和输出

原例使用两台模块，地址末位分别为 21 和 22。模块 22 读取行程和限位输入，模块 21 的 DO6 参与运输控制。下例保留原例的数组下标 1、2，接线前核对 SDK 返回的下标与端子编号。先判断限位，再判断行程，避免限位单独触发时被忽略。

`sendTCPSetDoVlue` 的拼写沿用原例，依次传入从机地址、DO 编号、输出状态、回调和超时。请按手头 `GenericConnector` 的实际方法名核对。这里用 `None` 省略写响应处理，因此只能看到程序发出的命令，无法确认继电器是否实际动作。

```python
import sys

from PyQt5.QtCore import Qt, QTimer, pyqtSignal
from PyQt5.QtWidgets import QApplication, QMainWindow
from nle_library.databus.DataBusFactory import DataBusFactory
from nle_library.device.GenericConnector import GenericConnector
from nle_library.device.ModbusTcpDev import ModbusTcpDev
from ui import Ui_mainWindow


class DigitalWindow(QMainWindow, Ui_mainWindow):
    inputs = pyqtSignal(bool, bool)

    def __init__(self):
        super().__init__()
        self.setupUi(self)
        self.bus1 = DataBusFactory.newSocketDataBus("172.20.4.21", 502)
        self.bus2 = DataBusFactory.newSocketDataBus("172.20.4.22", 502)
        self.io1 = GenericConnector(self.bus1)
        self.io2 = GenericConnector(self.bus2)
        self.modbus = ModbusTcpDev()
        self.inputs.connect(self.apply_inputs, Qt.QueuedConnection)
        self.write(self.io1, 6, False)
        self.write(self.io2, 2, False)
        self.write(self.io2, 1, True)
        self.write(self.io2, 6, False)
        self.timer = QTimer(self)
        self.timer.timeout.connect(self.read_inputs)
        self.timer.start(1000)

    def write(self, device, channel, value):
        device.sendTCPSetDoVlue(1, channel, value, None, 0.5)

    def read_inputs(self):
        self.io2.sendTCPReadDI(1, self.on_inputs)

    def on_inputs(self, data, status):
        if not data:
            print("未收到输入帧", status)
            return
        frame = self.modbus.getTCPIOTDigitalInput(data)
        if not frame or len(frame) < 3:
            print("输入帧不完整", status, frame)
            return
        self.inputs.emit(bool(frame[1]), bool(frame[2]))

    def apply_inputs(self, travel, limit):
        if limit:
            self.write(self.io1, 6, False)
            self.write(self.io1, 2, True)
            self.label.setText("限位开关被触发")
        elif travel:
            self.write(self.io2, 1, False)
            self.write(self.io2, 2, True)
            self.write(self.io1, 2, False)
            self.write(self.io1, 6, True)
            self.label.setText("垃圾运输中，请注意安全")


if __name__ == "__main__":
    app = QApplication(sys.argv)
    window = DigitalWindow()
    window.show()
    sys.exit(app.exec_())
```

## Modbus TCP 模拟量采集

示例按原接线读取模块 21 的通道 0 和 4，分别换算温度和湿度。每次定时触发时轮换一个通道，用 `partial` 把本次请求的通道号传给回调。这样即使响应顺序发生变化，温度和湿度也不会串位。

这里按原笔记的公式表进行换算。湿度公式假定原始值 4000 对应 0%，20000 对应 100%，所以偏移量为 −25。原例另列出了光照公式 `1.25 * raw - 5000`。使用其他模块时要先核对原始值单位、量程和通道映射。

```python
import sys
from functools import partial
from itertools import cycle
from math import isfinite

from PyQt5.QtCore import QTimer
from PyQt5.QtWidgets import QApplication, QMainWindow
from nle_library.databus.DataBusFactory import DataBusFactory
from nle_library.device.GenericConnector import GenericConnector
from nle_library.device.ModbusTcpDev import ModbusTcpDev
from ui import Ui_mainWindow


class AnalogWindow(QMainWindow, Ui_mainWindow):
    def __init__(self):
        super().__init__()
        self.setupUi(self)
        self.bus = DataBusFactory.newSocketDataBus("172.20.4.21", 502)
        self.io = GenericConnector(self.bus)
        self.modbus = ModbusTcpDev()
        self.channels = cycle((0, 4))
        self.timer = QTimer(self)
        self.timer.timeout.connect(self.read)
        self.timer.start(1000)

    def read(self):
        channel = next(self.channels)
        callback = partial(self.on_value, channel)
        self.io.sendTCPgetIOTVirtData(1, channel, callback)

    def on_value(self, channel, data, status):
        if not data:
            print("未收到模拟量响应", channel, status)
            return
        try:
            raw = float(self.modbus.getTCPIOTAnalogInput(data))
        except (TypeError, ValueError, IndexError) as error:
            print("无法解析模拟量", channel, error)
            return
        if not isfinite(raw):
            print("无效采样值", channel, raw)
            return
        if channel == 0:
            print(f"温度 {4.375 * raw / 1000 - 27.5:.2f} ℃")
        elif channel == 4:
            print(f"湿度 {6.25 * raw / 1000 - 25:.2f} %RH")


if __name__ == "__main__":
    app = QApplication(sys.argv)
    window = AnalogWindow()
    window.show()
    sys.exit(app.exec_())
```

两个 Modbus 示例沿用原界面类名 `Ui_mainWindow`。如果生成的 `ui.py` 中类名为 `Ui_MainWindow`，同步修改导入和继承处的大小写。

## 登录窗口与电机调速

按原例，在网关中配置 GatewayServer 的被动请求模式，并让程序端口与网关一致。`loginui.py` 提供登录表单，`eleui.py` 提供主窗口。用户名和密码都输入 `1` 只用于练习窗口切换，不能作为实际身份认证。

主窗口里，文本框的命令发往 `dianji1`，滑块速度发往 `dianji2`。速度范围 0～100 沿用本例。`sliderPressed` 是按下时触发，`sliderReleased` 是松开时触发。这里关闭滑块跟踪，拖动时等松开再通过 `valueChanged` 发送变化后的值。

```python
import sys

from PyQt5.QtWidgets import QApplication, QMainWindow, QMessageBox, QWidget
from nle_library.databus.DataBusFactory import DataBusFactory
from nle_library.device.GenericConnector import GenericConnector
from eleui import Ui_MainWindow
from loginui import Ui_Form


class LoginWindow(QWidget, Ui_Form):
    def __init__(self):
        super().__init__()
        self.setupUi(self)
        self.pushButton.clicked.connect(self.login)

    def login(self):
        if self.lineEdit.text() != "1" or self.lineEdit_2.text() != "1":
            QMessageBox.warning(self, "错误", "请检查账户密码后重试")
            return
        self.main_window = MotorWindow()
        self.main_window.show()
        self.close()


class MotorWindow(QMainWindow, Ui_MainWindow):
    def __init__(self):
        super().__init__()
        self.setupUi(self)
        self.bus = DataBusFactory.newSocketDataBus("172.20.8.16", 5020)
        self.gateway = GenericConnector(self.bus)
        self.horizontalSlider.setRange(0, 100)
        self.horizontalSlider.setSingleStep(1)
        self.horizontalSlider.setPageStep(1)
        self.horizontalSlider.setTracking(False)
        self.horizontalSlider.setValue(0)
        self.horizontalSlider.valueChanged.connect(self.set_speed)
        self.pushButton.clicked.connect(self.send_command)
        self.set_speed(0)

    def send_command(self):
        command = self.textEdit.toPlainText().strip()
        if not command:
            QMessageBox.warning(self, "提示", "请输入控制命令")
            return
        self.gateway.sendGatewayControl("dianji1", None, command, self.on_result, 3.0)

    def set_speed(self, speed):
        self.label_5.setText(str(speed))
        self.gateway.sendGatewayControl("dianji2", None, str(speed), self.on_result, 3.0)

    def on_result(self, data, status):
        print("电机控制响应", status, data)


if __name__ == "__main__":
    app = QApplication(sys.argv)
    window = LoginWindow()
    window.show()
    sys.exit(app.exec_())
```

## 临沂市赛会员消费案例

每位会员的初始余额为 997，支持三种会员等级、充值、消费和余额不足提醒。这里沿用整数金额。余额以卡号为键保存在内存里，反复刷卡会显示当前余额，关闭程序后余额重置。

把 `rfid_once.py` 和 `rfid_qt.py` 放在示例旁边。`ui.py` 中，`label_4`、`label_2` 和 `label_6` 分别用于姓名、等级和余额，`textEdit` 输入金额，两个按钮依次为充值和消费。先把示例 EPC 换成自己的三张练习卡号。

```python
import sys

from PyQt5.QtWidgets import QApplication, QMainWindow, QMessageBox
from rfid_qt import CardReader
from ui import Ui_MainWindow


MEMBERS = {
    "e28069950000501264973aa0": ("刘彻", "永久会员"),
    "e28068940000402244b3748b": ("田牛", "黑金会员"),
    "e28068940000402244b3508b": ("明杰", "白金会员"),
}


class MemberWindow(QMainWindow, Ui_MainWindow):
    def __init__(self):
        super().__init__()
        self.setupUi(self)
        self.balances = {epc: 997 for epc in MEMBERS}
        self.current = None
        self.getrfid(None)
        self.pushButton.clicked.connect(self.chongzhi)
        self.pushButton_2.clicked.connect(self.xiaofei)
        self.reader = CardReader("172.20.4.15", 6001, 1000, self)
        self.reader.card.connect(self.getrfid)

    def getrfid(self, epc):
        # 超时、无卡或陌生卡时清空上一次选择，避免误扣款。
        current = epc if epc in MEMBERS else None
        if current != self.current:
            self.textEdit.clear()
        self.current = current
        self.pushButton.setEnabled(current is not None)
        self.pushButton_2.setEnabled(current is not None)
        if current is None:
            self.label_4.setText("未登记的卡" if epc else "请刷卡")
            self.label_2.clear()
            self.label_6.clear()
            return
        name, level = MEMBERS[current]
        self.label_4.setText(name)
        self.label_2.setText(level)
        self.label_6.setText(str(self.balances[current]))

    def xiaofei(self):
        self.update_balance(-1)

    def chongzhi(self):
        self.update_balance(1)

    def update_balance(self, direction):
        epc = self.current
        if epc is None:
            QMessageBox.warning(self, "提示", "请先刷会员卡")
            return
        try:
            amount = int(self.textEdit.toPlainText().strip())
            if amount <= 0:
                raise ValueError
        except ValueError:
            QMessageBox.warning(self, "提示", "请输入正整数金额")
            return
        balance = self.balances[epc] + direction * amount
        if balance < 0:
            QMessageBox.warning(self, "提示", "余额不足，请充值！")
            return
        self.balances[epc] = balance
        self.label_6.setText(str(balance))
        self.textEdit.clear()


if __name__ == "__main__":
    app = QApplication(sys.argv)
    window = MemberWindow()
    window.show()
    sys.exit(app.exec_())
```

## 竞赛环境配置

本节对应笔记中的 PyCharm 2022.1 和 Python 3.6.8。请先核对赛事提供的解释器、离线依赖和插件版本。

1. 解压赛事资料，运行安装程序。安装 Python 时可以勾选将解释器加入 PATH。
2. 在 PyCharm 中新建项目，创建虚拟环境时选择刚安装的 Python 作为基础解释器。
3. 如果配发了 IDE 插件，在设置中的 Plugins 页面打开齿轮菜单，选择 **Install Plugin from Disk**，选择对应的插件包，按提示重启。
4. 在项目终端确认解释器，进入离线依赖目录。将下面的 `requirements.txt` 替换为实际依赖清单文件名。

```powershell
python -c "import sys; print(sys.executable, sys.version)"
python -m pip install --no-index --find-links=. -r requirements.txt
```

5. 如果找不到 `python`，检查虚拟环境是否已激活，或使用该环境中 `python.exe` 的完整路径。`--find-links=.` 表示在当前目录查找安装包。
6. 按赛事工具包的实际路径找到 Qt Designer（`designer.exe`），将设计好的界面转换为对应的 Python 模块。运行前确认模块名、类名和控件名与所选示例一致。

### 打包窗口程序

先运行脚本验证读卡和网关回调。如果打包后找不到 `serial`，检查当前解释器中是否安装了示例所需的 `pyserial`。以下命令假设入口为 `main.py`，`-D` 输出一个目录，`-w` 隐藏控制台。排查错误时先去掉 `-w`，保留日志输出。

```powershell
python -m PyInstaller -D -w main.py
```

![Windows 任务管理器中的 main.exe 进程](images/image.png)

另见 [TP-Link 摄像头开发笔记](02-TPLINK摄像头.md)。
