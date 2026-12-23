; Ao desinstalar (não ao atualizar), solta os links nxm:// se ainda forem do ModHub.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    ReadRegStr $0 HKCU "Software\Classes\nxm\shell\open\command" ""
    ${if} $0 == '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'
      DeleteRegKey HKCU "Software\Classes\nxm"
    ${endIf}
  ${endIf}
!macroend
