; 설치·제거 마법사 문구 (한국어). 그림은 build/*.bmp (mkinstaller.js로 생성)
!macro customHeader
  !define MUI_WELCOMEPAGE_TITLE "미니오피스에 오신 것을 환영합니다"
  !define MUI_WELCOMEPAGE_TEXT "문서, 슬라이드, 한글, 표 계산, 이미지, 벡터, 도면을$\r$\n한 곳에서 열고 편집할 수 있는 프로그램입니다.$\r$\n$\r$\n설치하는 데 1분이 걸리지 않습니다.$\r$\n[다음]을 눌러 시작하세요."
  !define MUI_FINISHPAGE_TITLE "설치가 끝났습니다"
  !define MUI_FINISHPAGE_TEXT "미니오피스를 사용할 준비가 됐습니다.$\r$\n새 버전이 나오면 자동으로 내려받아 알려 드립니다."
  !define MUI_UNCONFIRMPAGE_TEXT_TOP "미니오피스를 이 컴퓨터에서 제거합니다. 내 문서 파일은 지워지지 않습니다."
  BrandingText " "
!macroend
!macro customWelcomePage
  !insertmacro MUI_PAGE_WELCOME
!macroend

; 실행 중인 미니오피스는 물어보지 않고 강제로 끈다(설치·제거·업데이트 때 "닫을 수 없습니다" 창 방지).
; 이전 버전은 electron-builder가 설치 직전에 자동으로 제거한다. 내 설정·자동 저장 사본은 AppData에 남는다.
!macro customCheckAppRunning
  nsExec::Exec 'taskkill /F /T /IM "${APP_EXECUTABLE_FILENAME}"'
  Pop $0
  Sleep 1500
!macroend

; 이전 버전(제거 프로그램이 깨진 1.0.0 포함)을 설치 전에 직접 지운다. 제거 프로그램을 실행하지 않으므로 "무결성 검사 실패"가 나도 설치된다.
; 지우는 것: 프로그램 폴더, 등록 정보, 바로가기. 남기는 것: 내 문서 파일, AppData의 설정·최근 문서·자동 저장 사본.
!macro minioldClean ROOT
  ReadRegStr $0 ${ROOT} "${INSTALL_REGISTRY_KEY}" InstallLocation
  ${If} $0 != ""
  ${AndIf} ${FileExists} "$0\${APP_EXECUTABLE_FILENAME}"
    RMDir /r "$0"
  ${EndIf}
  DeleteRegKey ${ROOT} "${UNINSTALL_REGISTRY_KEY}"
  DeleteRegKey ${ROOT} "${INSTALL_REGISTRY_KEY}"
!macroend
!macro customInit
  nsExec::Exec 'taskkill /F /T /IM "${APP_EXECUTABLE_FILENAME}"'
  Pop $0
  Sleep 1000
  !insertmacro minioldClean HKCU
  !insertmacro minioldClean HKLM
  Delete "$DESKTOP\${SHORTCUT_NAME}.lnk"
  Delete "$SMPROGRAMS\${SHORTCUT_NAME}.lnk"
!macroend
