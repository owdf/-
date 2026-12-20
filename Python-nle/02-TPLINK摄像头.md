---
title: TPLINK摄像头SDK开发
date: 2025-06-01
tags: [Python, TPLINK, 摄像头, SDK, IPC, 云台]
category: Python-nle
---

这段程序把摄像头的预览画面放进 PyQt5 窗口。第一次读代码，建议先跟着[登录和预览的顺序](#登录预览和云台控制)找出画面怎样出现在 `label` 里，再看[云台、截图和录像](#云台截图和录像)。文末按[窗口现象](#调试时看哪里)列出了排查入口。

## 先分清设备、播放器和显示窗口

点“向上”和点“截图”时，程序操作的对象不同。前者让摄像头改变朝向，后者让播放器把画面保存为文件。读 SDK 调用时，先看传入的是哪个对象。

| 代码里的对象 | 从哪里来 | 在本例中负责什么 |
| --- | --- | --- |
| `self.device` | `SDKCreateDevice()` | 标识要操作的摄像头，登录、连接、获取视频端口和控制云台都使用它 |
| `self.player` | `SDKCreatePlayer(self.player_context)` | 管理一次预览，截图和录像都复用这个播放器 |
| `window_id` | `int(self.ui.label.winId())` | 告诉播放器把视频画到哪个 Qt 控件上 |

`self.player_context` 保存播放器回调上下文。关闭预览会释放本次创建的播放器并把 `self.player` 设回 `None`。再次打开预览时，程序会重新创建播放器，仍使用原来的设备句柄。

## 准备界面和连接信息

准备与摄像头和 Python 环境匹配的 TP-Link SDK、PyQt5，以及由 Qt Designer 界面生成的 `ui.py`。代码从中导入 `Ui_MainWindow`。先对照生成文件里的控件名，尤其留意大小写和下划线。

| 控件名 | 按钮或显示区域 | 需要留意的地方 |
| --- | --- | --- |
| `label` | 预览画面 | 代码用它的窗口句柄，不靠 `setText()` 刷新视频 |
| `openvideo`、`closevideo`、`openvideo_2` | 开始预览、停止预览、截图 | 三个按钮均直接绑定，名称必须对应 |
| `hight`、`down`、`left`、`right`、`Reset` | 上、下、左、右、回正 | 名称沿用示例，程序逐个检查控件是否存在。固定镜头机型可以省略这一组 |
| `startmake`、`remove` | 开始、停止录像 | 两个控件同时存在时才会绑定录像操作 |

在运行配置的环境变量里填写 `IPC_HOST`、`IPC_USER` 和 `IPC_PASSWORD`。`IPC_PORT` 是初始化设备时传入的端口，省略时使用 80，填写时要能转为整数。程序稍后还会向设备请求视频端口，这两步在代码里分开处理。

示例没有自动查询机型支持的全部功能。使用前核对设备是否支持云台、录像等操作，并以配套 SDK 的方法名、参数和回调约定为准。

## 登录、预览和云台控制

### 从登录到打开预览

启动后先看状态栏。只有程序收到视频端口回调且状态通过检查，才会显示“摄像头已连接，可以打开预览”。这时还要点一次开始预览。

1. `__init__` 先绑定按钮，再启动 SDK、创建设备、设置地址并请求登录。起初 `ready` 为假，预览按钮处于禁用状态。
2. 登录、连接和视频端口三个回调分别把阶段名与 `status.mError` 交给 `stage` 信号。`next_stage()` 依次请求连接设备、获取视频端口，最后把 `ready` 设为真。按这份示例的约定，错误码小于零时会显示失败阶段，停止向下执行。
3. 点开始预览时，`start_preview()` 创建播放器，取得 `label` 的窗口句柄，再将播放器、设备和窗口句柄一起传给 `SDKPlayerStartPreview`。如果预览请求立即报错，会删除刚创建的播放器，下一次点击可以重试。

这里有两个容易混淆的判断。`failed()` 检查函数调用当下的返回值，若返回 `None`，它不会判为失败。登录等步骤还要等后续回调。`self.player` 有值说明程序保留了播放器，画面是否真的出现仍要看预览区。

### 云台、截图和录像

- **云台**在 `ready` 为真时就可操作。以“向上”为例，按钮调用 `move_to(self.x, self.y + 10)`。移动请求没有立即报错时，程序才保存新坐标。回正请求使用 `(0, 0)`，下一次移动从这个目标位置开始计算。方向和步长沿用例子里的约定，不能据此把 10 当成实际转动角度。
- **截图**需要已创建的播放器。`snapshot()` 生成带时间的 `.jpg` 文件名并交给 SDK。`filename()` 没有指定目录，查找文件时先看程序的工作目录。
- **录像**从 `start_record()` 开始。启动请求通过检查后，`record_path` 保存本次 `.mp4` 的文件名，同时禁用开始按钮。`stop_record()` 使用同一个播放器结束录像，状态栏显示先前保存的文件名，随后清空 `record_path`。

**关闭顺序也影响结果。** 点停止预览时，`stop_preview()` 先尝试结束录像，再停预览、删除播放器并清空画面。若停止录像失败，程序保留录像路径和播放器供重试。直接关闭窗口时也经过这条路径，失败时 `closeEvent()` 会暂缓关闭。

### 完整窗口示例

下面是一个完整的窗口类。查找按钮对应的函数时先看 `bind_buttons()`，查找按钮为什么变灰时看 `update_buttons()`。

```python
import os
import sys
from datetime import datetime

from PyQt5.QtCore import pyqtSignal
from PyQt5.QtWidgets import QApplication, QMainWindow
from tplink.sdk.TPOpenNative import TPOpenNative as SDK, SDKPlayerCallbackContext
from ui import Ui_MainWindow


def failed(result):
    # 部分接口只通过回调返回状态，没有同步返回值。
    return result is not None and result < 0


def filename(suffix):
    return datetime.now().strftime("IPC_%Y%m%d_%H%M%S_%f") + suffix


class CameraWindow(QMainWindow):
    stage = pyqtSignal(str, int)

    def __init__(self):
        super().__init__()
        self.ui = Ui_MainWindow()
        self.ui.setupUi(self)
        self.ready = False
        self.closing = False
        self.player = None
        self.record_path = None
        self.x = self.y = 0
        self.player_context = SDKPlayerCallbackContext()
        self.stage.connect(self.next_stage)
        self.bind_buttons()
        self.update_buttons()

        # 保存回调引用，供异步 SDK 后续调用。
        self.on_login = lambda a, status, b, c: self.stage.emit("登录", status.mError)
        self.on_connect = lambda a, status, b, c: self.stage.emit("连接", status.mError)
        self.on_port = lambda a, status, b, c: self.stage.emit("视频端口", status.mError)

        host = os.environ["IPC_HOST"]
        port = int(os.getenv("IPC_PORT", "80"))
        user = os.environ["IPC_USER"]
        password = os.environ["IPC_PASSWORD"]
        if failed(SDK.SDKAppReqStart(None, 0, 1)):
            raise RuntimeError("摄像头 SDK 启动失败")
        self.device = SDK.SDKCreateDevice()
        if not self.device or failed(SDK.SDKInitDevice(self.device, host, port)):
            raise RuntimeError("设备初始化失败")
        if failed(SDK.SDKReqLogin(self.device, self.on_login, 0, user, password)):
            self.statusBar().showMessage("登录请求失败")

    def next_stage(self, stage, code):
        if self.closing:
            return
        if code < 0:
            self.statusBar().showMessage("{}失败，错误码 {}".format(stage, code))
            return
        if stage == "登录":
            if failed(SDK.SDKReqConnectDev(self.device, self.on_connect, 0)):
                self.statusBar().showMessage("连接请求失败")
        elif stage == "连接":
            if failed(SDK.SDKReqGetVideoPort(self.device, self.on_port, 0)):
                self.statusBar().showMessage("请求视频端口失败")
        elif stage == "视频端口":
            self.ready = True
            self.update_buttons()
            self.statusBar().showMessage("摄像头已连接，可以打开预览")

    def bind_buttons(self):
        ui = self.ui
        ui.openvideo.clicked.connect(self.start_preview)
        ui.closevideo.clicked.connect(self.stop_preview)
        ui.openvideo_2.clicked.connect(self.snapshot)
        self.motor_buttons = []
        for name, dx, dy in (("hight", 0, 10), ("down", 0, -10),
                             ("left", 10, 0), ("right", -10, 0)):
            button = getattr(ui, name, None)
            if button is not None:
                button.clicked.connect(
                    lambda checked=False, x=dx, y=dy: self.move_to(self.x + x, self.y + y)
                )
                self.motor_buttons.append(button)
        if hasattr(ui, "Reset"):
            ui.Reset.clicked.connect(lambda: self.move_to(0, 0))
            self.motor_buttons.append(ui.Reset)
        self.has_record_buttons = hasattr(ui, "startmake") and hasattr(ui, "remove")
        self.begin_record = getattr(SDK, "SDKPlayerStartRecord", None)
        self.end_record = getattr(SDK, "SDKPlayerStopRecord", None)
        if self.end_record is None:
            self.end_record = getattr(SDK, "SDKplayerStopRecord", None)
        self.can_record = callable(self.begin_record) and callable(self.end_record)
        if self.has_record_buttons:
            ui.startmake.clicked.connect(self.start_record)
            ui.remove.clicked.connect(self.stop_record)

    def update_buttons(self):
        ui = self.ui
        playing = self.player is not None
        ui.openvideo.setEnabled(self.ready and not playing)
        ui.closevideo.setEnabled(playing)
        ui.openvideo_2.setEnabled(playing)
        for button in self.motor_buttons:
            button.setEnabled(self.ready)
        if self.has_record_buttons:
            ui.startmake.setEnabled(playing and self.can_record and not self.record_path)
            ui.remove.setEnabled(bool(self.record_path))

    def move_to(self, x, y):
        if not self.ready:
            return
        if failed(SDK.SDKReqMotorMoveTo(self.device, None, 0, x, y, -1)):
            self.statusBar().showMessage("云台请求失败")
            return
        self.x, self.y = x, y

    def start_preview(self):
        if not self.ready or self.player is not None:
            return
        player = SDK.SDKCreatePlayer(self.player_context)
        if not player:
            self.statusBar().showMessage("创建播放器失败")
            return
        window_id = int(self.ui.label.winId())
        if failed(SDK.SDKPlayerStartPreview(player, self.device, -1, 1, window_id)):
            SDK.SDKDeletePlayer(player)
            self.statusBar().showMessage("预览请求失败")
            return
        self.player = player
        self.update_buttons()

    def snapshot(self):
        if self.player is None:
            return
        path = filename(".jpg")
        if failed(SDK.SDKPlayerSnapshot(self.player, path)):
            self.statusBar().showMessage("截图失败")
        else:
            self.statusBar().showMessage("截图文件 " + path)

    def start_record(self):
        if self.player is None or self.record_path or not self.can_record:
            return
        path = filename(".mp4")
        if failed(self.begin_record(self.player, path)):
            self.statusBar().showMessage("录像启动失败")
            return
        self.record_path = path
        self.statusBar().showMessage("正在录像 " + path)
        self.update_buttons()

    def stop_record(self):
        if self.record_path is None:
            return True
        if failed(self.end_record(self.player)):
            self.statusBar().showMessage("停止录像失败，请重试")
            return False
        self.statusBar().showMessage("录像结束 " + self.record_path)
        self.record_path = None
        self.update_buttons()
        return True

    def stop_preview(self):
        if self.player is None:
            return True
        if not self.stop_record():
            return False
        if failed(SDK.SDKPlayerStopPreview(self.player)):
            self.statusBar().showMessage("停止预览失败，请重试")
            return False
        SDK.SDKDeletePlayer(self.player)
        self.player = None
        self.ui.label.clear()
        self.update_buttons()
        return True

    def closeEvent(self, event):
        if not self.stop_preview():
            event.ignore()
            return
        self.closing = True
        event.accept()


if __name__ == "__main__":
    app = QApplication(sys.argv)
    window = CameraWindow()
    window.show()
    sys.exit(app.exec_())
```

## 调试时看哪里

第一次联调可以按“打开预览 → 截图 → 开始录像 → 停止预览 → 再次打开预览”的顺序操作。这样既能检查文件是否生成，也能观察播放器释放后能否重新创建。没有录像功能的设备跳过录像步骤。窗口显示文件名后，还要到工作目录确认图片能打开、视频能播放。

| 现象 | 先看哪段代码 | 怎么判断 |
| --- | --- | --- |
| 程序还没显示窗口就报错 | `__init__` | 检查模块能否导入、三个必填环境变量是否存在、端口能否转为整数，以及 SDK 和设备初始化是否报错 |
| 开始预览一直是灰色 | `next_stage()` | 看最后收到的是登录、连接还是视频端口回调。本例没有给这三个回调设置等待超时，某一步一直不返回时不会自动进入下一步 |
| 可以点预览却没有画面 | `start_preview()` | 核对 `window_id` 是否来自显示视频的 `label`，再按设备核对预览参数。原例使用通道参数 `-1`，接录像机时要确认通道 |
| 点击方向键后位置不符合预期 | `move_to()` | 观察请求前后的 `self.x` 和 `self.y`。它们记录最近一次通过返回值检查的目标坐标，代码没有读取云台实际位置 |
| 录像按钮没反应或不可用 | `bind_buttons()` 和 `update_buttons()` | 先确认两个按钮都存在，再核对播放器是否已创建、`can_record` 是否为真。代码依次查找 `SDKPlayerStopRecord` 和 `SDKplayerStopRecord`，没有可调用的停止方法就不会开始录像 |
| 点击关闭后窗口还在 | `stop_record()` 和 `stop_preview()` | 看状态栏提示的是停止录像失败还是停止预览失败，处理相应问题后再重试 |

这个例子只演示单窗口里的播放器管理。它没有实现断线重连、注销、释放设备句柄或关闭整个 SDK。需要这些操作时，请按所用 SDK 版本的说明补齐。
