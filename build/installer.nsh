; 安装 / 升级收尾：主动刷新 Windows 图标缓存。
;
; 背景：升级是原地覆盖同一个 NovaStudio.exe，Windows 的图标缓存按「路径」记录，
; 覆盖后桌面 / 开始菜单 / 任务栏可能继续显示旧版本 exe 内嵌的图标；全新安装的
; 机器没有这条缓存，所以只有「升级过的老设备」会看到旧图标。
;
; electron-builder 的模板在创建桌面快捷方式时会调一次 SHChangeNotify，但升级场景
; 快捷方式是保留的，且 Win10/11 的图标缓存更顽固，这里再补两件事：
;   1. SHChangeNotify(SHCNE_ASSOCCHANGED) 通知 shell 关联视图失效；
;   2. ie4uinit.exe -show 让系统重算图标缓存。
;
; 注意：这只能让「本次及以后」的安装主动刷新；已经被缓存住的老机器，要等装上
; 带本脚本的版本才会被纠正。任务栏固定项仍需用户手动取消固定后重新固定。

!macro customInstall
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'
  nsExec::Exec '"$SYSDIR\ie4uinit.exe" -show'
  Pop $0
!macroend
