; After installing: one admin prompt sets up Wi-Fi mode and the Bedrock FPS counter permission,
; so Vanta never has to ask later. Skipped on updates once the Wi-Fi helper is in place.
!macro customInstall
  IfFileExists "$PROGRAMFILES64\VantaClient\NetworkHelper\vanta-network-helper.ps1" vanta_setup_done 0
    ReadEnvStr $0 USERNAME
    ReadEnvStr $1 USERDOMAIN
    ExecShellWait "runas" "powershell.exe" '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "$INSTDIR\resources\helper\first-run-setup.ps1" -Source "$INSTDIR\resources\helper" -User "$1\$0"' SW_HIDE
  vanta_setup_done:
!macroend
