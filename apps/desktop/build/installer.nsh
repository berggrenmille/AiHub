; Added to the NSIS installer by electron-builder.config.cjs (nsis.include).

!macro customUnInstall
  ; The daemon keeps a Task Scheduler task that wakes the PC for the next scheduled run and starts
  ; Kontor (apps/daemon/src/platform/windows/windows-platform.ts). It is the operator's own, so
  ; Windows keeps it after the app is gone. An update runs this uninstaller too; the task stays then.
  ${ifNot} ${isUpdated}
    nsExec::Exec '"$SYSDIR\schtasks.exe" /Delete /TN "\Kontor\Wake for scheduled work" /F'
    Pop $0
  ${endIf}
!macroend
