---
title: nle_library模块开发笔记
date: 2025-06-01
tags: [Python, PyQt5, 物联网, 网关, RFID, ModbusTCP, 电机]
category: Python-nle
---

这些例子使用竞赛资料中的 `nle_library` 和 PyQt5。第一次搭环境可以先看[竞赛环境配置](#竞赛环境配置)。各节的设备地址来自不同实训环境，运行前请替换成自己工位的地址、端口和标识符，并核对 Qt Designer 生成的界面类名和控件名。

做刷卡联动或会员系统时，先在终端读出卡号，再接入窗口。下面的文件可以分三步准备。

| 要运行的练习 | 同一目录中需要的文件 | 先观察什么 |
| --- | --- | --- |
| 读一次卡 | `rfid_once.py` | 终端能否打印卡号 |
| 定时读卡窗口 | `rfid_qt.py`、`rfid_once.py`、`gateui.py` | 窗口状态栏能否随刷卡更新 |
| 推杆联动或会员消费 | 对应的窗口脚本、`rfid_qt.py`、`rfid_once.py` 和该窗口的 `ui.py` | 提示文字或会员信息是否与卡号相符 |

各窗口示例分别保存、分别运行。多个练习都写了 `from ui import ...`，但用到的控件不同，建议分目录放置。网关、推杆、数字量输出和电机示例会向设备写入数据，部分写入在窗口初始化时就会发生。接入执行器前先核对接线、输出含义和设备限位。

## 查询网关数据和控制三色灯

先在网关的连接设置里启动与程序匹配的服务。`newSocketDataBus` 需要网关的 IP 和监听端口，`GenericConnector` 用这条连接发查询或控制请求。例子里的 `m_temp` 是网关配置中的测点标识符，和界面上显示的中文名称可能不同。

**连接成功后查温度，点击按钮才控灯。** 程序把连接结果通过 `connected` 信号交给 `on_connect`。连接成功时，程序启用“设置三色灯”按钮，并向网关查询一次温度。`sendGatewaySearch(self.tag, self.on_temperature)` 把函数交给连接器，等收到响应时再调用，所以这里的 `self.on_temperature` 后面不加括号。点击按钮才会执行 `set_lamps`，依次发出三条控制请求。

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

运行后先看终端。`on_temperature` 用 `json.loads` 解析响应，再到 `datas` 字典里查 `m_temp`。如果读数是 0，程序也会打印它。若出现“请核对响应结构和标识符”，说明这段代码没有找到预期字段，可以对照打印出的响应检查 `datas` 是字典还是列表、键名是否和测点标识符一致。

再看 `sendGatewayControl(tag, None, value, callback, 3.0)`。第一项指定控制哪个点，第二项保留示例中的 `None`，第三项是要写入的值，第四项处理响应，最后一项设置超时。三条请求共用 `on_control`，不能仅凭打印顺序判断是哪一路灯。要确认亮灭，请对照实际输出配置和灯的状态。

## RFID 读卡简例

把下面的代码保存为 `rfid_once.py`。直接运行时，`read_once()` 请求读取一次超高频标签。其他脚本用 `from rfid_once import decode_epc` 导入解码函数时，文件末尾的 `if __name__ == "__main__"` 条件不成立，因此不会额外发起一次读卡。

读卡回调 `on_card(data, is_timeout)` 的第一个参数是返回的数据帧，第二个参数表示是否超时。`decode_epc` 先检查有无超时、数据是否为空，再用 `isReadSingleEpcFrame` 判断帧类型。解码结果符合本例约定时，才取第一个元素作为 EPC 卡号，去掉首尾空白并转成小写。后面做卡号比对时，登记的卡号也要使用同样的格式。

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

`readSingleEpc` 里的 `timeout=2` 传给读卡接口。`done.wait(3)` 则在这次调用返回后，让命令行程序最多再等 3 秒。回调打印结果后执行 `done.set()`，主程序就能结束等待。两条提示有不同含义。

- **未读到有效卡号**表示回调已经执行，但超时、帧类型不符或解码结果为空等情况使 `decode_epc` 返回了 `None`。先确认标签在读卡范围内，再检查回调参数和解码结果。
- **未收到读卡回调**表示等待结束时还没有收到完成通知。先核对设备 IP、端口和连接状态。如果提示“软件中止连接”，再检查网关的 RFID 连接器是否占用了读卡器。需要直连时，确认无人使用后再停用对应连接器。

## 用 PyQt5 定时读卡

把下面的代码保存为 `rfid_qt.py`。直接运行会加载 `gateui.py` 并创建 `ReaderWindow`。推杆和会员示例只导入 `CardReader`，各自创建窗口，因此它们无需加载读卡演示窗口。

窗口要随时响应点击，不能像命令行那样停下来等结果。这里用了两个定时器。独立运行读卡窗口时，`timer` 每隔 500 毫秒调用一次 `poll`，`deadline` 则为本次请求计时 3 秒。只要后者还在计时，`poll` 就跳过这一轮。即使读卡慢，也不会每隔半秒再叠加一条请求。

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

可以沿着一次刷卡看信号怎么传递。`on_card` 解码后发出 `result`，带上请求编号和卡号。`Qt.QueuedConnection` 让 `finish` 在对象所属的界面线程中处理结果。确认编号相同且尚未超时后，`finish` 停止计时，发出 `card` 信号，`show_card` 再把卡号写到状态栏。

如果第 1 次请求一直没有回调，3 秒后 `deadline` 触发 `expire`，发出 `None`，状态栏显示“请刷卡”。即使第 2 次请求发出后才收到第 1 次的响应，`finish` 也会因为编号不同而忽略它。这样旧卡号就不会覆盖新结果。

## 刷卡联动推杆和指示灯

这个窗口同时连接读卡器和网关。`CardReader` 从读卡器取得 EPC，`check_card` 负责判断，`write` 再通过网关控制输出。先将 `allowed` 换成刚才在终端读到的小写卡号，并在 `ui.py` 的 `Ui_MainWindow` 中准备提示标签 `label`。

刷到陌生卡时，界面提示“非本小区用户”，程序向 `pinshanhong` 写入 1。刷到登记卡时，界面显示欢迎语，程序向该点写入 0，再分步控制推杆。每一步都用 `QTimer.singleShot` 安排下一次调用，等待期间窗口仍能处理其他事件。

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

**顺着定时器核对指令顺序。** 登记卡触发后先向 `tuigan1` 写 0，约 500 毫秒后向 `tuigan2` 写 1。再过 12 秒，`reverse` 向 `tuigan2` 写 0，约 500 毫秒后 `reset_gate` 向 `tuigan1` 写 1，并恢复“请刷卡验证身份”的提示。

操作期间 `busy` 会让程序忽略新的读卡结果。操作结束后，`last_epc` 仍记着上一次卡号，连续收到相同的 EPC 就不会再次触发。移开卡并等程序处理一次无卡结果后，可以重新刷卡。注意，超时也可能返回 `None`，程序无法据此区分卡已移开还是暂时没读到。

这里是按时间发指令，`on_control` 仅打印网关响应。定时器不会等待上一条指令成功，也无法判断推杆是否到位。实际运动方向、互锁和限位要按设备要求核对。

## Modbus TCP 数字量输入和输出

数字量输入（DI）用来读开关状态，数字量输出（DO）用来控制相应输出点。`io1` 连接地址末位为 21 的模块，`io2` 连接末位为 22 的模块。两台设备上都可能有 DO2，所以看 `write(self.io1, 2, True)` 时要把设备和通道一起看。

**窗口初始化就会写输出。** 模块 21 的 DO6 先写入 `False`，模块 22 的 DO2、DO1、DO6 依次写入 `False`、`True`、`False`。此后定时器每秒向模块 22 发一次读输入请求。`on_inputs` 解码后把 `frame[1]` 和 `frame[2]` 作为行程、限位状态发给 `apply_inputs`。这里的 1 和 2 是解码结果的数组下标，接线前要核对它们与实际端子的对应关系。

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

调试时可以对照下面三种情况看 `label`。`if limit` 写在 `elif travel` 前面，因此两个输入同时有效时也只执行限位分支。

| 行程输入 | 限位输入 | 程序的处理 |
| --- | --- | --- |
| 任意 | 有效 | 模块 21 的 DO6 写 `False`、DO2 写 `True`，提示限位开关被触发 |
| 有效 | 无效 | 模块 22 的 DO1、DO2 依次写 `False`、`True`，模块 21 的 DO2、DO6 也依次写 `False`、`True`，提示正在运输 |
| 无效 | 无效 | 本轮不写输出，保留上一条提示 |

开关持续有效时，每次读到相同状态都会再次写入。两个输入都恢复无效后，代码没有自动复位分支。看到上一条提示时，先查看当前输入帧再判断开关状态。

`sendTCPSetDoVlue` 沿用原例拼写，依次传入从机地址、DO 编号、输出状态、回调和超时。若报找不到方法，请核对手头 `GenericConnector` 的实际定义。这里把写入操作的回调设为 `None`，界面文字只能说明程序进入了哪个分支，无法确认继电器是否动作。

## Modbus TCP 模拟量采集

这个例子每秒触发一次 `read`。`cycle((0, 4))` 轮流取出模块 21 的通道 0 和 4，分别用于温度和湿度。由于每次只请求一个通道，程序约每两秒才向同一通道发一次采集请求。

怎样避免把温度和湿度弄反？发出通道 0 的请求时，`partial(self.on_value, channel)` 先把 0 绑定给回调。即使随后已经请求了通道 4，前一次响应到达时仍会调用 `on_value(0, data, status)`，不会误用湿度公式。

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

结果打印在终端。`getTCPIOTAnalogInput` 先解析数据，`float` 把读数转成数值，`isfinite` 再排除无穷大和非数值 `NaN`。如果看到“无法解析模拟量”，先看该通道的原始响应和解析函数返回的类型。

可以代入一个原始值检查换算。假设 `raw` 为 12000，按代码计算，通道 0 应显示 25.00 ℃，通道 4 应显示 50.00 %RH。湿度公式假定 4000 对应 0%、20000 对应 100%，所以偏移量为 −25。原笔记还列出了光照公式 `1.25 * raw - 5000`，这段程序没有读取光照通道。换用其他模块时，要重新核对原始值单位、量程和通道映射。

两个 Modbus 示例沿用原界面类名 `Ui_mainWindow`。如果生成的 `ui.py` 中类名为 `Ui_MainWindow`，同步修改导入和继承处的大小写。

## 登录窗口与电机调速

先在网关中配置 GatewayServer 的被动请求模式，让程序端口与网关一致。`loginui.py` 提供登录表单，`eleui.py` 提供主窗口。两个窗口都用了 `pushButton` 这个控件名，但登录窗口绑定 `login`，电机窗口绑定 `send_command`。

用户名和密码都输入 `1` 时，`login` 才创建主窗口。`self.main_window` 保存窗口对象，显示主窗口后再关闭登录窗口。这一步只在本地比较两段文字，用来练习窗口切换，无法验证网关是否在线。**主窗口一创建就会调用 `set_speed(0)`，向 `dianji2` 发送初始速度。**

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

主窗口有两种操作方式。

- 在 `textEdit` 输入命令再点击按钮，`send_command` 会去掉首尾空白，空命令会弹出提示，其他内容按字符串发给 `dianji1`。命令格式由设备决定。
- 拖动滑块改变速度。`sliderPressed` 表示按下，`sliderReleased` 表示松开。本例将 `valueChanged` 连接到 `set_speed`，并用 `setTracking(False)` 关闭拖动跟踪。拖动滑块时要等到松手，且数值确实发生变化，才会发出新的速度指令。示例把 0～100 之间的值转为字符串发给 `dianji2`。

`label_5` 在发送前就更新了，所以它显示的是设定值。若标签变了但设备没有响应，先看终端里 `on_result` 打印的状态和数据，再核对两路标识符及控制值格式。实际转速需要设备反馈才能确认。

## 临沂市赛会员消费案例

每位会员初始余额为 997，支持三种会员等级、充值、消费和余额不足提醒。把 `rfid_once.py` 和 `rfid_qt.py` 放在示例旁边，将 `MEMBERS` 中的卡号换成三张练习卡的 EPC。这里每 1000 毫秒尝试读卡一次，和读卡演示窗口的 500 毫秒不同。

`MEMBERS` 根据卡号查姓名和等级，`balances` 根据同一个卡号查余额。初始余额只在创建窗口时设置一次。`getrfid` 接到卡号后，从字典取出当前余额显示到 `label_6`，重复刷同一张卡不会重新发放 997。`label_4` 和 `label_2` 分别显示姓名与等级，`textEdit` 用来输入金额。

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

**用两张卡检查余额是否分开。** 刷第一张卡，输入 100，点击充值按钮 `pushButton`，余额应从 997 变为 1097。再输入 200，点击消费按钮 `pushButton_2`，余额应变为 897。换第二张卡应看到 997，再刷第一张仍应看到 897。余额保存在程序内存里，重启后会重新初始化。

充值和消费共用 `update_balance`。`chongzhi` 传入 1 表示加款，`xiaofei` 传入 −1 表示扣款。程序先验证金额为正整数，再算新余额。可以在余额为 897 时尝试消费 898，应看到“余额不足，请充值！”且余额不变。

读到陌生卡、无卡或超时时，`getrfid` 清空当前会员并禁用两个按钮。若输入金额时文字突然消失，留意卡是否已移开或读卡是否超时。当前会员发生变化时，程序会清空金额，防止把上一位的输入用到下一位身上。

## 竞赛环境配置

本节对应笔记中的 PyCharm 2022.1 和 Python 3.6.8。请先核对赛事提供的解释器、离线依赖和插件版本。

1. 解压赛事资料，运行安装程序。安装 Python 时可以勾选将解释器加入 PATH。
2. 在 PyCharm 中新建项目，创建虚拟环境时选择刚安装的 Python 作为基础解释器。
3. 如果配发了 IDE 插件，在设置中的 Plugins 页面打开齿轮菜单，选择 **Install Plugin from Disk**，选择对应的插件包，按提示重启。
4. 打开项目终端，进入离线依赖目录。先执行第一行，对照输出的解释器路径和版本，确认它们与 PyCharm 中的项目解释器一致，再执行第二行。将 `requirements.txt` 替换为实际依赖清单文件名。

```powershell
python -c "import sys; print(sys.executable, sys.version)"
python -m pip install --no-index --find-links=. -r requirements.txt
```

第一行的 `-c` 让 Python 直接执行引号里的短程序。若找不到 `python`，检查虚拟环境是否已激活。若路径指向另一套 Python，先切换解释器，否则可能出现终端里已安装、项目里却无法导入的情况。

第二行用 `python -m pip` 调用这套解释器的包管理器。`--no-index` 不查询软件包索引，`--find-links=.` 在当前目录查找安装包，`-r` 指定依赖清单。若提示找不到匹配版本，先检查当前目录和清单文件，再核对离线包适用的 Python 版本及系统架构。

依赖装好后，在赛事工具包中找到 Qt Designer（`designer.exe`），将设计好的界面转换为相应的 Python 模块。若提示缺少 `gateui` 或 `ui`，先找项目中的 `gateui.py` 或 `ui.py`。这些文件由自己的界面生成，安装 PyQt5 不会自动创建它们。

### 打包窗口程序

先用当前解释器直接运行入口脚本，确认窗口能打开，所选示例的读卡或网关回调能按预期工作。下面假设入口叫 `main.py`，并且当前环境中已经安装了 PyInstaller。请在入口脚本所在的目录执行，文件名不同就替换最后一项。

```powershell
python -m PyInstaller -D -w main.py
```

`-D` 生成包含可执行文件和依赖的目录，按这里的入口名，通常可以在 `dist\main` 中找到 `main.exe`。复制到另一台电脑时要保留整个输出目录。`-w` 隐藏控制台，如果双击后窗口一闪就消失，可以先去掉 `-w` 重新打包，在终端运行生成的程序查看报错。若报缺少 `serial`，检查打包所用解释器中是否安装了对应的 `pyserial`。

下图在任务管理器中圈出了 `main.exe`，只能说明该进程存在。验证打包结果时，还要实际打开窗口，观察刷卡后是否显示卡号、网关查询是否返回预期数据。

![Windows 任务管理器中的 main.exe 进程](images/image.png)

另见 [TP-Link 摄像头开发笔记](02-TPLINK摄像头.md)。
