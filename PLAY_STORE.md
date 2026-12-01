# 구글 플레이 등록 준비 메모 (TWA)

지금 당장 필요하지 않으면 건너뛰어도 됩니다. 정책과 조건은 바뀔 수 있으니 등록할 때 플레이 콘솔 도움말에서 확인하세요.

- 앱 주소: https://myabc4411-oss.github.io/spot-difference/
- 개인정보 처리방침: https://myabc4411-oss.github.io/spot-difference/privacy.html

## 순서

1. https://www.pwabuilder.com 에 앱 주소를 넣고 **Package for stores → Android** 로 `.aab`를 만듭니다.
2. 패키지 ID(예: `com.myabc4411.spotdifference`)를 정합니다. 한 번 정하면 바꿀 수 없습니다. 서명 키와 비밀번호는 따로 백업하세요.
3. 플레이 콘솔의 앱 서명 **SHA-256 지문**을 `assetlinks.json`에 넣습니다.
   이 파일은 도메인 맨 위에 있어야 하므로 `myabc4411-oss.github.io` 저장소의 `.well-known/assetlinks.json`에 올립니다.
   이미 다른 앱 항목이 있으면 배열에 **추가**하고 지우지 않습니다.
4. 그래픽 이미지(1024×500)와 휴대전화 스크린샷 2장 이상을 준비합니다.

## 정책에서 주의할 점

- 스크린샷에는 게임기 화면 사진처럼 다른 회사의 그림이나 이름이 보이지 않게 직접 만든 예시 그림을 쓰세요.
- 광고 없음, 서버로 보내는 개인정보 없음(사진은 기기 안에서만 처리).
