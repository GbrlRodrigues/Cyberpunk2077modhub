; Ao desinstalar (não ao atualizar), solta os links nxm:// se ainda forem do ModHub
; e tira o app da inicialização do Windows.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "com.gbrlrodrigues.cp2077modhub"
    ReadRegStr $0 HKCU "Software\Classes\nxm\shell\open\command" ""
    ${if} $0 == '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'
      DeleteRegKey HKCU "Software\Classes\nxm"
    ${endIf}
  ${endIf}
!macroend
