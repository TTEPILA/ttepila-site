# 떼필라 본사 홈페이지

- `index.html` 본사 메인 · `careers.html` 강사 채용 · `hero.mp4` 첫 화면 영상 · `assets/` 사진
- 폼(크루 문의·강사 지원)은 `접수_apps_script.gs`(구글 Apps Script)로 해당 지점 구글시트에 쌓임
- 배포 URL은 `assets/config.js` 한 곳에만 넣음. 새 지점은 `.gs`의 BRANCHES와 index.html 지점 선택에 한 줄씩 추가
- 호스팅: GitHub Pages (main 브랜치)
