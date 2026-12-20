---
title: TPLINK摄像头SDK开发
date: 2025-06-01
tags: [Python, TPLINK, 摄像头, SDK, IPC, 云台]
category: Python-nle
---

## 先分清设备、播放器和显示窗口

- **设备上下文**保存摄像头连接和认证所需的状态。登录、连接设备、获取视频端口和控制云台，都要传同一个设备句柄。
- **播放器**负责预览、截图和录像。先开启预览，再截图或录像。停止时先结束录像，再停止预览，最后释放播放器。
- **显示窗口**决定画面出现在哪个控件里。`int(self.ui.label.winId())` 取得 Qt 标签控件的原生窗口句柄，作为预览函数的最后一个参数。

设备能力集反映当前型号支持的功能，例如云台、变焦和视频格式。下面沿用配套示例的 `TPOpenNative` 接口和回调参数顺序。先确认摄像头支持相应功能，固定镜头机型的界面可以省略整组云台按钮。

## 准备界面和连接信息

安装与摄像头及 Python 环境匹配的 TP-Link SDK 和 PyQt5，准备由 Qt Designer 界面生成的 `ui.py`。以下名称对应原例的控件，自己的界面如果不同，先修改绑定。

| 控件名 | 用途 |
| --- | --- |
| `label` | 显示预览画面 |
| `openvideo`、`closevideo`、`openvideo_2` | 开始预览、停止预览、截图 |
| `hight`、`down`、`left`、`right`、`Reset` | 可选的上、下、左、右、回正按钮 |
| `startmake`、`remove` | 可选的开始录像、停止录像按钮 |

在运行配置的环境变量里填写 `IPC_HOST`、`IPC_USER`、`IPC_PASSWORD`。原例的设备端口是 80，如有不同，用 `IPC_PORT` 覆盖。截图和录像保存在程序的当前工作目录。

## 登录、预览和云台控制

等登录、连接和获取视频端口的回调依次成功后，才允许打开预览。SDK 回调通过 Qt 信号把状态交给窗口处理。示例沿用原笔记中以负数表示错误的约定，使用前请核对所配 SDK 的返回值和回调签名。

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

- **能登录却没有画面**时，先看连接和视频端口回调，再核对 `label` 句柄和预览参数。原例的通道参数是 `-1`，接入录像机时需核对实际通道。
- **回正后又跳到旧位置**时，检查回正是否同时更新了程序保存的坐标。这里记录的是最近一次请求的目标位置，方向、范围和实际位置要以设备为准。
- **录像按钮不可用**时，确认两个按钮都存在，且 SDK 提供开始和停止录像的方法。原例中停止方法的大小写与其他方法不同，代码会检查两种拼写，缺少停止方法时不启动录像。
- 示例演示单窗口的播放器生命周期。多次连接、退出登录、释放设备句柄和关闭 SDK 的接口因版本而异，请按配套包的说明补齐，不要把播放器句柄当作设备句柄释放。
