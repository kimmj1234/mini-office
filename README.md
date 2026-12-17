# 미니오피스

문서(.docx) · 프레젠테이션(.pptx) · 한글(.hwpx) · 표 계산(.xlsx)을 열고 편집하는 Windows 데스크톱 앱입니다. (Microsoft·한컴과 무관한 독립 프로그램)

## 설치
[Releases](../../releases/latest)에서 `MiniOffice-*-win-x64.exe`를 받아 실행합니다.
서명이 없어 SmartScreen 경고가 뜨면 **추가 정보 → 실행**을 누르세요.

## 자동 업데이트
설치된 앱은 실행할 때와 6시간마다 새 릴리스를 확인해 내려받고, 끝나면 다시 시작을 묻습니다.

## 새 버전 배포 (개발자)
```bash
npm run release   # 버전 +0.0.1, 태그 푸시 → GitHub Actions가 빌드·릴리스
```
`git push` 한 번으로 끝나는 것이 아니라 **태그(v숫자)** 를 푸시해야 배포됩니다. 이 저장소는 public이어야 사용자 PC가 토큰 없이 업데이트를 받습니다.

## 개발
```bash
npm ci && node mkfonts.js && npm start
```

## Code signing policy
Free code signing provided by [SignPath.io](https://signpath.io), certificate by [SignPath Foundation](https://signpath.org).
Releases are built from this repository by GitHub Actions only (`.github/workflows/release.yml`); no binary is built or signed by hand.

## Privacy policy
This program does not collect or transmit any personal data. Documents stay on your computer.
The only network access is the auto-update check against this repository's GitHub Releases.

## License
[MIT](LICENSE)
